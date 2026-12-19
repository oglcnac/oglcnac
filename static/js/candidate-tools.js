(function(root){
  'use strict';
  const label=r=>r.species+' · '+r.id+' '+r.site;
  // A maximum of two substitutions leaves at least one of three blocks identical.
  function collapse(rows,mode){
    if(!mode||mode==='all')return rows;
    const groups=new Map(),blocks=new Map(),out=[];
    for(const r of rows){
      let target;
      if(mode==='window'&&!r.window.includes('-')){
        const tokens=[r.window.slice(0,4),r.window.slice(4,8),r.window.slice(8)].map((v,i)=>i+v);
        let best=Infinity;
        for(const token of tokens)for(const i of blocks.get(token)||[]){
          if(i>=best)break;
          let mismatch=0;
          for(let j=0;j<11&&mismatch<3;j++)if(out[i].window[j]!==r.window[j])mismatch++;
          if(mismatch<=2)best=i;
        }
        target=out[best];
        if(!target)for(const token of tokens){
          if(!blocks.has(token))blocks.set(token,[]);
          blocks.get(token).push(out.length);
        }
      }else{
        let key;
        if(mode==='protein')key=r.species+'|'+r.id;
        if(mode==='gene'&&r.gene)key=r.species+'|'+r.gene.toUpperCase();
        if(mode==='oma')key=r.oma;
        if(key){target=groups.get(key);if(!target)groups.set(key,r);}
      }
      if(target)target.members.push(label(r));
      else{r.members=[];out.push(r);}
    }
    return out;
  }
  function accepts(r,s,n=r.papers,threshold=Number(s.minIdentity)){
    const strong=r.identity!=null&&r.identity>=threshold&&r.aligned>=Number(s.minAligned);
    return (!s.multiple||n>=Number(s.minPapers))&&(!s.conserved||strong)&&(!s.resolved||r.pdb.length>0)&&
      (!s.cluster||r.ptms>=Number(s.minPTMs))&&(!s.shared||!!r.near?.some(([n])=>n===0))&&
      (!s.rare||(n>0&&n<=Number(s.maxPapers)&&(strong||r.pdb.length>0)))&&(!s.condition||!!r.variants?.length);
  }
  function assess(result,s,sizes){
    const rows=result.rows.map(r=>({...r})),n=rows.length;
    if(s.sensitivity){
      const removals=new Map(),passes=(r,papers)=>papers>0&&accepts(r,s,papers);
      const low=Math.max(0,+s.minIdentity-10),high=Math.min(100,+s.minIdentity+10);
      for(const r of rows){
        // Omitting any one distinct supporting PMID reduces this site's count by one.
        r.retention=r.papers?(passes(r,r.papers-1)?100:0):null;
        r.lowPass=passes(r,r.low.length);
        r.looser=accepts(r,s,r.papers,low);r.stricter=accepts(r,s,r.papers,high);
        for(const id of r.pmids){
          if(!removals.has(id))removals.set(id,{id,size:sizes[id],affected:0,lost:0});
          const study=removals.get(id);study.affected++;
          if(!passes(r,r.papers-1))study.lost++;
        }
      }
      result.sensitivity={n,ltp:rows.filter(r=>r.lowPass).length,low,high,
        looser:rows.filter(r=>r.looser).length,stricter:rows.filter(r=>r.stricter).length,
        studies:[...removals.values()].sort((a,b)=>b.lost-a.lost||b.size-a.size)};
    }
    result.rows=collapse(rows,s.groupBy);
    if(s.groupBy!=='all')result.summary+=' '+result.rows.length+' representatives · '+(n-result.rows.length)+' sites folded.';
  }
  const api={collapse,accepts,assess};
  if(typeof module!=='undefined')module.exports=api;
  else root.CandidateTools=api;
})(globalThis);
