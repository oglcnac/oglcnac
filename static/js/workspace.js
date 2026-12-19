(()=>{
  'use strict';
  // Spreadsheet formula prefixes, matching table-utils.js: signed numbers stay numeric.
  const FORMULA=/^(?![+-]+$)(?!\s*[+-](?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$)\s*[=+@-]/i;
  const tool=location.pathname.split('/')[2];
  const fields={
    structures:['input','models','contacts','partner'],
    candidates:['selection','species','term','residue','multiple','conserved','resolved','cluster','shared','rare','interface','condition','minPapers','minIdentity','minAligned','minPTMs','maxPapers','sort','groupBy','sensitivity'],
    similar:['seed','species','term','residue','sequence','confidence','conservation','regions','ptms','methods','exclude','maxResults'],
    bias:['species','term','matched','sort'],
    peptides:['input','acc','il'], replication:['input','species','minimum','ltp','clear'],
    regions:['input','species','terms','background'], crosstalk:['input','species','kind','distance','nonzero'],
    sites:['bs-list','bs-filter','bs-sort','bs-width'], quantitative:['data','fc','q','filter'],
    pathways:['query','background','set','min','search','significant'],compare:[]
  };
  const $=id=>document.getElementById(id);
  function add(parent,tag,text){
    const node=document.createElement(tag);
    node.textContent=text;
    parent.append(node);
    return node;
  }
  const button=(p,label,action)=>{const b=add(p,'button',label);b.type='button';b.onclick=action;};
  const version=fetch('/static/data/analysis-version.json?v=09cf617825a31ce4').then(r=>r.json()).catch(()=>null);
  function store(method,key){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('atlas-workspace',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('runs',{keyPath:'id'});
      request.onerror=()=>reject(request.error);
      request.onsuccess=()=>{
        const db=request.result;
        const tx=db.transaction('runs',method.startsWith('get')?'readonly':'readwrite');
        const op=tx.objectStore('runs')[method](key);
        tx.oncomplete=()=>resolve(op.result);
        tx.onabort=()=>reject(tx.error);
        db.close();
      };
    });
  }
  function download(run,csv=false){
    const a=document.createElement('a');
    a.download=run.tool+'-'+run.date.slice(0,10)+(csv?'.csv':'.json');
    const data=csv?Papa.unparse([run.headers,...run.values],{escapeFormulae:FORMULA}):JSON.stringify(run);
    a.href=URL.createObjectURL(new Blob([data],{type:csv?'text/csv':'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  function valid(r){
    const simple=v=>v==null||['string','boolean','number'].includes(typeof v);
    const strings=a=>Array.isArray(a)&&a.every(s=>typeof s==='string');
    return r?.schema===1&&typeof r.tool==='string'&&Object.hasOwn(fields,r.tool)&&
      [r.title,r.summary,r.date,r.revision].every(s=>typeof s==='string')&&Number.isFinite(Date.parse(r.date))&&
      /^[a-f0-9]{64}$/.test(r.revision)&&strings(r.headers)&&r.headers.length>0&&
      Array.isArray(r.values)&&r.values.every(a=>Array.isArray(a)&&a.length===r.headers.length&&a.every(simple))&&
      Array.isArray(r.settings)&&r.settings.every(v=>typeof v==='boolean'||typeof v==='string')&&
      (r.tool==='compare'?strings(r.settings)&&r.settings.length>=4&&r.settings.length<=12&&r.settings.length%2===0:
        r.settings.length===fields[r.tool].length||(r.tool==='candidates'&&r.settings.length===fields.candidates.length-2));
  }
  if(tool==='workspace'){
    const history=$('history'),status=$('workspace-status');
    async function list(){
      const runs=await store('getAll'),current=await version;
      history.replaceChildren();
      status.textContent=runs.length+' saved analyses on this device.';
      for(const r of runs.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date))){
        if(!valid(r))continue;
        const box=add(history,'section','');
        add(box,'h2',r.title);
        add(box,'p',(typeof r.release==='string'?r.release+' · ':'')+r.tool+' · '+new Date(r.date).toLocaleString()+' · data '+r.revision.slice(0,12)+
          (!current?' · current version unavailable':current.revision!==r.revision?' · data have changed':''));
        add(box,'p',r.summary);
        const actions=add(box,'div','');actions.className='bar';
        add(actions,'a','Restore inputs').href='/analysis/'+r.tool+'/#resume='+encodeURIComponent(r.id);
        button(actions,'Download JSON',()=>download(r));
        button(actions,'Download CSV',()=>download(r,true));
        button(actions,'Delete',async()=>{
          if(confirm('Delete this local copy?')){await store('delete',r.id);await list();}
        });
        const preview=add(box,'details','');
        add(preview,'summary','Preview results · '+r.values.length+' rows');
        preview.ontoggle=()=>{
          if(preview.open&&preview.childElementCount===1)
            ResearchTools.table(add(preview,'div',''),r.headers,r.values,25);
        };
      }
    }
    $('import-analysis').onchange=async e=>{
      try{
        const file=e.target.files[0];if(!file)return;
        if(file.size>16e6){status.textContent='Choose an analysis file below 16 MB.';return;}
        const r=JSON.parse(await file.text());
        if(!valid(r))throw Error();
        await store('put',{...r,id:crypto.randomUUID()});await list();
      }catch{status.textContent='Check the analysis JSON file and available browser storage.';}
      e.target.value='';
    };
    list().catch(()=>status.textContent='Local storage unavailable in this browser.');
    return;
  }
  const results=$(tool==='sites'?'bs-results':'results');
  const panel=add(results,'div','');panel.className='bar workspace-actions';
  const name=add(panel,'input','');name.placeholder='Optional analysis name';name.maxLength=100;
  name.setAttribute('aria-label','Analysis name');
  const feedback=add(panel,'span','');feedback.role='status';
  const banner=document.createElement('p');results.before(banner);
  const controls=()=>tool==='compare'?[...$('inputs').querySelectorAll('input:not([type=file]),textarea')]:fields[tool].map($);
  const prop=c=>c.type==='checkbox'?'checked':'value';
  let snapshot;
  window.AnalysisWorkspace={
    clear(){snapshot=null;feedback.textContent='';},
    result(result){
      feedback.textContent='';
      snapshot={...result,settings:controls().map(c=>c[prop(c)])};
    }
  };
  button(panel,'Save analysis',async()=>{
    try{
      const current=await version;
      const r={...snapshot,schema:1,tool,id:crypto.randomUUID(),date:new Date().toISOString(),
        title:name.value.trim()||document.querySelector('h1').textContent,release:current.release?.name||'',revision:current.revision};
      if(!valid(r))throw Error();
      await store('put',r);feedback.textContent='Saved on this device.';
    }catch{feedback.textContent='Unable to save. Check browser storage and rerun the analysis.';}
  });
  add(panel,'a','Workspace').href='/analysis/workspace/';
  // Only typed, non-text settings can travel in a link. Input lists stay local.
  const shareFields={
    structures:['models','contacts','partner'],peptides:['il'],replication:['species','minimum','ltp','clear'],
    regions:['species','terms'],crosstalk:['species','kind','distance','nonzero'],
    sites:['bs-filter','bs-sort','bs-width'],quantitative:['fc','q'],pathways:['set','min']
  }[tool];
  if(shareFields)button(panel,'Copy settings link',async()=>{
    const target=new URL(location.pathname,location.origin),current=await version;
    if(current)target.searchParams.set('revision',current.revision.slice(0,12));
    for(const field of shareFields){
      const el=$(field);
      target.searchParams.set(field,el.type==='checkbox'?Number(el.checked):el.value);
    }
    try{
      await navigator.clipboard.writeText(target.href);
      feedback.textContent='Settings copied. Input lists and files stay on this device.';
    }catch{feedback.textContent='Copy settings · '+target.href;}
  });
  async function restore(){
    const id=new URLSearchParams(location.hash.slice(1)).get('resume');
    if(!id){
      const q=new URLSearchParams(location.search);
      if(!shareFields||!q.has('revision'))return;
      for(const field of shareFields){
        const el=$(field),value=q.get(field);
        if(value===null)continue;
        if(el.type==='checkbox')el.checked=value==='1';
        else if(el.tagName==='SELECT'&&[...el.options].some(o=>o.value===value))el.value=value;
        else if(el.type==='number'&&value.trim()&&Number.isFinite(Number(value))){
          const old=el.value;el.value=value;if(!el.checkValidity())el.value=old;
        }
      }
      window.dispatchEvent(new Event('settings-restored'));
      banner.textContent='Shared settings restored. Supply your own inputs before running.'+
        ((await version)?.revision.slice(0,12)===q.get('revision')?'':' Data version has changed.');
      return;
    }
    const r=await store('get',id),current=await version;
    if(!valid(r)||r.tool!==tool)throw Error();
    if(tool==='compare')while($('inputs').children.length<r.settings.length/2)$('another').click();
    controls().forEach((c,i)=>{if(i<r.settings.length)c[prop(c)]=r.settings[i];});
    window.dispatchEvent(new Event('settings-restored'));
    name.value=r.title;
    banner.textContent='Inputs restored. Run again to refresh results. Reapply any result filters.'+
      (current?.revision===r.revision?'':' The data version may have changed.');
  }
  window.addEventListener('load',()=>{
    const attempt=()=>restore().catch(()=>banner.textContent='Saved analysis unavailable on this device.');
    if(['structures','peptides','replication','regions','crosstalk','candidates','similar','bias'].includes(tool)&&$('run').disabled)
      window.addEventListener('analysis-ready',attempt,{once:true});
    else attempt();
  });
})();
