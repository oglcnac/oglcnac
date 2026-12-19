(async()=>{
  'use strict';
  const {$,add,link,table,siteLink,csv,json}=ResearchTools;
  const tool=location.pathname.split('/')[2],params=new URLSearchParams(location.search);
  const isPeptide=tool==='peptides';
  let rows,years,annotations,sequences,serial=0;
  const byKey=new Map();
  const key=(id,site)=>id+' '+site;
  const allSpecies=()=>!$('species')?.value;
  const matchesSpecies=r=>allSpecies()||r.species===$('species').value;
  const visible=()=>rows.filter(matchesSpecies);
  const locationKey=r=>r.species+'|'+r.key;
  const list=a=>[...a].join(' | ');
  const source=r=>siteLink(r.id,r.site);
  const setStatus=message=>{$('status').textContent=message;};
  function reset(){
    serial++;$('results').hidden=true;setStatus('');
    for(const name of ['table','figure','overlap','handoff'])$(name).replaceChildren();
    window.AnalysisWorkspace?.clear();
  }
  function parse(value,peptide=false){
    const items=[];
    for(const [index,line] of value.split(/\r?\n/).entries()){
      if(!line.trim())continue;
      const parts=line.includes(',')?Papa.parse(line,{delimiter:','}).data[0]:line.trim().split(/\s+/);
      const [a,b='']=parts.map(s=>s.trim().toUpperCase());
      if(!items.length&&(peptide?a==='PEPTIDE':a==='ACCESSION'&&b==='SITE'))continue;
      const valid=peptide?/^[ACDEFGHIKLMNPQRSTVWY]{4,100}$/.test(a)&&(!b||(/^[1-9]\d*$/.test(b)&&Number(b)<=a.length&&'STY'.includes(a[b-1]))):
        /^[A-Z0-9]{6,10}(-[1-9]\d*)?$/.test(a)&&/^[A-Z][1-9]\d{0,7}$/.test(b);
      if(!valid||parts.length>2)throw Error('Check line '+(index+1)+(peptide?' · use a plain peptide and an optional S, T or Y offset.':' · expected an accession and residue such as O15294 S3.'));
      items.push([a,b]);
    }
    if(items.length>(peptide?100:30000))throw Error('Too many rows for this analysis.');
    return items;
  }
  function select(text,allowAll,noun='inputs'){
    const keys=new Set(parse(text).map(([id,site])=>key(id,site)));
    if(!keys.size&&!allowAll)throw Error('Enter reported sites to analyze.');
    if(!keys.size&&text.trim())throw Error('No site rows found.');
    const found=visible().filter(r=>!keys.size||keys.has(r.key));
    for(const r of found)keys.delete(r.key);
    if(!found.length)throw Error('No sequence-matched sites in this selection. Check species, accession and coordinates.');
    if(keys.size){
      const d=add($('overlap'),'details');add(d,'summary',keys.size+' '+noun+' outside this selection');add(d,'p',list(keys));
    }
    return found;
  }
  function show(message,headers,values,display,keys){
    setStatus(message);$('results').hidden=false;
    $('export').disabled=!values.length;
    $('export').onclick=()=>csv(tool,[headers,...values]);
    const unique=[...new Set(keys)];
    if(unique.length)ToolTransfer.mount($('handoff'),()=>({sites:unique}));
    if(display.length)table($('table'),tool==='replication'?
      ['Site','Species','Papers','Records','LTP','Evidence','PMIDs']:headers,display,60);
    window.AnalysisWorkspace?.result({headers,values,summary:message});
  }
  function mapPeptides(){
    const input=parse($('input').value,true);
    if(!input.length)throw Error('Enter a peptide.');
    const restrict=$('acc').value.trim().toUpperCase();
    if(restrict&&!Object.hasOwn(sequences,restrict))throw Error('This accession has no Atlas sequence.');
    const fold=s=>$('il').checked?s.replace(/[IL]/g,'J'):s;
    const targets=Object.entries(sequences).filter(([id])=>!restrict||id===restrict).map(([id,s])=>[id,fold(s)]);
    const output=[],display=[],keys=[];
    let unmatched=0,multi=0;
    for(const [index,[peptide,offset]] of input.entries()){
      const needle=fold(peptide),hits=[];
      for(const [id,seq] of targets){
        for(let i=seq.indexOf(needle);i>=0;i=seq.indexOf(needle,i+1)){
          hits.push([id,i]);
          if(hits.length+output.length>50000)throw Error('Too many matches. Use longer peptides or specify an accession.');
        }
      }
      if(!hits.length){
        const row=[index+1,peptide,'No match','','','','',''];output.push(row);display.push(row);unmatched++;continue;
      }
      if(hits.length>1)multi++;
      for(const [id,i] of hits){
        const candidates=offset?[Number(offset)-1]:[...peptide].flatMap((aa,j)=>'STY'.includes(aa)?[j]:[]);
        for(const j of candidates.length?candidates:[null]){
          const site=j===null?'':peptide[j]+(i+j+1),reported=site&&byKey.has(key(id,site));
          const row=[index+1,peptide,hits.length,id,i+1,i+peptide.length,site||'No S/T/Y',reported?'Reported':'—'];
          if(output.length>=50000)throw Error('More than 50,000 candidate positions. Narrow the list or specify offsets.');
          output.push(row);
          const cells=[...row];cells[3]=c=>link(c,id,'/atlas/detail/?id='+encodeURIComponent(id));
          if(reported){cells[6]=siteLink(id,site);keys.push(key(id,site));}
          display.push(cells);
        }
      }
    }
    show(input.length+' peptide inputs · '+multi+' with multiple placements · '+unmatched+' unmatched · '+new Set(keys).size+' distinct reported sites available for transfer.',
      ['Line','Peptide','Placements','Accession','Start','End','Candidate','Atlas'],output,display,keys);
  }
  function replication(){
    const subset=select($('input').value,true).filter(r=>r.pmids.length>=Number($('minimum').value)&&
      (!$('ltp').checked||r.ltp)&&(!$('clear').checked||r.clear)).sort((a,b)=>b.pmids.length-a.pmids.length||b.count-a.count);
    const values=[],cells=[],papers=new Set();
    for(const r of subset){
      const dates=r.pmids.map(p=>years[p]).filter(v=>/^\d{4}$/.test(v)).sort();
      const row=[r.key,r.species,r.pmids.length,r.count,r.methods.length,r.samples.length,r.clear,r.unique,r.ltp?'Yes':'No',
        dates[0]||'—',dates.at(-1)||'—',list(r.methods),list(r.samples),list(r.pmids)];
      values.push(row);
      const shown=[...row];shown[0]=source(r);shown[13]=cell=>{for(const pmid of r.pmids)link(cell,pmid+' ','/atlas/study/?pmid='+pmid);};
      const details=cell=>{
        const d=add(cell,'details');
        add(d,'summary','Methods ('+r.methods.length+') · Samples ('+r.samples.length+')');
        add(d,'p','Publication years '+row[9]+' – '+row[10]);
        add(d,'p','Methods · '+(row[11]||'Unavailable'));
        add(d,'p','Samples · '+(row[12]||'Unavailable'));
        add(d,'p',r.clear+' unambiguous rows · '+r.unique+' unique peptide rows');
      };
      cells.push([shown[0],r.species,r.pmids.length,r.count,row[8],details,shown[13]]);
      for(const p of r.pmids)papers.add(p);
    }
    show(subset.length+' site entries · '+papers.size+' distinct PMIDs · '+subset.filter(r=>r.pmids.length>=2).length+' sites reported in multiple papers.',
      ['Site','Species','Papers','Records','Methods','Samples','Unambiguous rows','Unique peptide rows','LTP','First year','Last year','Method labels','Sample labels','PMIDs'],
      values,cells,subset.map(r=>r.key));
    FigureBuilder.bars($('figure'),'reports','Distinct papers per site · top 15',subset.map(r=>[r.key,r.pmids.length]));
  }
  function regions(){
    const raw=select($('input').value,false);
    const species=new Set(raw.map(r=>r.species));
    if(species.size!==1)throw Error('Select a single species before testing.');
    const eligible=r=>species.has(r.species)&&Object.hasOwn(annotations,r.id);
    const chosen=raw.filter(eligible),selected=new Set(chosen.map(locationKey));
    if(!chosen.length)throw Error('No verified region snapshots for these positions.');
    const universe=($('background').value.trim()?select($('background').value,false,'background entries'):rows).filter(eligible);
    const available=new Set(universe.map(locationKey));
    if([...selected].some(k=>!available.has(k)))throw Error('Background must include all eligible input sites.');
    const n=chosen.length,N=universe.length,counts=new Map(),matches=[];
    const named=$('terms').value==='names';
    const classes=['Domain','Repeat','Coiled coil','Region','Disordered'];
    if(!named)for(const name of classes)counts.set(name,{name,K:0,keys:[]});
    for(const r of universe){
      const terms=new Set(),labels=[];
      for(const [start,end,type,description] of annotations[r.id]){
        if(start>r.position||end<r.position)continue;
        labels.push((description||type)+' ('+start+'–'+end+')');
        if(named){
          if(description&&['Domain','Repeat'].includes(type))terms.add(type+' · '+description);
        }else{
          terms.add(type);
          if(type==='Region'&&description==='Disordered')terms.add('Disordered');
        }
      }
      const hit=selected.has(locationKey(r));
      if(hit)matches.push([source(r),list(labels)||'No annotated overlap']);
      for(const term of terms){
        if(!counts.has(term))counts.set(term,{name:term,K:0,keys:[]});
        const t=counts.get(term);t.K++;if(hit)t.keys.push(r.key);
      }
    }
    const all=[...counts.values()];
    const tests=all.filter(t=>t.K>0&&t.K<N&&n<N);
    for(const t of tests)t.p=SiteUpperTail(N,t.K,n,t.keys.length);
    tests.sort((a,b)=>a.p-b.p);
    let q=1;
    for(let i=tests.length-1;i>=0;i--)q=tests[i].q=Math.min(q,tests[i].p*tests.length/(i+1));
    const output=all.filter(t=>!named||t.keys.length).sort((a,b)=>(a.p??2)-(b.p??2)).map(t=>[
      t.name,t.keys.length,n,t.K,N,t.K?t.keys.length*N/(n*t.K):null,t.p??null,t.q??null,list(t.keys)
    ]);
    const view=output.map(row=>row.map((v,i)=>i===8?cell=>{const d=add(cell,'details');add(d,'summary','Sites');add(d,'p',v||'None');}:
      i>=6?SiteFormatProbability(v,4):i===5&&v!==null?v.toPrecision(4):v));
    show(n+' eligible sites · '+(raw.length-n)+' without verified annotation coverage · '+N.toLocaleString()+' background · '+tests.length+' terms tested. '+(named?'Only terms with hits shown.':''),
      ['Term','Hits','Input','Background hits','Background','Fold','P','BH adjusted P','Selected hits'],output,view,chosen.map(r=>r.key));
    add($('overlap'),'h2','Region overlap by site');
    const block=add($('overlap'),'div');table(block,['Site','All overlapping features'],matches);
  }
  function crosstalk(){
    const input=select($('input').value,true);
    const limit=Number($('distance').value),kind=$('kind').value;
    const values=[],display=[],keys=new Set(),histogram=new Map();
    let covered=0;
    for(const r of input){
      const mods=annotations[r.id];if(!mods)continue;
      covered++;
      for(const [p,aa,type,desc,pmids] of mods){
        const delta=p-r.position;
        if((kind&&type!==kind)||Math.abs(delta)>limit||(!delta&&$('nonzero').checked))continue;
        const data=[r.key,r.species,aa+p,delta,type,desc,list(pmids),delta?'/analysis/spatial/?'+new URLSearchParams({id:r.id,mode:'other',a:r.position,b:p}):'Same residue'];
        values.push(data);keys.add(r.key);
        histogram.set(delta,(histogram.get(delta)||0)+1);
        const cells=[...data];
        cells[0]=source(r);
        cells[2]=cell=>link(cell,aa+p,'https://www.uniprot.org/uniprotkb/'+r.id+'/entry');
        cells[6]=cell=>{for(const pmid of pmids)link(cell,pmid+' ','https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/');};
        cells[7]=!delta?'Same residue':cell=>link(cell,'Check 3D',data[7]);
        display.push(cells);
      }
    }
    show(covered+' of '+input.length+' sites assessed · '+keys.size+' distinct Atlas sites with matches · '+values.length+' annotation pairs, '+(histogram.get(0)||0)+' at the same residue.',
      ['Atlas site','Species','UniProt site','Offset','Modification','Annotation','PMIDs','Spatial analysis'],values,display,[...keys]);
    FigureBuilder.bars($('figure'),'offsets','Most frequent offsets · annotation pairs',[...histogram].sort((a,b)=>b[1]-a[1]).map(([p,n])=>['Offset '+p,n]));
  }
  const btn=$('run');btn.disabled=true;
  try{
    const result=await json('analysis-sites.json');
    years=result.years;
    rows=result.entries.map(([species,id,site,count,pmids,methods,samples,ltp,clear,unique])=>({
      species,id,site,count,pmids,methods,samples,ltp,clear,unique,key:key(id,site),position:Number(site.slice(1))
    }));
    for(const r of rows)byKey.set(r.key,r);
    if(!isPeptide)for(const s of [...new Set(rows.map(r=>r.species))].sort())$('species').add(new Option(s,s));
    if(isPeptide)sequences=(await OglcnacStaticData.loadAtlasSequenceSnapshot()).sequences;
    if(tool==='regions'||tool==='crosstalk')annotations=await json(tool==='regions'?'analysis-regions.json':'analysis-modifications.json');
    const input=$('input');
    const incoming=ToolTransfer.incoming;
    if(!isPeptide&&incoming)input.value=incoming.sites.join('\n');
    else if(!isPeptide&&params.get('id')&&params.get('site'))input.value=key(params.get('id'),params.get('site'));
    setStatus(isPeptide?Object.keys(sequences).length+' Atlas protein sequences available.':rows.length.toLocaleString()+' sequence-matched site entries available. Use one accession and site per line.');
    btn.disabled=$('example').disabled=$('file').disabled=false;window.dispatchEvent(new Event('analysis-ready'));
    btn.onclick=()=>{
      reset();
      try{({peptides:mapPeptides,replication,regions,crosstalk})[tool]();}
      catch(e){setStatus(e.message);$('results').hidden=true;}
    };
    for(const control of document.querySelectorAll('.rt > label textarea,.controls input,.controls select,#background')){
      if(control.id!=='file')control.addEventListener('input',reset);
    }
    $('example').onclick=()=>{
      reset();$('file').value='';
      if(isPeptide){$('acc').value='';input.value='NIAIQSQFTRTK 6\nGIASTSDPPTANIKPTPVVSTPSK 10';}
      else{$('species').value='human';input.value='O15294 S3\nO15294 S4\nO15294 S399\nP12270 S111\nP04637 S149';}
    };
    $('file').onchange=async()=>{
      reset();const rev=serial,f=$('file').files[0];if(!f)return;
      input.value='';
      if(f.size>1200000){setStatus('Choose a file below 1.2 MB.');return;}
      try{const text=await f.text();if(serial===rev)input.value=text;}catch{setStatus('Could not read the file.');}
    };
    if(input.value&&!incoming)btn.click();
  }catch(e){setStatus('Analysis data unavailable. Reload to retry.');console.error(e);}
})();
