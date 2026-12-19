(async()=>{
  'use strict';
  // Spreadsheet formula prefixes, matching table-utils.js: signed numbers stay numeric.
  const FORMULA=/^(?![+-]+$)(?!\s*[+-](?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$)\s*[=+@-]/i;
  const {$,add,link,table,json}=ResearchTools;
  const {prepare,similar,metrics}=EvidenceModel;
  const {gaps,note}=EvidenceProfile;
  const slug=location.pathname.split('/')[2],bias=slug==='bias',match=slug==='similar';
  const params=new URLSearchParams(location.search),filters=$('filters');
  const key=r=>r.id+' '+r.site;
  const number=v=>v==null?'—':Number(v.toFixed(2));
  const reasons={sequence:'Flanking sequence',confidence:'Site pLDDT',conservation:'Conservation',regions:'Annotated regions',ptms:'PTM pattern',methods:'Method labels'};
  const controls=[],checks=[];
  function control(parent,id,label,type='text',value=''){
    const box=add(parent,'label',label);
    const tag=Array.isArray(type)?'select':type==='textarea'?'textarea':'input';
    const el=add(box,tag);el.id=id;
    if(tag==='select')for(const [v,text] of type)el.add(new Option(text,v));
    if(tag==='input')el.type=type;
    if(type==='checkbox'){box.prepend(el);el.checked=!!value;}
    else if(value!=='')el.value=value;
    controls.push(el);
    return el;
  }
  const group=(p,title)=>{
    const f=add(p,'fieldset');add(f,'legend',title);
    const g=add(f,'div');g.className='choices';return g;
  };
  const detail=(parent,title)=>{const d=add(parent,'details');add(d,'summary',title);return d;};
  const bar=parent=>{const d=add(parent,'div');d.className='controls';return d;};
  const notice=text=>{$('status').textContent=text;};
  const button=(parent,label,id)=>{const b=add(parent,'button',label);b.id=id;return b;};
  const settings=()=>Object.fromEntries(controls.map(c=>[c.id,c.type==='checkbox'?c.checked:c.value]));
  const list=v=>v==null?null:v.join(' | ');
  const method=text=>add($('method'),'p',text);
  const url=r=>'/atlas/site/?'+new URLSearchParams({id:r.id,site:r.site.slice(1),aa:r.site[0],species:r.species});
  const id=params.get('id')||'',site=params.get('site')||'';
  const query=bar(filters);
  if(match)control(query,'seed','Reference site','text',id&&site?id+' '+site:'P12270 S111');
  const species=control(query,'species',match?'Reference and search species':'Species',[['','All species']]);
  control(query,'term',bias?'Gene or accession':'Gene, accession or annotation','search',bias?id:'');
  if(!bias)control(query,'residue','Residue',[['','All'],['S','Serine'],['T','Threonine'],['Y','Tyrosine']]);
  const incoming=ToolTransfer.incoming;
  if(bias){
    control(query,'matched','Matched partners only','checkbox',true);
    control(query,'sort','Order by',[['adjusted','Within-band percentile'],['degree','Physical partners'],['publications','Indexed papers']]);
    add(filters,'p','Publication bands use distinct Atlas and OGT-PIN PMIDs per protein. Choose a protein to inspect its peers. Counts reflect database coverage and may miss relevant research.');
    method('Each accession counts once per species. Compare BioGRID physical partner counts within bands of 0, 1, 2–3, 4–7, 8–15 and so on. The percentile is 100 × (lower counts + half the ties) / group size. Groups below five matched proteins have no band estimate. Filtering does not change the reference group.');
    method('BioGRID papers are shown separately. Interaction discovery and publication frequency remain related. Matching on study coverage cannot remove all bias.');
  }else if(match){
    const g=group(filters,'Properties to compare');
    for(const [field,title] of Object.entries(reasons))control(g,field,title,'checkbox',field==='sequence');
    const options=bar(filters);
    control(options,'exclude','Exclude the reference protein','checkbox',true);
    control(options,'maxResults','Show up to',['25','100','500','1000'].map(x=>[x,x]));
    add(filters,'p','Use an accession and site such as P12270 S111. Only sites with data for every selected property are compared. Similarity does not predict a functional effect.');
    method('Flanking identity compares at least five shared positions within ±5, excluding the center. Conservation and pLDDT similarity are 100 minus the absolute difference on a 0–100 scale. Regions, PTM type plus signed offset, and method labels use intersection divided by union. Empty sets are excluded. Each property contributes equally to the displayed mean. Ties are sorted by accession and site.');
  }else{
    const g=group(filters,'Combine filters · all checked conditions must hold');
    for(const [field,label] of Object.entries({multiple:'Multiple publications',conserved:'Conserved residue',resolved:'Confirmed PDB residue',cluster:'PTM hotspot',shared:'Same-site PTM',rare:'Few papers with other evidence',interface:'Check protein interfaces',condition:'Condition-linked variant ±5'}))control(g,field,label,'checkbox');
    const d=detail(filters,'Thresholds and input list'),options=bar(d);
    for(const [field,label,n] of [['minPapers','Minimum papers',2],['minIdentity','Minimum identity (%)',80],['minAligned','Minimum orthologs',3],['minPTMs','Minimum PTM positions',3],['maxPapers','Few papers · maximum',1]]){
      const el=control(options,field,label,'number',n);el.min=field==='minIdentity'?0:1;el.max=field==='minIdentity'?100:30000;
    }
    const selection=control(d,'selection','Optional site list · one accession and site per line','textarea',incoming?.sites?.join('\n')||(id&&site?id+' '+site:''));
    if(selection.value)d.open=true;
    control(query,'sort','Order by',[['papers','Papers'],['identity','Conservation'],['structures','Confirmed structures'],['ptms','PTM positions'],['confidence','Site pLDDT']]);
    const advanced=bar(detail(filters,'Shortlist and sensitivity analysis'));
    control(advanced,'groupBy','Keep the first site per',[['all','Show all sites'],['protein','Protein'],['gene','Gene'],['oma','OMA ortholog group'],['window','Similar sequence window']]);
    control(advanced,'sensitivity','Check robustness','checkbox');
    add(advanced.parentElement,'p','The selected sort order determines representatives. Gene and protein groups stay within species. OMA groups and 11-residue windows may span species. Full windows join the first representative matching at least 9 of 11 positions. Missing keys and truncated windows remain separate.');
    method('Sensitivity is evaluated before grouping. Each supporting PMID is removed in turn. A site must retain a supporting PMID and pass the paper thresholds. Low-throughput checks use only LTP PMIDs. Conservation scenarios change the active identity threshold by 10 percentage points. Other annotations stay fixed. Papers can share data.');
    const rules=add(filters,'small');rules.id='rules';
    const update=()=>{
      rules.textContent='Papers ≥ '+$('minPapers').value+' · Conservation ≥ '+$('minIdentity').value+'% across ≥ '+$('minAligned').value+' orthologs · Hotspot ≥ '+$('minPTMs').value+' distinct positions within ±5 · Few papers ≤ '+$('maxPapers').value+' with conservation or structure support.';
      if(selection.value)d.open=true;
    };
    update();filters.addEventListener('input',update);window.addEventListener('settings-restored',update);
    const help=add(filters,'p','Enter up to 10 sites above. This check fetches public PDB coordinates and may take one minute.');
    help.hidden=true;
    const showHelp=()=>{help.hidden=!$('interface').checked;if(!help.hidden)d.open=true;};
    filters.addEventListener('input',showHelp);window.addEventListener('settings-restored',showHelp);
    method('The three PTM types are phosphorylation, acetylation and ubiquitination. Nearby annotations and condition-linked variants are associations only. Variant coverage is limited to selected human sites. Few papers requires at least one indexed PMID and either the configured conservation criterion or a confirmed PDB residue.');
    method('Interface checks request up to three confirmed PDB entries per site in identifier order. A hit requires a measured S/T/Y side-chain oxygen within 5 Å of another protein chain’s heavy atom in assembly 1. Unavailable coordinates and negative measurements are reported separately. The scan stops after one minute or at the first contact per site. Missing files leave coverage incomplete. This limited check cannot exclude other contacts.');
  }
  method(note);
  method('The Atlas snapshot supplies site evidence. UniProt supplies region and modification labels, Ensembl Compara supplies orthologs, AlphaFold supplies pLDDT and SIFTS maps experimental residues. Counts of confirmed entries are lower bounds if only some segment candidates were checked.');
  const actions=add(filters,'div');actions.className='bar';
  const run=button(actions,bias?'Compare coverage':match?'Find similar sites':'Find candidates','run');
  run.className='primary';run.disabled=true;
  const example=button(actions,'Example','example');example.disabled=true;
  const cancel=button(actions,'Stop','stop');cancel.hidden=true;
  const share=button(actions,'Copy analysis link','share');
  share.disabled=true;
  const defaults=settings();
  const publicFields=controls.filter(c=>!['selection','interface'].includes(c.id));
  share.onclick=async()=>{
    if($('selection')?.value.trim()||$('interface')?.checked){notice('Site lists and live checks stay private. Save this analysis in Workspace instead.');return;}
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('view','1');url.searchParams.set('revision',version.revision.slice(0,12));
    for(const c of publicFields){
      const v=c.type==='checkbox'?Number(c.checked):c.value;
      if(c.id==='term'&&v&&!data.proteins.some(p=>[p.id,p.gene].includes(v.toUpperCase()))){
        notice('Clear free text before sharing. Public gene symbols and accessions are supported.');return;
      }
      if(c.id==='seed'&&!data.sites.some(r=>key(r)===v.toUpperCase().trim())){notice('Choose a verified reference site.');return;}
      if(!c.checkValidity()){notice('Check the selected thresholds.');return;}
      if(String(v)!=='')url.searchParams.set(c.id,v);
    }
    try{await navigator.clipboard.writeText(url.href);notice('Public analysis link copied.');}
    catch{notice('Copy this link · '+url.href);}
  };
  let data,version,worker,settle,revision=0;
  function reset(){
    revision++;
    worker?.terminate();worker=null;settle?.({error:'Stopped'});settle=null;
    cancel.hidden=true;$('results').hidden=true;
    window.AnalysisWorkspace.clear();
    if(data)notice('Ready to run with the selected settings.');
  }
  filters.addEventListener('input',reset);
  cancel.onclick=()=>{reset();notice('Stopped.');};
  function sort(rows,field){
    return rows.sort((a,b)=>(b[field]??-1)-(a[field]??-1)||a.id.localeCompare(b.id)||(a.site||'').localeCompare(b.site||''));
  }
  function distribution(r){
    const box=$('distribution');box.replaceChildren();
    add(box,'h2',r.id+' · '+r.species+' · publication band '+r.band);
    if(!r.distribution){add(box,'p',r.conflict?'Conflicting PIN species for this accession. Partner count withheld.':'No matched partner record.');return;}
    const limits=[0,10,25,50,100,250,500,1000];
    for(const [i,start] of limits.entries()){
      const end=limits[i+1]??Infinity,count=r.distribution.filter(n=>n>=start&&n<end).length;
      if(!count)continue;
      const row=add(box,'div',start+(end===Infinity?'+':'–'+(end-1))+' partners ');
      const meter=add(row,'meter');meter.max=r.peerN;meter.value=count;meter.setAttribute('aria-label','Proteins in range');
      row.append(' '+count+(r.degree>=start&&r.degree<end?' · selected':''));
    }
    add(box,'p',r.peerN+' proteins · '+(r.peerN<5?'Too few for a band percentile.':'Median '+r.median+' partners · selected protein '+r.degree+' · percentile '+number(r.adjusted)));
  }
  async function measure(rows,token){
    const accepted=[],log=$('measurements'),deadline=Date.now()+60000;
    let timedOut=false;
    cancel.hidden=false;
    try{
      worker=new Worker('/static/js/atlas-contact-worker.js?v=7132161f4bbfd6f9');
      for(const r of rows){
        if(timedOut){add(log,'p',key(r)+' · not measured before the time limit');continue;}
        if(!r.pdb.length)add(log,'p',key(r)+' · no confirmed residue coordinates');
        for(const pdb of r.pdb.slice(0,3)){
          notice('Checking '+key(r)+' · '+pdb.toUpperCase());
          const result=await new Promise(resolve=>{
            const timeout=setTimeout(()=>{
              timedOut=true;
              resolve({error:'Time limit reached. Remaining structures unassessed.'});
            },Math.max(0,deadline-Date.now()));
            settle=value=>{clearTimeout(timeout);resolve(value);};
            worker.onmessage=e=>settle(e.data);worker.onerror=()=>settle({error:'Reader unavailable'});
            worker.postMessage({pdb,accession:r.id,pos:Number(r.site.slice(1)),residue:r.site[0]});
          });
          if(token!==revision)return [];
          const best=result.rows?.filter(x=>x.distance!=null).sort((a,b)=>a.distance-b.distance)[0];
          const text=pdb.toUpperCase()+' · '+(best?best.chain+' to '+best.partner+' · '+best.distance.toFixed(2)+' Å':
            result.error||(result.rows?.length?'No other protein chain measured':'No measurable side-chain oxygen'));
          add(log,'p',key(r)+' · '+text);
          if(timedOut)break;
          if(best&&best.distance<=5){accepted.push({...r,contact:text});break;}
        }
      }
    }finally{
      if(token===revision){worker?.terminate();worker=null;settle=null;cancel.hidden=true;}
    }
    return accepted;
  }
  function analyze(s){
    const search=s.term.toLowerCase().trim();
    const inScope=r=>(!s.species||r.species===s.species)&&(!s.residue||r.site[0]===s.residue)&&
      (!search||[r.id,r.gene,r.name,r.site,...(r.regions||[]),...(r.methodLabels||[])].join(' ').toLowerCase().includes(search));
    if(bias){
      const rows=sort(data.proteins.filter(r=>inScope(r)&&(!s.matched||r.degree!=null)),s.sort);
      return {rows,summary:rows.length+(rows.length===1?' protein · ':' proteins · ')+rows.filter(r=>r.adjusted!=null).length+' with a within-band percentile.'};
    }
    let rows=data.sites.filter(inScope);
    if(match){
      const seedKey=s.seed.toUpperCase().trim().replace(/\s+/g,' ');
      const seeds=data.sites.filter(r=>key(r)===seedKey&&(!s.species||r.species===s.species));
      if(seeds.length!==1)throw Error(seeds.length?'Choose a single species for this reference.':'No verified reference in the selected species. Check the accession and residue.');
      const seed=seeds[0],features=Object.keys(reasons).filter(k=>s[k]);
      if(!features.length)throw Error('Choose at least one property.');
      if(!similar(seed,seed,features))throw Error('Reference lacks comparable data for '+features.filter(k=>!similar(seed,seed,[k])).map(k=>reasons[k]).join(', ')+'.');
      rows=rows.filter(r=>key(r)!==seedKey&&(!s.exclude||r.id!==seed.id));
      const ranked=[];
      for(const r of rows){
        const result=similar(seed,r,features);
        if(result)ranked.push({...r,similarity:100*result.mean,parts:result.parts.map(x=>100*x)});
      }
      const displayed=sort(ranked,'similarity').slice(0,Number(s.maxResults));
      return {rows:displayed,features,seed,summary:seedKey+' · '+seed.window+' · '+displayed.length+' of '+ranked.length+' comparable sites shown · '+(rows.length-ranked.length)+' lacked selected data.'};
    }
    const requested=new Set(s.selection.toUpperCase().split(/\r?\n/).map(x=>x.trim().replace(/[,\s]+/g,' ')).filter(Boolean));
    if([...requested].some(k=>!/^([A-Z0-9]{6,10})(-\d+)? [A-Z]\d+$/.test(k)))throw Error('Use one accession and site per line, such as P12270 S111.');
    if(s.interface&&(!requested.size||requested.size>10))throw Error('Open Thresholds and input list and enter 1–10 sites for interface checks.');
    let missed=0;
    if(requested.size){
      rows=rows.filter(r=>requested.has(key(r)));
      missed=requested.size-new Set(rows.map(key)).size;
    }
    if(controls.some(c=>c.type==='number'&&(!c.value||!c.checkValidity())))throw Error('Check the integer thresholds and allowed ranges.');
    if(s.interface&&rows.length>10)throw Error('Choose a single species or narrow to ten entries.');
    const changes={};
    if(s.sensitivity&&!s.interface&&(s.conserved||s.rare)){
      for(const threshold of [Math.max(0,+s.minIdentity-10),Math.min(100,+s.minIdentity+10)])
        changes[threshold]=rows.filter(r=>CandidateTools.accepts(r,s,r.papers,threshold)).length;
    }
    rows=rows.filter(r=>CandidateTools.accepts(r,s));
    return {changes,rows:sort(rows,s.sort),summary:rows.length+(rows.length===1?' site entry meets the local filters.':' site entries meet the local filters.')+(missed?' '+missed+' inputs outside this selection.':'')};
  }
  function columns(result,s){
    const cols=[];
    const field=(name,title,read=r=>r[name],core=false)=>cols.push({name,title,read,core});
    for(const [k,v] of Object.entries({species:'Species',id:'UniProt accession',gene:'Gene'}))field(k,v,undefined,true);
    if(!bias)field('site','Residue and one-based position',undefined,true);
    field('name','Protein name');
    if(bias){
      for(const [k,v] of Object.entries({atlas:'Distinct Atlas PMIDs',pin:'Distinct OGT-PIN PMIDs',publications:'Distinct Atlas and OGT-PIN PMIDs',
        gridPapers:'BioGRID PMIDs on physical edges',degree:'Physical partners',band:'Publication band',peerN:'Matched proteins in band',
        median:'Median partners in band',adjusted:'Within-band percentile'}))field(k,v,undefined,true);
      field('percentile','Same-species partner percentile',r=>r.ranks.degree?.value);
      field('coverage','Coverage reason',r=>r.degree==null?(r.conflict?'Conflicting PIN species for this accession':r.inPin?'No matched BioGRID record':'Outside partner panel'):r.peerN<5?'Fewer than five peers including self':'Assessed',true);
    }else{
      if(match){
        field('similarity','Mean similarity (%)',undefined,true);
        result.features.forEach((k,i)=>field('similarity_'+k,reasons[k]+' similarity (%)',r=>r.parts[i],true));
      }
      if(slug==='candidates'){
        field('oma','OMA ortholog group');
        if(s.groupBy!=='all')field('folded','Other group members',r=>list(r.members),true);
        if(s.sensitivity){
          field('retention','Supporting PMID omissions passed (%)',undefined,true);
          field('lowPass','Retained with LTP evidence only',undefined,true);
          field('lowPmids','Low-throughput PMIDs',r=>list(r.low));
          field('stricter','Passes higher identity threshold');
          field('looser','Passes lower identity threshold');
        }
      }
      if(s.interface)field('contact','Measured protein contact in assembly 1',undefined,true);
      for(const [k,v] of Object.entries(metrics)){
        field(k,v,undefined,['papers','identity','confidence','structures','ptms'].includes(k));
        field(k+'_percentile',v+' · percentile',r=>r.ranks[k]?.value);
        field(k+'_n',v+' · reference size',r=>r.ranks[k]?.n);
      }
      for(const [k,v] of Object.entries({window:'Sequence window ±5; - marks positions beyond the protein terminus',records:'Atlas records',ltp:'Low-throughput report',
        exact:'Identical aligned orthologs',aligned:'Assessable orthologs',model:'AlphaFold model',segments:'PDB segment candidates',checked:'PDB candidates checked'}))field(k,v);
      for(const [k,v] of Object.entries({pmids:'Site PMIDs',methodLabels:'Methods',regions:'Region labels',pdb:'Confirmed PDB IDs',variants:'Condition-linked substitutions ±5'}))field(k,v,r=>list(r[k]));
      field('modifications','PTM offsets and types',r=>list(r.near?.map(([n,t])=>n+' '+t)));
      field('coverage','Missing data and evidence limits',r=>list(gaps(r)),true);
      field('source','Site evidence URL',r=>'https://oglcnac.org'+url(r));
    }
    return cols;
  }
  function exportsFor(result,s){
    const cols=columns(result,s),dict=cols.map(({name,title})=>({field:name,description:title}));
    const fields=$('fields');fields.replaceChildren();checks.length=0;
    for(const c of cols){
      const label=add(fields,'label',c.title),el=add(label,'input');
      el.type='checkbox';label.prepend(el);el.checked=c.core;checks.push(el);
    }
    $('select-fields').onclick=()=>checks.forEach(c=>c.checked=true);
    $('reset-fields').onclick=()=>checks.forEach((c,i)=>c.checked=cols[i].core);
    const rows=selected=>result.rows.map(r=>selected.map(c=>c.read(r)??null));
    const basic=cols.filter(c=>c.core);
    window.AnalysisWorkspace.result({headers:basic.map(c=>c.name),values:rows(basic),summary:result.summary});
    function save(type){
      const selected=cols.filter((_,i)=>checks[i].checked);
      if(!selected.length&&type!=='dictionary'){notice('Choose at least one export field.');return;}
      const headers=selected.map(c=>c.name);
      const info={tool:slug,exportedAt:new Date().toISOString(),schema:1,parameters:s,source:version,versions:data.meta,summary:result.summary,
        fields:headers,dictionary:dict,measurements:result.measurements,sensitivity:result.sensitivity,identitySweep:result.changes,methods:$('method').innerText||$('method').textContent,
        citations:['https://oglcnac.org/atlas/','https://oglcnac.org/ogt-pin/','https://www.uniprot.org/','https://thebiogrid.org/',
          'https://www.ebi.ac.uk/pdbe/docs/sifts/','https://alphafold.ebi.ac.uk/','https://www.ensembl.org/','https://www.ncbi.nlm.nih.gov/clinvar/'],
        missing:'Null or blank indicates unavailable values. Zero is an observed count. No functional labels are inferred.'};
      const a=document.createElement('a'),tab=type==='tsv',structured=['json','metadata'].includes(type);
      const content=structured?JSON.stringify(type==='json'?{...info,rows:rows(selected)}:info):
        Papa.unparse(type==='dictionary'?dict:[headers,...rows(selected)],{delimiter:tab?'\t':',',escapeFormulae:FORMULA});
      a.download=slug+(type==='metadata'?'-metadata':type==='dictionary'?'-dictionary':'')+'.'+(structured?'json':tab?'tsv':'csv');
      a.href=URL.createObjectURL(new Blob([content],{type:structured?'application/json':tab?'text/tab-separated-values':'text/csv'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);notice(result.summary);
    }
    for(const t of ['csv','tsv','json','dictionary','metadata'])$(t).onclick=()=>save(t);
  }
  function display(result,s){
    const rows=result.rows;
    notice(result.summary);$('results').hidden=false;
    if(result.sensitivity){
      const t=result.sensitivity,box=$('distribution');
      add(box,'h2','Sensitivity before grouping');
      add(box,'p',t.ltp+' of '+t.n+' retained using low-throughput papers only. '+(s.conserved||s.rare?
        'Of the original matches, '+t.looser+' remain at '+t.low+'% identity and '+t.stricter+' at '+t.high+'%.':'Enable conservation or few papers to vary the identity threshold.'));
      if(Object.keys(result.changes).length)add(box,'p','Reapplying all filters to the original search pool · '+
        Object.entries(result.changes).map(([pct,n])=>n+' matches at '+pct+'%').join(' · '));
      const d=detail(box,'Remove one publication at a time · '+t.studies.length+' PMIDs');
      table(add(d,'div'),['PMID','Atlas sites','Matches citing it','Lost','Retained'],t.studies.map(x=>[
        c=>link(c,x.id,'/atlas/study/?pmid='+x.id),x.size,x.affected,x.lost,t.n-x.lost]),20);
    }
    if(bias){
      table($('table'),['Protein','Species','Atlas papers','PIN papers','Unique papers','BioGRID papers','Partners','Band','Group size','Median','Percentile'],rows.map(r=>[
        c=>{const b=add(c,'button',r.id);b.onclick=()=>distribution(r);add(c,'div',r.gene);},
        r.species,r.atlas,r.pin,r.publications,r.gridPapers,r.degree,r.band,r.peerN,r.median,number(r.adjusted)]),50);
      if(rows.length)distribution(rows[0]);
    }else{
      const headers=match?['Sequence','Mean (%)',...result.features.map(k=>reasons[k]+' (%)')]:
        ['Papers','Conservation','pLDDT','PDB','PTM positions',...(s.sensitivity?['Omissions passed','LTP only']:[]),'Supporting evidence'];
      table($('table'),['Site','Species',...headers],rows.map(r=>[
        c=>{link(c,key(r),url(r));add(c,'div',r.gene);},r.species,
        ...(match?[r.window,number(r.similarity),...r.parts.map(number)]:
          [r.papers,r.identity==null?'—':number(r.identity)+'% ('+r.exact+'/'+r.aligned+')',r.confidence,r.structures,r.ptms,...(s.sensitivity?[r.retention==null?'—':number(r.retention)+'%',r.lowPass?'Pass':'No']:[]),c=>{
            const d=detail(c,r.members?.length?'Details · '+r.members.length+' folded':'Details');
            if(r.members?.length)add(d,'p','Other members · '+list(r.members));
            if(r.oma)add(d,'p','OMA group '+r.oma);
            add(d,'p',r.window+' · '+r.clear+' unambiguous records · '+r.unique+' unique peptide rows');
            if(r.near?.length)add(d,'p',list(r.near.map(([n,t])=>t+' ('+n+')')));
            if(r.variants?.length)add(d,'p',list(r.variants));
            if(r.contact)add(d,'p',r.contact);
            if(r.pdb.length)add(d,'p','PDB · '+list(r.pdb));
            if(gaps(r).length)add(d,'p',list(gaps(r)));
            link(d,'Find similar','/analysis/similar/?'+new URLSearchParams({id:r.id,site:r.site,species:r.species}));
          }])]),50);
    }
    if(rows.length)ToolTransfer.mount($('handoff'),()=>bias?{ids:rows.map(r=>r.id)}:{sites:rows.map(key)},
      bias?['network','pathways']:null);
    exportsFor(result,s);
  }
  run.onclick=async()=>{
    reset();const token=revision;
    for(const name of ['measurements','table','distribution','handoff'])$(name).replaceChildren();
    try{
      const s=settings(),result=analyze(s);
      if(match){
        const seed=result.seed;
        const summary=add($('distribution'),'p','Reference · ');
        link(summary,key(seed),url(seed));
        summary.append(' · '+seed.species+' · '+seed.gene);
        const values={sequence:seed.window,confidence:seed.confidence,conservation:number(seed.identity)+'%',
          regions:list(seed.regions),methods:list(seed.methodLabels),ptms:list(seed.near?.map(String))};
        add($('distribution'),'p',result.features.map(k=>reasons[k]+' · '+values[k]).join(' / '));
      }
      if(s.interface){
        result.rows=await measure(result.rows,token);
        if(token!==revision)return;
        result.summary+=' '+result.rows.length+' with measured protein contacts.';
        result.measurements=[...$('measurements').children].map(p=>p.textContent);
        if(result.measurements.some(m=>!m.endsWith(' Å')&&!m.endsWith('chain measured')))
          result.summary+=' Coverage incomplete. See the measurement log below.';
      }
      if(slug==='candidates')CandidateTools.assess(result,s,data.studySizes);
      display(result,s);
    }catch(e){if(token===revision)notice(e.message);}
  };
  try{
    const source=await json('analysis-version.json');
    const raw=await json('evidence-profiles.json?v='+source.revision);
    data=prepare(raw);version=source;
    for(const sp of [...new Set((bias?data.proteins:data.sites).map(r=>r.species))].sort())species.add(new Option(sp,sp));
    if([...species.options].some(o=>o.value===params.get('species')))species.value=params.get('species');
    if(bias&&id)$('matched').checked=false;
    method(source.release.name+' · data '+source.revision.slice(0,12)+' · BioGRID '+data.meta.biogrid+' · Ensembl '+data.meta.ensembl+' · SIFTS '+data.meta.sifts);
    example.onclick=()=>{
      for(const c of controls)c[c.type==='checkbox'?'checked':'value']=defaults[c.id];
      species.value='human';$('term').value='';
      if(match)$('seed').value='P12270 S111';
      else if(!bias){$('selection').value='';$('conserved').checked=true;$('resolved').checked=true;}
      species.dispatchEvent(new Event('input',{bubbles:true}));
    };
    notice((bias?data.proteins:data.sites).length.toLocaleString()+' entries available · '+source.release.name);
    run.disabled=example.disabled=share.disabled=false;
    if(params.has('view')&&!location.hash&&!incoming){
      for(const c of publicFields)if(params.has(c.id)){
        const v=params.get(c.id);
        if(c.type==='checkbox')c.checked=v==='1';
        else if(c.tagName!=='SELECT'||[...c.options].some(o=>o.value===v))c.value=v;
      }
      if($('sensitivity')?.checked||($('groupBy')&&$('groupBy').value!=='all'))$('groupBy').closest('details').open=true;
      species.dispatchEvent(new Event('input',{bubbles:true}));
      if(params.has('revision')&&params.get('revision')!==version.revision.slice(0,12))
        add(filters,'p','The data release has changed since this link was created. Results use current data.');
      run.click();
    }
    window.dispatchEvent(new Event('analysis-ready'));
  }catch(e){notice('Evidence index unavailable. Reload to retry.');console.error(e);}
})();
