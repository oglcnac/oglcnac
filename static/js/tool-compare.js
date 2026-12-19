(()=>{
  const {$,add,shape,clickable,csv,table,json,siteLink}=ResearchTools;
  let token=0,atlas;
  const inputs=()=>[...$('inputs').children];
  const reset=()=>{token++;$('results').hidden=true;$('status').textContent='';};
  function controls(){
    reset();$('another').disabled=inputs().length===6;$('remove').disabled=inputs().length===2;
  }
  function append(value=''){
    const index=inputs().length,box=add($('inputs'),'div');
    const title=add(add(box,'label','Dataset '+(index+1)),'input');
    title.value=String.fromCharCode(65+index);title.maxLength=32;
    const text=add(box,'textarea');text.setAttribute('aria-label','Sites '+(index+1));
    text.value=value;text.placeholder='P12270 S111\nO15294 S399';text.maxLength=500000;
    const file=add(box,'input');file.type='file';file.accept='.csv,.tsv,.txt';file.setAttribute('aria-label','Import dataset '+(index+1));
    title.oninput=reset;
    text.oninput=()=>{reset();file.value='';};
    file.onchange=async()=>{
      reset();const f=file.files[0];if(!f)return;
      text.value='';
      if(f.size>500000){$('status').textContent='Choose a file below 500 KB.';return;}
      try{const data=await f.text();if(file.files[0]===f){reset();text.value=data;}}
      catch{$('status').textContent='File unavailable.';}
    };controls();
  }
  $('another').onclick=()=>append();
  $('remove').onclick=()=>{inputs().at(-1).remove();controls();};
  $('example').onclick=()=>{
    $('inputs').replaceChildren();
    append('P12270 S111\nO15294 S3\nO15294 S399');
    append('O15294 S399\nP12270 S111\nO15294 S4\nP04637 S149');
  };
  append();append();
  if(ToolTransfer.incoming){
    inputs()[0].querySelector('textarea').value=ToolTransfer.incoming.sites.join('\n');
    ToolTransfer.notice($('inputs').parentNode,'Transferred sites are in dataset A. Add a second list to compare.');
  }
  const transfer=add($('results'),'div');
  $('summary').after(transfer);
  function read(box,i){
    const name=box.querySelector('input').value.trim(), sites=new Set();let rows=0;
    if(!name)throw Error('Name dataset '+(i+1)+'.');
    for(const [n,line] of box.querySelector('textarea').value.split(/\r\n?|\n/).entries()){
      if(!line.trim())continue;
      const parts=/[,\t]/.test(line)?Papa.parse(line,{delimiter:line.includes('\t')?'\t':','}).data[0]:line.trim().split(/\s+/);
      const [id,aa]=parts.map(v=>v.trim().toUpperCase());
      if(!rows&&['UNIPROT','ACCESSION'].includes(id)&&aa==='SITE')continue;
      if(parts.length!==2||!/^[A-Z0-9]{6,10}(-[1-9]\d*)?$/.test(id)||!/^[A-Z][1-9]\d{0,7}$/.test(aa))throw Error(name+' · check line '+(n+1)+'.');
      rows++;sites.add(id+' '+aa);
    }
    if(!rows||rows>10000)throw Error(name+' needs 1 to 10,000 entries.');
    return {name,sites,rows};
  }
  $('run').onclick=async()=>{
    reset();const rev=token;
    try{
      const sets=inputs().map(read), names=sets.map(s=>s.name);
      if(new Set(names).size!==names.length)throw Error('Give each dataset a distinct name.');
      $('status').textContent='Checking Atlas site links…';
      if(!atlas)atlas=new Set((await json('atlas-sites-v1.json')).map(r=>r[1]+' '+r[3]+r[2]));
      if(token!==rev)return;
      const keys=new Set(sets.flatMap(s=>[...s.sites]));
      const entries=[...keys].sort().map(key=>({key,bits:sets.map(s=>Number(s.sites.has(key))).join('')}));
      const groups=new Map();
      for(const row of entries)groups.set(row.bits,(groups.get(row.bits)||0)+1);
      $('status').textContent=keys.size+' distinct sites · '+sets.reduce((n,s)=>n+s.rows-s.sites.size,0)+' duplicate rows removed · '+sets.map(s=>s.name+' ('+s.sites.size+')').join(' · ');
      function select(label,filter){
        const selected=entries.filter(filter);
        $('summary').textContent=label+' · '+selected.length+(selected.length===1?' site':' sites');
        ToolTransfer.mount(transfer,()=>({sites:selected.map(r=>r.key)}));
        $('save').disabled=!selected.length;
        const output=[['accession','site','reported_in_atlas',...names],...selected.map(r=>[...r.key.split(' '),atlas.has(r.key),...r.bits])];
        window.AnalysisWorkspace?.result({headers:output[0],values:output.slice(1),summary:$('status').textContent});
        $('save').onclick=()=>csv('site-membership',output);
        table($('table'),['Site','Atlas',...names],selected.map(r=>[atlas.has(r.key)?siteLink(...r.key.split(' ')):r.key,atlas.has(r.key)?'Reported':'Unlisted',...[...r.bits].map(v=>v==='1'?'Yes':'—')]));
      }
      const exact=bits=>select('Only '+names.filter((_,i)=>bits[i]==='1').join(' + '),r=>r.bits===bits);
      const diagram=$('diagram');diagram.replaceChildren();
      $('diagram-title').textContent=sets.length===2?'Venn diagram · select a count':'UpSet · exact intersections';
      if(sets.length===2){
        const svg=shape(diagram,'svg',{viewBox:'0 0 380 205'});
        for(const [i,x] of [134,246].entries()){
          shape(svg,'circle',{cx:x,cy:99,r:90,fill:i?'#3baba1':'#408ec1',opacity:.35});
          shape(svg,'text',{x,y:202,'text-anchor':'middle'},names[i].slice(0,10));
        }
        ['10','11','01'].forEach((bits,i)=>{
          const g=shape(svg,'g'),x=103+87*i;
          shape(g,'circle',{cx:x,cy:99,r:22,fill:'white'});
          shape(g,'text',{x,y:104,'text-anchor':'middle'},groups.get(bits)||0);
          clickable(g,'Sites '+bits,()=>exact(bits));
        });
      }else{
        const box=add(diagram,'div');box.className='scroll upset';
        const max=Math.max(...groups.values());
        for(const [bits,n] of [...groups].sort((a,b)=>b[1]-a[1])){
          const b=add(box,'button');
          add(b,'b',[...bits].map(v=>v==='1'?'●':'○').join(''));
          add(b,'i').style.width=(n/max*52)+'%';
          b.append(String(n));b.title=names.filter((_,i)=>bits[i]==='1').join(' + ');
          b.setAttribute('aria-label',b.title+' only · '+n);b.onclick=()=>exact(bits);
        }
        add(diagram,'small','Column order · '+names.join(' · ')+'. Filled dots mean present.');
      }
      FigureBuilder.bars($('figure'),'site-intersections','Largest exclusive intersections · sites',
        [...groups].sort((a,b)=>b[1]-a[1]).map(([bits,n])=>[names.filter((_,i)=>bits[i]==='1').join(' + '),n]));
      const pairs=[];
      table($('matrix'),['Dataset',...names],sets.map((s,i)=>[s.name,...sets.map((t,j)=>cell=>{
        const match=r=>r.bits[i]==='1'&&r.bits[j]==='1';
        const k=entries.filter(match).length,union=s.sites.size+t.sites.size-k;
        const b=add(cell,'button',(k/union).toFixed(3));
        b.style.background='hsl(192 51% '+(96-65*k/union)+'%)';b.style.color=k/union>.65?'white':'#113647';
        b.onclick=()=>select(s.name+' ∩ '+t.name,match);
        if(i<j)pairs.push([s.name,t.name,k,union,k/union]);
      })]));
      $('pairs').onclick=()=>csv('jaccard',[['first','second','intersection','union','jaccard'],...pairs]);
      $('all').onclick=()=>select('All',()=>true);
      $('shared').onclick=()=>exact('1'.repeat(sets.length));
      $('results').hidden=false;$('all').click();
    }catch(e){$('status').textContent=e.message;}
  };
})();
