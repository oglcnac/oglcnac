(()=>{
  const {$,json,add,link,table}=ResearchTools;
  const tools=[
    ['candidates','Filter candidates, shortlist and study sensitivity'],
    ['similar','Similar sites and motif similarity'],['bias','Publication bias and physical partner coverage'],
    ['structures','Structural evidence, DNA and RNA contacts, solvent exposure'],
    ['peptides','Peptide mapping'],['replication','Evidence across studies'],['compare','Compare datasets'],
    ['pathways','GO and Reactome enrichment'],['regions','Domain and region enrichment'],
    ['crosstalk','PTM crosstalk and phosphorylation'],['spatial','Spatial analysis and 3D distances'],
    ['quantitative','Quantitative proteomics'],['sites','Site annotation and motifs'],
    ['evidence','Samples and publications'],['examples','Guided analyses']
  ];
  let cached,serial=0;
  async function search(){
    const token=++serial,input=$('query').value.trim();
    const results=$('results'),status=$('status'),jump=$('jump');
    results.replaceChildren();jump.replaceChildren();status.textContent='';
    if(!input)return;
    status.textContent='Searching the public indexes…';
    try{
      cached??=Promise.all(['research-search.json','evidence-profiles.json','ogt-pin-records.json',
        'atlas-research/studies.json','atlas-pathways.json'].map(json)).catch(e=>{cached=null;throw e;});
      const [atlas,profiles,pin,studies,paths]=await cached;
      if(token!==serial)return;
      const words=input.slice(0,160).toLowerCase().split(/\s+/);
      const has=(...parts)=>{
        const text=parts.flat(2).join(' ').toLowerCase();
        return words.every(w=>text.includes(w));
      };
      let total=0;
      const group=(id,name,headers,rows)=>{
        if(!rows.length)return;
        total+=rows.length;
        link(jump,name+' ('+rows.length+')','#'+id);
        const title=add(results,'h2',name+' · '+rows.length);title.id=id;
        table(add(results,'div'),headers,rows,8);
      };
      const protein=id=>cell=>link(cell,id,'/atlas/detail/?id='+encodeURIComponent(id));
      const paper=id=>cell=>link(cell,id,'/atlas/study/?pmid='+encodeURIComponent(id));
      const names=new Map(atlas.map(([sp,id,g,n])=>[sp+'|'+id,[g,n]]));
      group('proteins','Atlas proteins',['Accession','Gene','Name','Species'],atlas.filter(r=>has(...r.slice(0,4))).map(([sp,id,g,n])=>[protein(id),g,n,sp]));
      group('sites','Verified sites',['Site','Gene','Species','Window','Region or PTM','Papers'],profiles.rows.flatMap(r=>{
        const [sp,id,site,window,,pmids,methods]=r,[gene,name]=names.get(sp+'|'+id)||[];
        const labels=[...(r[17]||[]),...(r[18]||[]).map(([n,t])=>t+' ('+n+')')];
        if(!has(id,sp,site,gene,name,window,pmids,methods,labels))return [];
        return [[c=>link(c,id+' '+site,'/atlas/site/?'+new URLSearchParams({id,species:sp,site:site.slice(1),aa:site[0]})),gene,sp,window,labels.join(' · '),pmids.length]];
      }));
      group('interactions','OGT-PIN records',['Partner','Gene','Protein','Method','PMID'],pin.filter(r=>has(r.uuid_a,r.uuid_b,r.gene_name_a,r.gene_name_b,r.protein_name_b,r.pmid,r.detection_method,r.ncbi_id_b)).map(r=>[
        r.uuid_b?c=>link(c,r.uuid_b,'/ogt-pin/detail/?id='+encodeURIComponent(r.uuid_b)):'Unmapped',r.gene_name_b,r.protein_name_b,r.detection_method,r.pmid]));
      group('studies','Publications',['PMID','Title','Journal','Year'],studies.studies.filter(({pmid,paper:p})=>has(pmid,p?.title,p?.authors,p?.journal,p?.year,p?.doi)).map(({pmid,paper:p})=>[paper(pmid),p?.title,p?.journal,p?.year]));
      group('experiments','Experimental context',['Protein','Gene','Species','Methods, samples and conditions','PMIDs'],atlas.filter(r=>has(r)).map(([sp,id,g,,labels,pmids])=>[
        protein(id),g,sp,c=>{const d=add(c,'details');add(d,'summary',labels.length+' indexed labels');add(d,'p',labels.join(' · '));},pmids.join(', ')]));
      const annotations=[];
      for(const [id,[,codes]] of Object.entries(paths.proteins)){
        const matches=codes.filter(code=>has(id,code,paths.terms[code]));
        if(matches.length)annotations.push([protein(id),matches.map(k=>k+' · '+paths.terms[k][1]).join(' / ')]);
      }
      group('annotations','GO and Reactome',['Protein','Annotations'],annotations);
      group('tools','Research tools',['Tool'],tools.filter(r=>has(r)).map(([slug,title])=>[c=>link(c,title,'/analysis/'+slug+'/')]));
      status.textContent=total?total.toLocaleString()+' matches across '+jump.children.length+' groups. Counts may overlap.':'No matches. Try fewer words or a UniProt accession.';
    }catch{status.textContent='Index unavailable. Retry the search.';}
  }
  $('search-all').onsubmit=e=>{
    e.preventDefault();history.pushState({},'','?'+new URLSearchParams({q:$('query').value.trim()}));search();
  };
  function restore(){$('query').value=new URLSearchParams(location.search).get('q')||'';search();}
  window.addEventListener('popstate',restore);restore();
})();
