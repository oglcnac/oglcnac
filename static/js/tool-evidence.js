(async()=>{
  const {$,add,link,json,table,csv,siteLink}=ResearchTools;
  const chosen=new Set(),papers=new Map();
  let data,groups,visible,motifRevision=0;
  function motif(sites){
    async function render(){
      const revision=++motifRevision;
      $('logo').replaceChildren();
      $('logo-save').disabled=$('freq-save').disabled=true;
      if(!$('motif').open)return;
      $('motif-status').textContent='Checking the reference sequences…';
      try{
        const {sequences}=await OglcnacStaticData.loadAtlasSequenceSnapshot();
        if(revision!==motifRevision)return;
        const matches=[];
        for(const key of sites){
          const [id,site]=key.split(' '),position=Number(site.slice(1)),seq=sequences[id];
          if(seq?.[position-1]===site[0])matches.push({position,seq});
        }
        $('motif-status').textContent=matches.length+' of '+sites.length+' sites matched the Atlas sequences.';
        if(!matches.length)return;
        const frequencies=drawSequenceLogo($('logo'),matches,Number($('window').value));
        $('logo-save').disabled=$('freq-save').disabled=false;
        $('logo-save').onclick=()=>ResearchTools.svg('selected-sites',$('logo').firstChild);
        $('freq-save').onclick=()=>csv('selected-site-frequencies',frequencies);
      }catch{if(revision===motifRevision)$('motif-status').textContent='Sequence snapshot unavailable.';}
    }
    $('motif').ontoggle=$('window').onchange=render;
    render();
  }
  const aliases=new Map([['hek 293 cells','hek293 cells'],['hek 293t cells','hek293t cells'],['placentas','placenta']]);
  const normalize=text=>{const clean=text.toLowerCase().trim().replace(/\s+/g,' ');return aliases.get(clean)||clean;};
  const list=s=>[...s].join(' | ');
  const count=(g)=>[g.name,g.records,g.proteins.size,g.sites.size,g.studies.size,list(g.methods),list(g.samples)];
  const headers=['Group','Records','Proteins','Sites','Papers','Methods','Sample labels'];
  function group(){
    chosen.clear();
    const byPaper=$('view').value==='studies';
    groups=new Map();
    for(const [species,sample,pmid,id,aa,pos,method,assignment] of data){
      if(($('species').value&&$('species').value!==species)||($('clear-only').checked&&assignment!=='unambiguous'))continue;
      const raw=sample||'Sample not reported';
      const key=byPaper?pmid:(species||'unreported')+'|'+normalize(raw);
      if(!groups.has(key))groups.set(key,{name:byPaper?'PMID '+pmid:(species||'unreported')+' · '+raw,pmid:byPaper?pmid:null,
        description:byPaper?papers.get(pmid)||'':'',records:0,proteins:new Set(),sites:new Set(),methods:new Set(),studies:new Set(),samples:new Set()});
      const g=groups.get(key);
      g.records++;if(id)g.proteins.add(id);
      if(id&&/^[A-Z]$/.test(aa)&&/^[1-9]\d*$/.test(pos))g.sites.add(id+' '+aa+pos);
      g.methods.add(method||'Unreported');g.studies.add(pmid);g.samples.add(raw);
    }
    filter();compare();
  }
  function filter(){
    const term=$('search').value.trim().toLowerCase();
    visible=[...groups.values()].filter(g=>[g.name,g.description,...g.samples,...g.studies].join(' ').toLowerCase().includes(term)).sort((a,b)=>b.records-a.records);
    $('status').textContent=visible.length+' groups · '+visible.reduce((n,g)=>n+g.records,0).toLocaleString()+' records. Add one to six groups below.';
    $('catalog').disabled=!visible.length;
    FigureBuilder.bars($('figure'),'atlas-coverage','Reported sites by group · top 15',visible.map(g=>[g.name,g.sites.size]).sort((a,b)=>b[1]-a[1]));
    table($('groups'),['Selection','Group','Records','Proteins','Sites','Papers','Methods'],visible.map(g=>[
      c=>{
        const b=add(c,'button',chosen.has(g)?'Remove':'Add');b.setAttribute('aria-pressed',chosen.has(g));
        b.onclick=()=>{
          if(chosen.has(g))chosen.delete(g);
          else if(chosen.size<6)chosen.add(g);
          else{$('status').textContent='Remove one group before adding another.';return;}
          b.textContent=chosen.has(g)?'Remove':'Add';b.setAttribute('aria-pressed',chosen.has(g));compare();
        };
      },
      c=>{
        c.style.minWidth='14rem';
        if(g.pmid){link(c,g.name,'/atlas/study/?pmid='+g.pmid);add(c,'small',g.description);}
        else{c.append(g.name);if(g.samples.size>1)add(c,'small',list(g.samples));}
      },g.records,g.proteins.size,g.sites.size,g.studies.size,list(g.methods)
    ]),35);
  }
  function compare(){
    const picks=[...chosen];
    $('result').hidden=$('picked').hidden=!picks.length;
    if(!picks.length)return;
    $('picked').textContent='Selected · ';
    for(const g of picks){
      const btn=add($('picked'),'button',g.name+' ×');btn.onclick=()=>{chosen.delete(g);filter();compare();};
    }
    const column=type=>{
      const totals=new Map();
      for(const g of picks)for(const item of g[type])totals.set(item,(totals.get(item)||0)+1);
      return totals;
    };
    const proteins=column('proteins'),sites=column('sites');
    const sub=$('subset');sub.replaceChildren();
    sub.add(new Option('Union of all groups','all'));
    if(picks.length>1){
      sub.add(new Option('Shared by all groups','shared'));
      picks.forEach((g,i)=>sub.add(new Option('Unique to '+g.name,String(i))));
    }
    table($('metrics'),headers,picks.map(count));
    $('matrix').onclick=()=>csv('study-groups',[headers,...picks.map(count)]);
    function subset(){
      const select=(totals,type)=>[...totals].filter(([key,n])=>sub.value==='all'||(sub.value==='shared'?n===picks.length:n===1&&picks[Number(sub.value)][type].has(key))).map(r=>r[0]);
      const included=select(sites,'sites'),ids=select(proteins,'proteins');
      $('overview').textContent=ids.length+' protein accessions · '+included.length+' reported sites. Protein and site overlaps are counted separately.';
      const rows=included.map(key=>[...key.split(' '),...picks.map(g=>Number(g.sites.has(key)))]);
      $('save').disabled=!included.length&&!ids.length;
      $('save').onclick=()=>csv('selected-evidence',[['level','accession','site',...picks.map(g=>g.name)],...ids.map(id=>['protein',id,'',...picks.map(g=>Number(g.proteins.has(id)))]),...rows.map(r=>['site',...r])]);
      motif(included);
      ToolTransfer.mount($('handoff'),target=>({sites:included,ids:['sites','compare','replication','regions','crosstalk'].includes(target)||$('scope').value==='site'?[...new Set(included.map(key=>key.split(' ')[0]))]:ids}));
      table($('sites'),['Reported site',...picks.map(g=>g.name)],rows.map(([id,aa,...flags])=>[siteLink(id,aa),...flags.map(f=>f?'Yes':'—')]),25);
    }
    sub.onchange=subset;subset();
  }
  try{
    const [index,studies]=await Promise.all([json('atlas-samples-v1.json'),json('atlas-research/studies.json')]);
    if(index.fields.join(',')!=='species,sample_type,pmid,accession,site_residue,position_in_protein,method,ambiguous')throw Error('Unsupported sample index');
    data=index.rows.map(row=>row.map((v,i)=>index.labels[i][v]));
    for(const s of studies.studies)papers.set(s.pmid,s.paper?.title||'');
    for(const species of index.labels[0].filter(Boolean))$('species').add(new Option(species,species));
    $('view').value=new URLSearchParams(location.search).get('view')==='studies'?'studies':'samples';
    $('view').onchange=()=>{$('search').value='';group();};
    $('species').onchange=$('clear-only').onchange=group;
    $('search').oninput=filter;
    $('catalog').onclick=()=>csv('atlas-groups',[headers,...visible.map(count)]);
    $('example').onclick=()=>{
      $('species').value='human';$('clear-only').checked=false;$('search').value='';group();
      for(const g of visible.slice(0,2))chosen.add(g);
      filter();compare();$('subset').value='shared';$('subset').onchange();
    };
    group();
  }catch(e){$('status').textContent='Evidence unavailable. Reload to retry.';console.error(e);}
})();
