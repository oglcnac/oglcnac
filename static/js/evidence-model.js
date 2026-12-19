// Descriptive comparisons only. Missing quantities never enter reference distributions.
(function(root){
  'use strict';
  const metrics={
    papers:'Atlas papers',methods:'Method labels',samples:'Sample labels',clear:'Unambiguous rows',
    unique:'Unique peptide rows',identity:'Ortholog identity (%)',confidence:'Site pLDDT',
    structures:'Confirmed PDB entries',ptms:'PTM positions (±5)',degree:'Physical partners'
  };
  const key=(species,id)=>species+'|'+id;
  function group(items,by){
    const map=new Map();
    for(const item of items){
      const k=by(item);
      if(!map.has(k))map.set(k,[]);
      map.get(k).push(item);
    }
    return map;
  }
  function ranks(items,field,minimum=2){
    const rows=items.filter(x=>Number.isFinite(x[field])).sort((a,b)=>a[field]-b[field]);
    const n=rows.length;
    if(n<minimum)return;
    for(let i=0,j;i<n;i=j){
      j=i+1;
      while(j<n&&rows[j][field]===rows[i][field])j++;
      const value=50*(i+j)/n;
      for(let t=i;t<j;t++)rows[t].ranks[field]={value,n};
    }
  }
  function prepare(data){
    const proteins=data.proteins.map(([species,id,gene,name,atlas,pin,publications,degree,gridPapers,inPin,conflict])=>{
      const lower=publications?2**Math.floor(Math.log2(publications)):0;
      const band=lower>1?lower+'–'+(lower*2-1):String(lower);
      return {species,id,gene,name,atlas,pin,publications,degree,gridPapers,inPin,conflict,band,ranks:{}};
    });
    const lookup=new Map(proteins.map(p=>[key(p.species,p.id),p]));
    for(const cohort of group(proteins,p=>p.species).values())ranks(cohort,'degree');
    for(const peers of group(proteins.filter(p=>p.degree!=null),p=>key(p.species,p.band)).values()){
      const values=peers.map(p=>p.degree).sort((a,b)=>a-b),n=peers.length;
      for(const p of peers){
        p.peerN=n;p.relative=p.degree;p.distribution=values;
        if(n>=5)p.median=(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2;
      }
      ranks(peers,'relative',5);
      for(const p of peers)p.adjusted=p.ranks.relative?.value??null;
    }
    const sites=data.rows.map(([species,id,site,window,records,pmids,methods,samples,ltp,clear,unique,exact,aligned,
      confidence,segments,checked,pdb,regions,near,variants,model,oma,low=[]])=>{
      const protein=lookup.get(key(species,id));
      const r={species,id,site,window,records,pmids,methodLabels:methods,samples,ltp,clear,unique,exact,aligned,
        confidence,segments,checked,pdb,regions,near,variants,model,oma,low,protein,gene:protein.gene,name:protein.name,
        degree:protein.degree,papers:pmids.length,methods:methods.length,identity:aligned&&exact!=null?100*exact/aligned:null,
        structures:checked>0?pdb.length:null,ptms:near?new Set(near.map(x=>x[0])).size:null,ranks:{}};
      r.ranks.degree=protein.ranks.degree;
      return r;
    });
    for(const cohort of group(sites,r=>r.species).values())
      for(const field of Object.keys(metrics))if(field!=='degree')ranks(cohort,field);
    return {sites,proteins,meta:data.meta,studySizes:data.studySizes};
  }
  function overlap(a,b){
    if(!a?.length||!b?.length)return null;
    const union=new Set([...a,...b]);
    return (new Set(a).size+new Set(b).size-union.size)/union.size;
  }
  const similarities={
    sequence:(a,b)=>{
      let n=0,same=0;
      for(let i=0;i<11;i++){
        if(i===5||a.window[i]==='-'||b.window[i]==='-')continue;
        n++;if(a.window[i]===b.window[i])same++;
      }
      return n>=5?same/n:null;
    },
    confidence:(a,b)=>a.confidence==null||b.confidence==null?null:1-Math.abs(a.confidence-b.confidence)/100,
    conservation:(a,b)=>a.identity==null||b.identity==null?null:1-Math.abs(a.identity-b.identity)/100,
    regions:(a,b)=>overlap(a.regions,b.regions),
    ptms:(a,b)=>overlap(a.near?.map(String),b.near?.map(String)),
    methods:(a,b)=>overlap(a.methodLabels,b.methodLabels)
  };
  function similar(seed,row,features){
    const parts=features.map(k=>similarities[k](seed,row));
    if(!parts.length||parts.includes(null))return null;
    return {parts,mean:parts.reduce((a,b)=>a+b,0)/parts.length};
  }
  const api={prepare,metrics,similar};
  if(typeof module!=='undefined')module.exports=api;
  else root.EvidenceModel=api;
})(globalThis);
