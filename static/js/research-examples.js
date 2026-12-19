(()=>{
  const {$,add,link}=ResearchTools;
  const cases=[
    ['Which sites retain support after removing a paper?','candidates',{species:'human',multiple:1,sensitivity:1},'minPapers','Minimum papers',[2,3,5],
      'Compare the retained counts after each PMID omission. A site supported by exactly the required number drops out when one supporting paper is removed. Reused datasets can still inflate support.'],
    ['How many distinct candidates remain?','candidates',{species:'human',conserved:1,resolved:1,sort:'papers'},'groupBy','Group by',['protein','gene','oma','window','all'],
      'Compare representative counts, then expand Details to inspect folded sites. Representative order follows paper counts, not functional importance.'],
    ['Which sites resemble TPR S111?','similar',{species:'human',seed:'P12270 S111',sequence:1,exclude:1},'conservation','Include conservation',[[0,'No'],[1,'Yes']],
      'Compare the number of eligible sites. Requiring conservation removes candidates without an assessable alignment.'],
    ['How does TPR compare with its peers?','bias',{term:'P12270'},'matched','Require a BioGRID match',[[1,'Yes'],[0,'No']],
      'Check the publication band and median. An interaction count belongs to the protein, not to a particular residue.'],
    ['Where is SEC23A S97 in the structure?','structures',{id:'Q15436',site:'S97'},'partner','Contact filter',['all','protein','DNA','RNA'],
      'Select model or assembly measurements, then run. Check the chain, confidence and missing coordinates before interpreting a lack of contacts.']
  ];
  for(const [title,slug,options,field,label,values,hint] of cases){
    const section=add($('cases'),'section');add(section,'h2',title);add(section,'p',hint);
    const bar=add(section,'div');bar.className='bar';
    const select=add(add(bar,'label',label+' '),'select');
    for(const item of values){const [value,name]=Array.isArray(item)?item:[item,item];select.add(new Option(name,value));}
    const a=add(bar,'a','Open analysis →');
    select.onchange=()=>{a.href='/analysis/'+slug+'/?'+new URLSearchParams({view:1,...options,[field]:select.value});};select.onchange();
  }
})();
