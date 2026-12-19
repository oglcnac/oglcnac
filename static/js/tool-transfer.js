// One-time handoffs in the current tab. Never place user lists in a URL.
window.ToolTransfer=(()=>{
  const routes={structures:'/analysis/structures/',candidates:'/analysis/candidates/',replication:'/analysis/replication/',regions:'/analysis/regions/',crosstalk:'/analysis/crosstalk/',sites:'/analysis/sites/',compare:'/analysis/compare/',pathways:'/analysis/pathways/',network:'/ogt-pin/network/',spatial:'/analysis/spatial/'};
  const labels={sites:'Site annotation & motif',structures:'Structural evidence',candidates:'Candidate explorer',replication:'Evidence across studies',regions:'Domain enrichment',crosstalk:'PTM crosstalk',compare:'Dataset comparison',pathways:'GO & Reactome',network:'OGT network',spatial:'Spatial analysis'};
  const key='atlas-transfer-v1';
  function read(){
    try{
      const value=JSON.parse(sessionStorage.getItem(key));
      if(!value || routes[value.target]!==location.pathname)return null;
      sessionStorage.removeItem(key);
      if(Date.now()-value.time<60000)return value;
    }catch{}
    return null;
  }
  const incoming=read();
  function mount(parent,get,allowed=null){
    parent.replaceChildren();
    const bar=document.createElement('div');bar.className='bar';bar.style.cssText='display:flex;flex-wrap:wrap;gap:.55rem;align-items:center;margin:.5rem 0';parent.append(bar);
    const select=document.createElement('select');select.style.width='auto';select.setAttribute('aria-label','Analysis destination');
    for(const [value,name] of Object.entries(labels))if(routes[value]!==location.pathname&&(!allowed||allowed.includes(value)))select.add(new Option(name,value));
    const go=document.createElement('button'),message=document.createElement('small');
    go.type='button';go.textContent='Send selection';message.setAttribute('role','status');
    bar.append(select,go,message);
    go.onclick=async()=>{
      go.disabled=true;message.textContent='';
      try{
        const target=select.value;
        const payload=await get(target);
        const sites=[...new Set(payload.sites||[])];
        const ids=[...new Set(payload.ids||sites.map(s=>s.split(' ')[0]))].filter(Boolean);
        if(!ids.length)throw Error('Select one or more entries first.');
        if(target==='spatial'&&ids.length!==1)throw Error('Select exactly one protein for spatial analysis.');
        if(['sites','structures','candidates','compare','regions','replication','crosstalk'].includes(target)){
          const limit=target==='structures'?100:target==='sites'?500:target==='compare'?10000:30000;
          if(!sites.length)throw Error('No reported site coordinates in this selection.');
          if(sites.length>limit)throw Error('Narrow the selection to '+limit+' sites or fewer.');
        }
        sessionStorage.setItem(key,JSON.stringify({target,time:Date.now(),ids,sites,background:payload.background}));
        location.assign(routes[target]);
      }catch(e){message.textContent=e.message;}
      finally{go.disabled=false;}
    };
  }
  function siteKeys(rows){
    return [...new Set(rows.filter(r=>r.accession&&/^[A-Z]$/.test(r.site_residue)&&/^[1-9]\d*$/.test(r.position_in_protein))
      .map(r=>r.accession+' '+r.site_residue+r.position_in_protein))];
  }
  function notice(parent,text){
    const p=document.createElement('p');p.setAttribute('role','status');p.textContent=text;parent.prepend(p);
  }
  return {mount,incoming,siteKeys,notice};
})();
