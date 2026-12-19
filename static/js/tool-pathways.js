(()=>{
  const {$,add,link,json,table,csv}=ResearchTools;
  let metadata,results=[], shown=[], source, revision=0;
  function reset(){
    revision++;$('results').hidden=true;$('status').textContent='';$('excluded').replaceChildren();
  }
  function parse(text){
    const ids=new Set();
    for(const raw of text.trim().split(/\r?\n/)){
      if(!raw.trim())continue;
      const line=raw.trim().toUpperCase();
      if(!/^[A-Z0-9]{6,10}(-\d+)?([,\s]+[A-Z]\d+)?$/.test(line))throw Error('Use one accession per line, optionally followed by a site. Check “'+raw.slice(0,50)+'”.');
      ids.add(line.split(/[,\s]/)[0]);
    }
    return [...ids];
  }
  function exclusions(name,ids){
    if(!ids.length)return;
    const details=add($('excluded'),'details');
    add(details,'summary',ids.length+' '+name+' excluded · unavailable or outside the eligible set');
    add(details,'p',ids.join(', '));
  }
  function display(){
    const term=$('search').value.toLowerCase();
    shown=results.filter(t=>(!$('significant').checked||t.q<=.05)&&(t.name+' '+t.id).toLowerCase().includes(term));
    $('summary').textContent=shown.length+' terms shown · '+results.filter(t=>t.q<=.05).length+' with adjusted P ≤ 0.05';
    $('save').disabled=!shown.length;
    const headers=[...Object.keys(metadata),'id','name','K','members','N','n','k','fold','p','q'];
    const values=shown.map(t=>[...Object.values(metadata),t.id,t.name,t.K,t.members.join('|'),t.N,t.n,t.k,t.fold,t.p,t.q]);
    window.AnalysisWorkspace?.result({headers,values,summary:$('status').textContent});
    FigureBuilder.bars($('figure'),'enrichment-hits','Top terms by P · selected protein counts',shown.map(t=>[t.name,t.k]));
    const fmt=n=>n===0?'< 1e−300':n.toPrecision(3);
    table($('table'),['Term','Selected','Background','Fold','P','Adjusted P','Proteins'],shown.map(t=>[
      cell=>link(cell,t.name+' · '+t.id,t.id.startsWith('GO:')?'https://amigo.geneontology.org/amigo/term/'+t.id:'https://reactome.org/content/detail/'+t.id),
      t.k+'/'+t.n,t.K+'/'+t.N,t.fold.toFixed(2),fmt(t.p),fmt(t.q),cell=>{
        const d=add(cell,'details');add(d,'summary',t.k+' hits');
        for(const acc of t.members)link(d,acc+' ','/atlas/detail/?id='+acc);
      }
    ]),50);
  }
  if(ToolTransfer.incoming){
    if(ToolTransfer.incoming.background)$('background').value=ToolTransfer.incoming.background.join('\n');
    $('query').value=ToolTransfer.incoming.ids.join('\n');
    ToolTransfer.notice($('query').closest('.rt'),'Transferred '+ToolTransfer.incoming.ids.length+' distinct proteins. Check the background before testing.');
  }
  $('run').onclick=async()=>{
    reset();const token=revision;
    try{
      const group=$('set').value, min=Number($('min').value), ids=parse($('query').value), custom=parse($('background').value);
      if(!ids.length)throw Error('Enter protein accessions first.');
      $('status').textContent='Loading GO and Reactome annotations…';
      source ||= await json('atlas-pathways.json');
      if(token!==revision)return;
      const {proteins,terms,release}=source;
      const valid=id=>proteins[id]?.[1].some(code=>terms[code][0]===group);
      const selected=new Set(ids.filter(valid));
      exclusions('input proteins',ids.filter(id=>!selected.has(id)));
      if(!selected.size)throw Error('No eligible proteins in this annotation set.');
      const taxa=new Set([...selected].map(id=>proteins[id][0]));
      if(taxa.size!==1)throw Error('Separate species before testing. Multiple taxa found.');
      const taxon=[...taxa][0], bg=(custom.length?custom:Object.keys(proteins)).filter(id=>valid(id)&&proteins[id][0]===taxon);
      const universe=new Set(bg);
      exclusions('background proteins',custom.filter(id=>!universe.has(id)));
      const missing=[...selected].filter(id=>!universe.has(id));
      if(missing.length)throw Error('Missing from background · '+missing.join(', '));
      const N=bg.length,n=selected.size;
      if(n>=N)throw Error('Include additional eligible background proteins.');
      const counts=new Map();
      for(const acc of bg)for(const id of proteins[acc][1]){
        if(terms[id][0]!==group)continue;
        if(!counts.has(id))counts.set(id,{id,name:terms[id][1],K:0,members:[],N,n});
        const t=counts.get(id);t.K++;if(selected.has(acc))t.members.push(acc);
      }
      const all=[...counts.values()].filter(t=>t.K>=min&&t.K<N);
      for(const t of all){
        t.k=t.members.length;t.fold=t.k*N/(n*t.K);
        t.p=SiteUpperTail(N,t.K,n,t.k);
      }
      all.sort((a,b)=>a.p-b.p);
      let q=1;
      for(let i=all.length-1;i>=0;i--)all[i].q=q=Math.min(q,all[i].p*all.length/(i+1));
      results=all.filter(t=>t.k>0);
      $('status').textContent=n+' selected · '+N+' background · '+all.length+' terms tested · taxon '+taxon+' · UniProt '+release;
      metadata={release,taxon,set:group,minimum:min,tests:all.length};
      $('save').onclick=()=>csv('pathway-enrichment',shown.map(t=>({release,taxon,set:group,minimum:min,tests:all.length,...t,members:t.members.join('|')})));
      $('search').value='';$('significant').checked=false;$('results').hidden=false;display();
    }catch(e){if(token===revision)$('status').textContent=e.message;}
  };
  $('query').oninput=$('background').oninput=$('set').onchange=$('min').onchange=reset;
  $('search').oninput=$('significant').onchange=display;
  $('example').onclick=()=>{reset();$('query').value='O15294\nP04637\nP12270\nQ15436\nP08670\nP63261';$('background').value='';};
})();
