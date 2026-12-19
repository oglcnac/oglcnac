window.EvidenceProfile=(()=>{
  const {$,add,link,json}=ResearchTools;
  const {metrics,prepare}=EvidenceModel;
  const note='Percentiles use the same species and available observations only. Ties share the midpoint of their group. Partner counts compare distinct BioGRID-matched OGT-PIN proteins. Other metrics compare sequence-verified Atlas sites. A higher percentile means a larger value, without implying function.';
  const pct=v=>v.toFixed(1)+'%';
  function gaps(r){
    const reasons=[];
    if(!r.clear)reasons.push('No unambiguous localization recorded');
    else if(r.clear<r.records)reasons.push('Includes ambiguous reports');
    if(!r.unique)reasons.push('No unique within-protein peptide with a matching offset');
    if(!r.papers)reasons.push('No indexed PMID');
    if(r.confidence==null)reasons.push('No verified site pLDDT');
    if(!r.methods)reasons.push('No reported method label');
    if(!r.aligned)reasons.push('No assessable aligned ortholog');
    if(!r.checked)reasons.push(r.segments===0?'No PDB segment in the snapshot':'PDB residue unassessed');
    else if(r.checked<r.segments)reasons.push('Partial PDB review');
    if(!r.near)reasons.push('PTM snapshot unavailable');
    if(!r.regions)reasons.push('Region snapshot unavailable');
    if(!r.variants)reasons.push('Outside verified variant snapshot');
    if(r.degree==null)reasons.push(r.protein.conflict?'Conflicting PIN species for this accession':r.protein.inPin?'No matched physical partner record':'Outside OGT-PIN partner panel');
    return reasons;
  }
  function render(parent,r){
    const url=new URLSearchParams({id:r.id,site:r.site,species:r.species});
    const nav=add(parent,'p');
    link(nav,'Similar sites','/analysis/similar/?'+url);nav.append(' · ');
    link(nav,'Export this site','/analysis/candidates/?'+url);nav.append(' · ');
    link(nav,'Study coverage','/analysis/bias/?id='+encodeURIComponent(r.id));
    add(parent,'p',note);
    const table=add(parent,'table');
    const head=table.createTHead().insertRow(),body=table.createTBody();
    for(const label of ['Evidence','Value','Percentile','Group size'])add(head,'th',label).scope='col';
    for(const [field,label] of Object.entries(metrics)){
      const row=body.insertRow(),rank=r.ranks[field];
      add(row,'th',label).scope='row';
      row.insertCell().textContent=r[field]==null?'—':field==='identity'?pct(r.identity)+' ('+r.exact+'/'+r.aligned+')':r[field];
      const cell=row.insertCell();
      if(rank){
        const bar=add(cell,'meter');bar.max=100;bar.value=rank.value;bar.setAttribute('aria-label',label+' percentile');
        cell.append(' '+rank.value.toFixed(1));
      }else cell.textContent='—';
      row.insertCell().textContent=rank?.n.toLocaleString()||'—';
    }
    add(parent,'h3','Coverage and limits');
    add(parent,'p','Sequence matched · '+r.window+' · '+r.clear+' of '+r.records+' records unambiguous. Functional effects have not been assessed here.');
    add(parent,'p',r.pdb.length?'Confirmed PDB entries · '+r.pdb.join(', '):r.checked?'No matching residue in checked entries.':'No confirmed structure measurement.');
    add(parent,'p',r.near?.length?'Nearby PTMs · '+r.near.map(([n,t])=>t+' ('+(n>0?'+':'')+n+')').join(', '):r.near?'No annotated PTMs in this window.':'PTM coverage unavailable.');
    const list=add(parent,'ul');
    for(const reason of gaps(r))add(list,'li',reason);
  }
  function mount(id,site,species,mapped){
    const section=$('profile'),parent=$('profile-content');
    section.hidden=false;
    if(!mapped){parent.textContent='Reference sequence or residue mismatch. Percentiles and similarity require a verified coordinate.';return;}
    let loaded=false;
    section.ontoggle=async()=>{
      if(!section.open||loaded)return;
      loaded=true;parent.textContent='Loading comparison groups…';
      try{
        const version=await json('analysis-version.json');
        const {sites}=prepare(await json('evidence-profiles.json?v='+version.revision));
        const matches=sites.filter(r=>r.site===site&&r.id===id&&species.includes(r.species));
        parent.replaceChildren();
        if(!matches.length)parent.textContent='No matched profile in this release.';
        for(const r of matches){
          add(parent,'h3',r.id+' '+site+' · '+r.species);
          render(parent,r);
        }
      }catch{parent.textContent='Profile unavailable. Close and reopen to retry.';loaded=false;}
    };
  }
  return {mount,note,gaps};
})();
