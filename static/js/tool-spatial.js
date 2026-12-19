(()=>{
  const {$,add,link,table,csv,json,siteLink}=ResearchTools,D=OglcnacStaticData;
  let revision=0,job,model,id,seq,sites,trace=[],points=[],pairs=[],selected,yaw=0,pitch=0;
  const canvas=$('canvas'),ctx=canvas.getContext('2d');
  const params=new URLSearchParams(location.search);
  let annotations=new Map(),requested;
  function description(n){
    const labels=sites.has(n)?['Atlas O-GlcNAc']:[];
    if($('mode').value==='other')labels.push(...(annotations.get(n)||[]));
    return labels.join(' / ');
  }
  function invalidate(){
    revision++;$('results').hidden=true;$('status').textContent='';
    if(job){job.terminate();job=null;}
  }
  async function choices(){
    invalidate();
    const token=revision;
    id=$('acc').value.trim().toUpperCase();
    $('model').replaceChildren();$('load').disabled=true;
    if(!/^[A-Z0-9]{6,10}(-\d+)?$/.test(id)){$('status').textContent='Enter a UniProt accession.';return;}
    $('status').textContent='Checking Atlas positions and available PDB entries…';
    try{
      const [snapshot,rows,pdb,ptms]=await Promise.all([D.loadAtlasSequenceSnapshotForAccessions([id]),
        D.loadAtlasRecordsForAccessions([id]),json('site-context-v1/observations/'+D.accessionBucket(id)+'.json').catch(()=>null),D.loadSiteAnnotations(id).catch(()=>null)]);
      if(token!==revision)return;
      seq=snapshot.sequences[id];
      sites=new Set(rows.filter(r=>r.accession===id&&Number(r.position_in_protein)>0&&seq?.[Number(r.position_in_protein)-1]===r.site_residue).map(r=>Number(r.position_in_protein)));
      if(!seq||!sites.size)throw Error('No sequence-matched Atlas sites.');
      annotations=new Map();
      if(ptms){
        const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seq));
        if(token!==revision)return;
        if(ptms.sequence_sha256===Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')){
          for(const [pos,type,name] of ptms.features){
            if(!annotations.has(pos))annotations.set(pos,[]);
            annotations.get(pos).push(name||type);
          }
        }
      }
      const cross=params.get('id')===id&&params.get('mode')==='other';
      const a=Number(params.get('a')),b=Number(params.get('b'));
      requested=cross&&sites.has(a)&&annotations.has(b)&&a!==b?[Math.min(a,b),Math.max(a,b)]:null;
      if(cross&&!requested)throw Error('Requested pair unavailable in the current annotations.');
      if(sites.size<2&&!annotations.size)throw Error('At least two sequence-matched positions are needed.');
      $('mode').value=cross||sites.size<2?'other':'sites';
      $('mode').options[0].disabled=sites.size<2;
      if(requested){$('limit').value='all';$('far').checked=false;}
      $('mode').options[1].disabled=!annotations.size;
      $('mode').options[1].textContent=annotations.size?'Atlas × UniProt PTMs':'No matched UniProt PTMs';
      const candidates=new Map();
      for(const [site,entries] of Object.entries(pdb?.[id]?.entries||{})){
        if(!sites.has(Number(site.slice(1)))||seq[Number(site.slice(1))-1]!==site[0])continue;
        for(const entry of Object.keys(entries))candidates.set(entry,(candidates.get(entry)||0)+1);
      }
      add($('model'),'option','AlphaFold · full-length F1').value='';
      for(const [entry,n] of [...candidates].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))){
        if(n>=2)add($('model'),'option',entry.toUpperCase()+' · '+n+' mapped sites').value=entry.toUpperCase();
      }
      $('load').disabled=false;
      $('status').textContent=sites.size+' verified positions · '+($('model').options.length-1)+' PDB candidates'+(pdb?'': ' · PDB index unavailable');
    }catch(e){if(token===revision)$('status').textContent=e.message;}
  }
  function rotate([,x,y,z]){
    const a=x*Math.cos(yaw)-z*Math.sin(yaw),b=x*Math.sin(yaw)+z*Math.cos(yaw);
    return [a,y*Math.cos(pitch)-b*Math.sin(pitch),y*Math.sin(pitch)+b*Math.cos(pitch)];
  }
  function paint(){
    if(!trace.length||!canvas.clientWidth)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio||1);
    canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);
    const xyz=trace.map(rotate);
    const bounds=[0,1,2].map(i=>{
      const values=xyz.map(p=>p[i]);return [Math.min(...values),Math.max(...values)];
    });
    const extent=i=>Math.max(1,bounds[i][1]-bounds[i][0]);
    const scale=Math.min((w-54)/extent(0),(h-54)/extent(1));
    const screen=new Map();
    for(let i=0;i<trace.length;i++){
      const [x,y,z]=xyz[i].map((v,j)=>v-(bounds[j][0]+bounds[j][1])/2);
      screen.set(trace[i][0],[w/2+scale*x,h/2-scale*y,.5+z/extent(2)]);
    }
    function line(a,b,color,width){
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    for(let i=1;i<trace.length;i++){
      const u=trace[i-1],v=trace[i],a=screen.get(u[0]),b=screen.get(v[0]);
      if(v[0]===u[0]+1&&distance(u,v)<4.6)line(a,b,'rgba(59,100,139,'+(.22+.6*b[2])+')',1+1.5*b[2]);
    }
    if(selected)line(screen.get(selected.a),screen.get(selected.b),'#ad5016',3);
    for(const [p] of points){
      const [x,y,z]=screen.get(p),hit=selected&&(selected.a===p||selected.b===p);
      ctx.beginPath();ctx.arc(x,y,hit?7:3+2*z,0,Math.PI*2);ctx.fillStyle=hit?'#bf5710':sites.has(p)?'#007a74':'#8041a5';ctx.fill();
      ctx.strokeStyle='white';ctx.lineWidth=1;ctx.stroke();
    }
  }
  function reset(){yaw=.55;pitch=-.36;paint();}
  let drag;
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY];};
  canvas.onpointermove=e=>{
    if(!drag)return;
    yaw+=(e.clientX-drag[0])*.012;pitch+=(e.clientY-drag[1])*.012;
    drag=[e.clientX,e.clientY];paint();
  };
  canvas.onlostpointercapture=()=>{drag=null;};
  canvas.onkeydown=e=>{
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();yaw+=({ArrowLeft:-.15,ArrowRight:.15}[e.key]||0);pitch+=({ArrowUp:-.15,ArrowDown:.15}[e.key]||0);paint();
  };
  new ResizeObserver(paint).observe(canvas);
  function distance(a,b){return Math.hypot(a[1]-b[1],a[2]-b[2],a[3]-b[3]);}
  const label=p=>seq[p-1]+p;
  function focus(pair){
    selected=pair;paint();
    $('focus').textContent=pair?label(pair.a)+' – '+label(pair.b)+' · '+pair.d.toFixed(2)+' Å · sequence separation '+(pair.b-pair.a):'No pairs match these filters. Try All pairs or a different chain.';
  }
  function render(){
    trace=model.models[$('chain').selectedIndex].points;
    const cross=$('mode').value==='other';
    points=trace.filter(p=>(sites.has(p[0])||(cross&&annotations.has(p[0])))&&(!model.alpha||p[4]>=70));
    const all=$('limit').value==='all',limit=Number($('limit').value),parent=new Map();
    function root(p){
      if(!parent.has(p))parent.set(p,p);
      while(parent.get(p)!==p)p=parent.get(p);
      return p;
    }
    pairs=[];
    for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
      const u=points[i],v=points[j],a=u[0],b=v[0],d=distance(u,v);
      if(cross&&!((sites.has(a)&&annotations.has(b))||(sites.has(b)&&annotations.has(a))))continue;
      if((!all&&d>limit)||($('far').checked&&b-a<=10))continue;
      pairs.push({a,b,d,pa:u[4],pb:v[4]});
      if(!all)parent.set(root(a),root(b));
    }
    pairs.sort((a,b)=>a.d-b.d);
    const clusters=new Map();
    for(const p of parent.keys()){
      const key=root(p);
      if(!clusters.has(key))clusters.set(key,[]);
      clusters.get(key).push(p);
    }
    $('counts').textContent=points.length+' of '+(cross?new Set([...sites,...annotations.keys()]).size:sites.size)+' sites eligible in this chain · '+pairs.length+' pairs shown';
    $('save').disabled=!pairs.length;
    table($('pairs'),['Pair','Δ position','Cα (Å)'],pairs.map(p=>[c=>{
      const b=add(c,'button',label(p.a)+' – '+label(p.b));b.onclick=()=>focus(p);
      if(cross)add(c,'small',description(p.a)+' · '+description(p.b));
    },p.b-p.a,p.d.toFixed(2)]),30);
    $('clusters').textContent=all?'Choose a finite distance for clusters.':clusters.size?'':'No connected sites at this threshold.';
    for(const group of clusters.values()){
      const p=add($('clusters'),'p',group.length+' sites · ');
      for(const n of group.sort((a,b)=>a-b)){if(sites.has(n))siteLink(id,label(n))(p);else add(p,'span',label(n)).title=description(n);p.append(' ');}
    }
    if(cross&&requested){
      const pair=pairs.find(p=>p.a===requested[0]&&p.b===requested[1]);
      focus(pair);
      if(!pair)$('focus').textContent='Requested pair unavailable in this chain with the current filters and confidence cutoff.';
    }else focus(pairs[0]);
  }
  function show(data){
    model=data;
    model.models.sort((a,b)=>b.points.filter(p=>sites.has(p[0])).length-a.points.filter(p=>sites.has(p[0])).length);
    $('chain').replaceChildren();
    for(const m of model.models)add($('chain'),'option',m.chain);
    $('results').hidden=false;
    $('status').textContent=id+' · '+model.entry+(model.alpha?' · predicted model · pLDDT ≥70':' · experimental structure');
    $('source').replaceChildren();
    link($('source'),model.alpha?'AlphaFold DB':'PDB '+model.entry,model.alpha?'https://alphafold.ebi.ac.uk/entry/'+id:'https://www.rcsb.org/structure/'+model.entry);
    $('source').append(' · ');link($('source'),'Atlas protein record','/atlas/detail/?id='+id+'#atlas-structure');
    render();reset();
  }
  $('load').onclick=async()=>{
    invalidate();const token=revision,pdb=$('model').value;
    $('status').textContent='Reading coordinates and checking residue identities…';
    try{
      if(id==='Q15436'&&(!pdb||pdb==='2NUP')){
        const data=await json('spatial-'+(pdb||'AF_AFQ15436F1')+'.json');
        const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seq));
        if(token!==revision)return;
        if(data.id!==id||data.sequence_sha256!==Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''))throw Error('Example sequence has changed.');
        show(data);return;
      }
      const url=pdb?'https://www.ebi.ac.uk/pdbe/entry-files/download/'+pdb.toLowerCase()+'_updated.cif':'https://models.rcsb.org/AF_AF'+id+'F1.bcif';
      job=new Worker('/static/js/spatial-coordinates.js?v=fd478f22f90c00a6');
      job.onmessage=({data})=>{
        if(token!==revision)return;
        job.terminate();job=null;
        if(data.error)$('status').textContent='No result · '+data.error;
        else show(data);
      };
      job.onerror=()=>{if(token===revision)$('status').textContent='Coordinates unavailable. Try another model.';};
      job.postMessage({id,pdb,reference:seq,url});
    }catch(e){if(token===revision)$('status').textContent=e.message;}
  };
  $('save').onclick=()=>csv(id+'-distances',pairs.map(p=>({accession:id,structure:model.entry,chain:$('chain').value,site_a:label(p.a),site_b:label(p.b),sequence_separation:p.b-p.a,annotation_a:description(p.a),annotation_b:description(p.b),ca_distance_angstrom:p.d,plddt_a:p.pa,plddt_b:p.pb})));
  $('reset').onclick=reset;
  $('mode').onchange=$('chain').onchange=$('limit').onchange=$('far').onchange=render;
  $('model').onchange=()=>{invalidate();};
  let timer;
  $('acc').oninput=()=>{
    invalidate();$('load').disabled=true;clearTimeout(timer);timer=setTimeout(choices,350);
  };
  $('example').onclick=async()=>{clearTimeout(timer);$('acc').value='Q15436';await choices();if(id==='Q15436'&&!$('load').disabled)$('load').click();};
  $('acc').value=new URLSearchParams(location.search).get('id')||'Q15436';
  if(ToolTransfer.incoming)$('acc').value=ToolTransfer.incoming.ids[0];
  choices();
})();
