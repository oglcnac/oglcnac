(()=>{
  const {$,json,table,siteLink,csv}=ResearchTools;
  const example='accession,site,log2FC,p_value,sample_A1,sample_A2,sample_B1,sample_B2\nP12270,S111,2,0.0005,8,8.2,10,10.2\nO15294,S3,-1.6,0.005,11,10.8,9.4,9.2\nO15294,S399,0.3,0.6,8,8.2,8.3,8.5\nQ15436,S115,1.4,0.015,9,9.1,10.4,10.5\nP04637,S149,-2.1,0.0001,10,9.8,7.9,7.7\nP08670,S56,-0.4,0.09,6,6.2,5.6,5.8';
  let token=0, atlas;
  const reset=()=>{token++;$('results').hidden=true;$('status').textContent='';};
  $('example').onclick=()=>{reset();$('file').value='';$('data').value=example;$('status').textContent='Simulated example · no experimental measurements.';};
  $('template').onclick=()=>csv('quantitative-template',[example.split('\n')[0].split(',')]);
  $('data').oninput=()=>{reset();$('file').value='';};
  $('file').onchange=async()=>{
    reset();const file=$('file').files[0],rev=token;if(!file)return;
    $('data').value='';
    if(file.size>4e6){$('status').textContent='Select a file under 4 MB.';return;}
    try{const text=await file.text();if(rev===token)$('data').value=text;}
    catch{$('status').textContent='File could not be read.';}
  };
  function parse(text){
    const {data,errors}=Papa.parse(text,{delimiter:text.split('\n')[0].includes('\t')?'\t':',',skipEmptyLines:'greedy'});
    if(errors.length||data.length<2||data.length>10001)throw Error('Provide a header and 1 to 10,000 correctly formatted rows.');
    const header=data.shift().map(s=>s.trim()),names=header.map(s=>s.toLowerCase());
    const raw=names.includes('p_value');
    if(names.includes('padj')===raw||!['accession','site','log2fc'].every(key=>names.includes(key))||new Set(names).size!==names.length)
      throw Error('Include accession, site, log2FC and either p_value or padj. Column names must be unique.');
    const samples=header.filter(name=>/^sample_.+/i.test(name));
    if(samples.length===1||samples.length>24||samples.length+4!==header.length)throw Error('Use the four required columns plus either zero or 2–24 sample_ columns.');
    const seen=new Set();
    const rows=data.map((row,i)=>{
      const fail=msg=>{throw Error('Row '+(i+2)+' · '+msg);};
      if(row.length!==header.length)fail('Column count differs from the header.');
      const get=k=>row[names.indexOf(k)].trim();
      const num=v=>{
        if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v)||!Number.isFinite(Number(v)))fail('Missing or invalid number.');
        return Number(v);
      };
      const id=get('accession').toUpperCase(),site=get('site').toUpperCase(),key=id+' '+site;
      if(!/^[A-Z0-9]{6,10}(-[1-9]\d*)?$/.test(id)||!/^[A-Z][1-9]\d{0,7}$/.test(site))fail('Check accession and residue position.');
      if(seen.has(key))fail('Duplicate site '+key+'. Resolve duplicates before testing.');
      seen.add(key);
      const fc=num(get('log2fc')),p=num(get(raw?'p_value':'padj'));
      if(p<0||p>1)fail('P values must lie between 0 and 1.');
      const values=samples.map(k=>num(row[header.indexOf(k)].trim()));
      if(Math.abs(fc)>1000||values.some(v=>Math.abs(v)>1e6))fail('Check log-transformed input units.');
      return {id,site,key,fc,p,q:p,values};
    }).sort((a,b)=>a.p-b.p);
    if(raw){
      let prev=1;
      for(let i=rows.length-1;i>=0;i--)prev=rows[i].q=Math.min(prev,rows[i].p*rows.length/(i+1));
    }
    return {rows,samples,raw};
  }
  function drawVolcano(rows,threshold,alpha,title){
    FigureBuilder.mount($('volcano'),'volcano',title+'Volcano plot',({label,node,primary,accent})=>{
      const bound=Math.max(1,threshold,...rows.map(r=>Math.abs(r.fc)))*1.06;
      const score=q=>-Math.log10(Math.max(q,1e-30));
      const top=Math.max(1,score(rows[0].q),score(alpha))*1.08;
      const X=x=>421+x*338/bound,Y=y=>384-y*306/top;
      label(77,59,'−log10(adjusted P)');
      for(let i=0;i<=4;i++){
        const v=i*top/4;
        node('line',{x1:83,x2:759,y1:Y(v),y2:Y(v),stroke:'#d2e1e7'});
        label(73,Y(v)+4,v.toFixed(1),'end');
        const f=(i-2)*bound/2;
        label(X(f),405,f.toFixed(1),'middle');
      }
      for(const x of [-threshold,threshold])node('line',{x1:X(x),x2:X(x),y1:78,y2:384,stroke:'#6b7f8c','stroke-dasharray':'5 4'});
      if(alpha>0)node('line',{x1:83,x2:759,y1:Y(score(alpha)),y2:Y(score(alpha)),stroke:'#6b7f8c','stroke-dasharray':'5 4'});
      const colors={up:accent,down:primary,neutral:'#8295a4'};
      for(const r of [...rows].reverse()){
        const circle=node('circle',{cx:X(r.fc),cy:Y(score(r.q)),r:4,fill:colors[r.group],opacity:.83});
        ResearchTools.shape(circle,'title',{},r.key+' · log2FC '+r.fc+' · adjusted P '+r.q);
      }
      label(420,431,'log2 fold change','middle');
      ['down','neutral','up'].forEach((k,i)=>{
        node('circle',{cx:182+170*i,cy:457,r:6,fill:colors[k]});
        label(195+170*i,462,['Decreased','Other','Increased'][i]);
      });
      return 483;
    },true);
  }
  function drawHeat(rows,samples,title){
    if(!rows.length){$('heatmap').textContent='No sites in this selection.';return;}
    FigureBuilder.mount($('heatmap'),'quantitative-heatmap',title+'Heatmap',({node,label,primary,accent})=>{
      const columns=samples.length?samples:['log2FC'],width=600/columns.length;
      const max=samples.length?2:Math.max(.01,...rows.map(r=>Math.abs(r.fc)));
      const subset=rows.slice(0,30);
      label(20,57,(samples.length?'Row z-score':'log2FC')+' · '+subset.length+' sites by adjusted P');
      columns.forEach((c,i)=>label(170+width*(i+.5),88,c.replace(/^sample_/i,''),'middle',width-2));
      subset.forEach((r,j)=>{
        const y=99+j*23;
        label(160,y+16,r.key,'end',148);
        const mean=r.values.reduce((s,v)=>s+v,0)/columns.length;
        const sd=Math.sqrt(r.values.reduce((s,v)=>s+(v-mean)**2,0)/columns.length);
        const values=samples.length?r.values.map(v=>sd?(v-mean)/sd:0):[r.fc];
        values.forEach((v,i)=>{
          const rect=node('rect',{x:170+i*width,y,width:width-1,height:22,fill:v>=0?accent:primary,opacity:Math.min(1,Math.abs(v)/max)});
          ResearchTools.shape(rect,'title',{},columns[i]+' · '+v.toPrecision(4));
        });
      });
      const y=123+subset.length*23;
      node('rect',{x:174,y:y-12,width:15,height:15,fill:primary});label(198,y,'−'+max.toPrecision(3));
      label(355,y,'White = 0');
      node('rect',{x:545,y:y-12,width:15,height:15,fill:accent});label(570,y,'+'+max.toPrecision(3));
      return y+22;
    },true);
  }
  $('run').onclick=async()=>{
    reset();const rev=token;
    try{
      const text=$('data').value.trim(),{rows,samples,raw}=parse(text),sim=text===example?'Simulated · ':'';
      $('status').textContent='Checking Atlas links…';
      if(!atlas)atlas=new Set((await json('atlas-sites-v1.json')).map(r=>r[1]+' '+r[3]+r[2]));
      if(rev!==token)return;
      $('status').textContent=sim+rows.length+' sites · '+(raw?'Benjamini–Hochberg applied to all rows.':'Using supplied adjusted P values.');
      $('results').hidden=false;$('filter').value='all';
      function render(){
        const fc=Number($('fc').value),q=Number($('q').value);
        if(!$('fc').value||!$('q').value||fc<0||fc>100||q<0||q>1){
          $('counts').textContent='Enter a fold-change cutoff from 0 to 100 and adjusted P from 0 to 1.';
          for(const key of ['handoff','volcano','heatmap','table'])$(key).replaceChildren();
          $('export').disabled=true;return;
        }
        for(const r of rows)r.group=r.q<=q&&Math.abs(r.fc)>=fc&&r.fc!==0?(r.fc>0?'up':'down'):'neutral';
        const mode=$('filter').value;
        const shown=rows.filter(r=>mode==='all'||mode===r.group||(mode==='changed'&&r.group!=='neutral'));
        $('counts').textContent=rows.filter(r=>r.group==='up').length+' increased · '+rows.filter(r=>r.group==='down').length+' decreased · '+shown.length+' shown';
        drawVolcano(rows,fc,q,sim);drawHeat(shown,samples,sim);
        ToolTransfer.mount($('handoff'),()=>({sites:shown.map(r=>r.key),background:[...new Set(rows.map(r=>r.id))]}));
        table($('table'),['Site','log2FC','Adjusted P','Direction','Atlas'],shown.map(r=>[atlas.has(r.key)?siteLink(r.id,r.site):r.key,r.fc,r.q.toPrecision(4),r.group,atlas.has(r.key)?'Reported':'Unlisted']));
        $('export').disabled=!shown.length;
        const output=[['accession','site','log2FC',...(raw?['p_value']:[]),'padj','direction','fc_cutoff','padj_cutoff',...samples],...shown.map(r=>[r.id,r.site,r.fc,...(raw?[r.p]:[]),r.q,r.group,fc,q,...r.values])];
        window.AnalysisWorkspace?.result({headers:output[0],values:output.slice(1),summary:$('status').textContent});
        $('export').onclick=()=>csv(sim?'simulated-sites':'quantitative-sites',output);
      }
      $('filter').onchange=$('fc').onchange=$('q').onchange=render;
      render();
    }catch(e){if(rev===token)$('status').textContent=e.message;}
  };
})();
