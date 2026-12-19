(async()=>{
  'use strict';
  const {$,add,table,link,json,csv}=ResearchTools;
  const params=new URLSearchParams(location.search);
  const status=text=>{$('status').textContent=text;};
  const workers=new Set();
  let serial=0;
  function reset(){
    serial++;for(const cancel of workers)cancel();
    $('stop').hidden=true;$('results').hidden=true;
    AnalysisWorkspace.clear();status('Ready to compare.');
  }
  function processFile(script,payload,deadline){
    return new Promise(resolve=>{
      if(Date.now()>=deadline){resolve({error:'Time limit reached'});return;}
      const worker=new Worker('/static/js/'+script+'.js');
      const finish=result=>{clearTimeout(timer);workers.delete(cancel);worker.terminate();resolve(result);};
      const cancel=()=>finish({error:'Stopped'});
      const timer=setTimeout(()=>finish({error:'Coordinate request timed out'}),Math.min(40000,deadline-Date.now()));
      workers.add(cancel);worker.onmessage=e=>finish(e.data);
      worker.onerror=()=>finish({error:'Coordinate reader unavailable'});worker.postMessage(payload);
    });
  }
  function geometry(r){
    const parent=$('geometry');parent.replaceChildren();
    add(parent,'h2',r.key+' · '+r.entry+' · chain '+r.chain);
    add(parent,'p','Contact geometry relative to the site oxygen (orange). Rotate to inspect other-chain atoms. Coordinates are in Å.');
    const canvas=add(parent,'canvas');canvas.width=600;canvas.height=390;
    canvas.style.cssText='width:100%;max-width:600px;display:block;background:#f4f8fa';
    const ctx=canvas.getContext('2d');
    const colors={DNA:'#187648',RNA:'#7c498b',protein:'#175477',hybrid:'#684338'};
    const angles=['Horizontal rotation','Vertical rotation'].map((text,i)=>{
      const range=add(add(parent,'label',text),'input');range.type='range';range.min=-180;range.max=180;range.value=i?20:35;
      range.oninput=draw;return range;
    });
    const select=add(add(parent,'label','Highlight atom'),'select');
    for(const [i,c] of r.contacts.entries())select.add(new Option(c.kind+' · '+c.chain+' '+c.residue+' '+c.atom+' · '+c.distance.toFixed(2)+' Å',i));
    select.onchange=draw;
    function draw(){
      const [a,b]=angles.map(el=>el.value*Math.PI/180);
      ctx.clearRect(0,0,600,390);
      const points=r.contacts.map((c,i)=>{
        const [x,y,z]=c.xyz,u=x*Math.sin(a)+z*Math.cos(a);
        return {x:300+34*(x*Math.cos(a)-z*Math.sin(a)),y:195+34*(y*Math.cos(b)-u*Math.sin(b)),
          z:y*Math.sin(b)+u*Math.cos(b),color:colors[c.kind],active:i===select.selectedIndex};
      });
      const point=points[select.selectedIndex];
      ctx.beginPath();ctx.moveTo(300,195);ctx.lineTo(point.x,point.y);ctx.strokeStyle='#152e42';ctx.stroke();
      points.push({x:300,y:195,z:0,color:'#c05410'});
      for(const p of points.sort((l,r)=>l.z-r.z)){
        ctx.beginPath();ctx.arc(p.x,p.y,9+p.z*.6,0,2*Math.PI);ctx.fillStyle=p.color;ctx.fill();
      }
      ctx.beginPath();ctx.arc(point.x,point.y,16,0,2*Math.PI);ctx.stroke();
    }
    draw();parent.scrollIntoView({block:'nearest'});
  }
  const headers=['Accession','Site','Species','Snapshot pLDDT','Model','Live pLDDT','Model chain','RSA %','Secondary structure',
    'PTMs ≤10 Å','Nearest Atlas Å','Confirmed PDBs','Sampled PDB','Chain','Closest polymer Å','Protein atoms','DNA atoms','RNA atoms','Hybrid atoms','Status'];
  function render(rows,issues){
    const kind=$('partner').value;
    const visible=rows.filter(r=>kind==='all'||r.contacts?.some(c=>c.kind===kind));
    const values=[],cells=[],atoms=[];
    const round=n=>Number.isFinite(n)?+n.toFixed(3):null;
    for(const r of visible){
      const m=r.model;
      const data=[r.id,r.site,r.species,r.snapshot,r.version,m?.confidence,m?.chain,round(m?.rsa),m?.secondary,m?.nearby,round(m?.nearest),
        r.pdb.length,r.entry,r.chain,round(r.nearest),...['protein','DNA','RNA','hybrid'].map(t=>r.contacts?.filter(c=>c.kind===t).length),r.note];
      values.push(data);const row=[...data];
      row[0]=c=>link(c,r.id,'/atlas/detail/?id='+r.id+'&site='+r.pos+'#atlas-structure');
      row[1]=c=>link(c,r.site,'/atlas/site/?'+new URLSearchParams({id:r.id,site:r.pos,aa:r.site[0],species:r.species}));
      if(r.entry)row[12]=c=>link(c,r.entry,'https://www.rcsb.org/structure/'+r.entry);
      row.unshift(c=>{
        if(!r.contacts?.length){c.textContent=r.contacts?'No contacts':'—';return;}
        const button=add(c,'button','Inspect 3D');button.onclick=()=>geometry(r);
      });
      cells.push(row);
      for(const atom of r.contacts||[])atoms.push([r.id,r.site,r.species,r.entry,r.chain,atom.kind,atom.chain,atom.residue,atom.atom,atom.distance,...atom.xyz]);
    }
    const summary=visible.length+' rows shown · '+rows.length+' rows before contact filters · '+issues.length+' coverage notes.';
    status(summary);$('results').hidden=false;$('geometry').replaceChildren();$('issues').replaceChildren();$('handoff').replaceChildren();
    if(issues.length){add($('issues'),'h2','Coverage notes');for(const text of issues)add($('issues'),'p',text);}
    const columns=[1,2,3,4,5,12];
    if($('models').checked)columns.push(6,7,8,9,10,11);
    if($('contacts').checked)columns.push(0,13,14,15,16,17,18,19);
    if($('contacts').checked||$('models').checked)columns.push(20);
    const subset=row=>columns.map(i=>row[i]);
    table($('table'),subset(['Geometry',...headers]),cells.map(subset),50);
    $('export').disabled=!values.length;$('atoms').disabled=!atoms.length;
    $('export').onclick=()=>csv('structural-evidence',[headers,...values]);
    $('atoms').onclick=()=>csv('contact-atoms',[['accession','site','species','pdb','chain','partner','partner_chain','residue','atom','distance_A','dx','dy','dz'],...atoms]);
    if(visible.length)ToolTransfer.mount($('handoff'),()=>({sites:visible.map(r=>r.key)}));
    AnalysisWorkspace.result({headers,values,summary});
  }
  const input=$('input');
  input.value=ToolTransfer.incoming?.sites?.join('\n')||(params.get('id')&&params.get('site')?params.get('id')+' '+params.get('site'):'');
  if([...$('partner').options].some(o=>o.value===params.get('partner')))$('partner').value=params.get('partner');
  const sync=()=>{const filtered=$('partner').value!=='all';$('contacts').disabled=filtered;if(filtered)$('contacts').checked=true;};
  sync();window.addEventListener('settings-restored',sync);
  for(const id of ['models','contacts','partner','input'])$(id).oninput=()=>{sync();reset();};
  $('example').onclick=()=>{reset();input.value='Q15436 S97\nP12270 S111\nO15294 S3';$('partner').value='all';sync();$('models').checked=$('contacts').checked=false;};
  $('stop').onclick=()=>{reset();status('Stopped.');};
  try{
    const version=await json('analysis-version.json');
    const {rows}=await json('evidence-profiles.json?v='+version.revision);
    const directory=new Map();
    for(const row of rows){
      const [species,id,site]=row,key=id+' '+site;
      if(!directory.has(key))directory.set(key,[]);
      directory.get(key).push({species,id,site,key,pos:+site.slice(1),pdb:row[16],snapshot:row[13],version:row[20]});
    }
    $('run').onclick=async()=>{
      reset();const token=serial,deadline=Date.now()+90000;
      const keys=new Set(input.value.trim().toUpperCase().split(/\r?\n/).map(l=>l.trim().replace(/[,\s]+/g,' ')).filter(Boolean));
      const models=$('models').checked,contacts=$('contacts').checked,limit=models||contacts?10:100;
      if(!keys.size||keys.size>limit){status('Enter 1–'+limit+' sites.');return;}
      const selected=[],issues=[],output=[];
      for(const key of keys){
        if(!directory.has(key))issues.push(key+' · no sequence-matched Atlas site');
        else selected.push(...directory.get(key));
      }
      if(!selected.length){status(issues.join(' · '));return;}
      $('stop').hidden=false;
      try{
        const ids=[...new Set(selected.map(r=>r.id))];
        const [snapshot,annotations]=models?await Promise.all([OglcnacStaticData.loadAtlasSequenceSnapshotForAccessions(ids),
          json('analysis-modifications.json?v='+version.revision)]):[{},{}];
        const seq=snapshot.sequences;
        if(token!==serial)return;
        const cached=new Map(),measured=new Map();
        for(const r of selected){
          status('Checking '+r.key+'…');
          const notes=[];
          const bucket=r.id+'|'+r.species;
          if(models&&!cached.has(bucket)){
            const reported=rows.filter(a=>a[0]===r.species&&a[1]===r.id);
            const mods=annotations[r.id]?[...new Set(annotations[r.id].map(a=>a[0]))]:null;
            cached.set(bucket,await processFile('model-evidence-worker',{id:r.id,reference:seq[r.id],
              positions:selected.filter(x=>x.id===r.id).map(x=>x.pos),reported:reported.map(a=>+a[2].slice(1)),mods},deadline));
          }
          if(token!==serial)return;
          const model=cached.get(bucket)?.models?.[r.pos];
          if(models&&!model)notes.push(cached.get(bucket)?.error||'Model position unavailable');
          if(model?.confidence<70)notes.push('Low confidence · distances withheld');
          const entry=contacts?r.pdb[0]?.toUpperCase():null;
          if(contacts&&!entry)notes.push('No confirmed PDB residue');
          if(entry&&!measured.has(r.key))measured.set(r.key,await processFile('atlas-contact-worker',
            {pdb:r.pdb[0],accession:r.id,pos:r.pos,residue:r.site[0],detail:true},deadline));
          if(token!==serial)return;
          const result=measured.get(r.key);
          if(entry&&!result?.rows?.length)notes.push(result?.error||'No measurable side-chain oxygen');
          const note=notes.join(' · ')||(!models&&!contacts?'Snapshot only':'Measured');
          if(notes.length)issues.push(r.key+' · '+note);
          for(const chain of result?.rows?.length?result.rows:[{}])output.push({...r,model,entry,note,...chain});
        }
        render(output,issues);
      }catch(e){if(token===serial)status('Unable to read the structure data. '+e.message);}
      finally{if(token===serial)$('stop').hidden=true;}
    };
    $('run').disabled=false;status('Ready · '+version.release.name);window.dispatchEvent(new Event('analysis-ready'));
  }catch{status('Site index unavailable. Reload to retry.');}
})();
