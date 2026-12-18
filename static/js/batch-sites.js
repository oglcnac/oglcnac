(() => {
  'use strict';
  const $ = key => document.getElementById('bs-' + key);
  const D = window.OglcnacStaticData;
  const columns = [
    ['records','Records'], ['unique_peptide_support','Unique peptide support'],
    ['same_site_phosphorylation','Same-site phospho'], ['nearby_phosphorylation','Nearby phospho'],
    ['observed_segment_entries','PDB'], ['site_plddt','pLDDT'], ['conservation','Conservation']
  ];
  let rows = [], visible = [], frequencies = [], digest, cached, generation = 0;
  function add(parent,tag,text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  }
  async function dataset() {
    const root = '/static/data/site-context-v1/';
    const release = await fetch(root + 'research-release.json',{cache:'no-cache'});
    if (!release.ok) throw Error('Release unavailable');
    const sha = (await release.json()).files_sha256['research-sites.csv.gz'];
    const [response,snapshot] = await Promise.all([
      fetch(root + 'research-sites.csv.gz?v=' + sha), D.loadAtlasSequenceSnapshot()
    ]);
    if (!response.ok) throw Error('Evidence unavailable');
    const bytes = await response.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256',bytes);
    digest = Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('');
    if (digest !== sha) throw Error('Checksum mismatch');
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const csv = Papa.parse(await new Response(stream).text(),{header:true,skipEmptyLines:true});
    const fields = ['accession','species','position','residue','sequence_check','ortholog_exact','ortholog_species_aligned',
      ...columns.slice(0,-1).map(c=>c[0])];
    if (csv.errors.length || !fields.every(f=>csv.meta.fields.includes(f))) throw Error('Incompatible release');
    const index = new Map();
    for (const item of csv.data) {
      const key = item.accession + ':' + item.position;
      if (!index.has(key)) index.set(key,[]);
      index.get(key).push(item);
    }
    return {index,sequences:snapshot.sequences,date:snapshot.provenance?.retrieved_date};
  }
  function parse(text) {
    const result = [];
    for (const [n,raw] of text.split(/\r\n?|\n/).entries()) {
      if (!raw.trim()) continue;
      const parts = /[,\t]/.test(raw) ? Papa.parse(raw,{delimiter:raw.includes('\t')?'\t':','}).data[0] : raw.trim().split(/\s+/);
      const [id,site] = parts.map(v=>v.trim().toUpperCase());
      if (!result.length && /^(ACCESSION|UNIPROT)$/.test(id) && site==='SITE') continue;
      const valid = parts.length===2 && /^[A-Z0-9]{6,10}(-[1-9]\d*)?$/.test(id) && /^[A-Z][1-9]\d{0,7}$/.test(site);
      result.push(valid ? {line:n+1,id,site,position:Number(site.slice(1))} : {line:n+1,status:'Invalid format'});
    }
    return result;
  }
  function annotate(list,{index,sequences}) {
    const seen = new Set();
    for (const row of list) {
      if (row.status) continue;
      const {id,site,position} = row, key = id+':'+site;
      const seq = sequences[id], candidates = index.get(id+':'+position) || [];
      const exact = candidates.filter(r=>r.residue===site[0]);
      if (seen.has(key)) row.status = 'Duplicate';
      else if (!seq) row.status = 'No Atlas sequence';
      else if (position>seq.length) row.status = 'Out of range';
      else if (seq[position-1]!==site[0]) row.status = 'Expected '+seq[position-1]+position;
      else if (!exact.length) row.status = candidates.length?'Reported residue differs':'No Atlas report';
      else if (exact.length!==1 || exact[0].sequence_check!=='verified') row.status = 'Mapping unresolved';
      else {
        row.status = 'Verified';
        row.seq = seq;
        const item = exact[0];
        row.data = {...item,conservation:item.ortholog_species_aligned>0 && item.ortholog_exact!=='' ?
          item.ortholog_exact+'/'+item.ortholog_species_aligned : ''};
      }
      seen.add(key);
    }
  }
  function drawLogo() {
    const matched = visible.filter(r=>r.data), width = Number($('width').value);
    $('logo').replaceChildren();
    $('svg').disabled = $('frequency').disabled = !matched.length;
    $('logo').hidden = !matched.length;
    $('note').textContent = matched.length ? matched.length+' unique verified sites shown. Each site contributes once.' : 'No verified sites in this view.';
    if (!matched.length) return;
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns,'svg');
    const size = (width*2+1)*36+60;
    svg.setAttribute('viewBox','0 0 '+size+' 219');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label','Residue frequencies by offset for '+matched.length+' sites');
    svg.style.minWidth = (width===5?300:610)+'px';
    const metrics = document.createElement('canvas').getContext('2d');
    metrics.font = 'bold 50px sans-serif';
    function shape(tag,attrs,content) {
      const node = document.createElementNS(ns,tag);
      for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
      if (content!==undefined) node.textContent = content;
      svg.append(node);
      return node;
    }
    function label(x,y,text) {
      shape('text',{x,y,'font-family':'sans-serif','font-size':11,'text-anchor':'middle',fill:'#23455c'},text);
    }
    shape('rect',{x:31+36*width,y:8,width:36,height:183,fill:'#fff1cc'});
    label(16,21,'100%'); label(16,165,'0%'); label(16,185,'Pos'); label(16,206,'n');
    $('logo').append(svg);
    frequencies = [['offset','residue','count','total','fraction']];
    for (let i=-width;i<=width;i++) {
      const x = 49+(i+width)*36, counts = new Map();
      let total = 0, y = 165;
      for (const row of matched) {
        const letter = row.seq[row.position-1+i];
        if (!letter) continue;
        counts.set(letter,(counts.get(letter)||0)+1);
        total++;
      }
      label(x,185,i>0?'+'+i:i); label(x,206,total);
      for (const [aa,count] of [...counts].sort((a,b)=>a[1]-b[1] || a[0].localeCompare(b[0]))) {
        const height = 150*count/total;
        frequencies.push([i,aa,count,total,count/total]);
        const fill = 'STY'.includes(aa)?'#087964':'DE'.includes(aa)?'#ad4636':'KRH'.includes(aa)?'#60489d':'#20577e';
        const letter = shape('text',{x:0,y:0,'font-size':50,'font-weight':'bold','font-family':'sans-serif',fill},aa);
        const m = metrics.measureText(aa);
        const box = {x:-m.actualBoundingBoxLeft,y:-m.actualBoundingBoxAscent,
          width:m.actualBoundingBoxLeft+m.actualBoundingBoxRight,height:m.actualBoundingBoxAscent+m.actualBoundingBoxDescent};
        letter.setAttribute('transform','translate('+(x-14)+' '+(y-height)+') scale('+(28/box.width)+' '+(height/box.height)+') translate('+(-box.x)+' '+(-box.y)+')');
        const title = document.createElementNS(ns,'title');
        title.textContent = aa+' · '+count+'/'+total;
        letter.append(title);
        y-=height;
      }
    }
  }
  function render() {
    const filter = $('filter').value, order = $('sort').value;
    visible = rows.filter(r=>{
      if (filter==='all') return true;
      if (filter==='other') return !r.data;
      if (filter==='verified') return !!r.data;
      return r.data?.[filter]==='1';
    });
    if (order!=='line') visible.sort((a,b)=>Number(b.data?.[order]||-1)-Number(a.data?.[order]||-1));
    $('rows').replaceChildren();
    const maxima = columns.map(([key])=>Math.max(1,...rows.map(r=>Number(r.data?.[key]||0))));
    for (const row of visible) {
      const tr = add($('rows'),'tr','');
      const cell = add(tr,'td',row.line+' · ');
      if (row.id) {
        const label = row.id+' '+row.site;
        if (row.data) add(cell,'a',label).href='/atlas/site/?'+new URLSearchParams({id:row.id,site:row.position,aa:row.site[0],species:row.data.species});
        else cell.append(label);
      }
      add(tr,'td',row.status);
      add(tr,'td',row.data?.species || '—');
      columns.forEach(([key],j)=>{
        const value = row.data?.[key];
        const td = add(tr,'td',value || '—');
        if (!value) return;
        const ratio = key==='conservation'?row.data.ortholog_exact/row.data.ortholog_species_aligned:
          key==='site_plddt'?Number(value)/100:Number(value)/maxima[j];
        td.style.background = ['#f2f6f8','#d3e9ec','#93cacc','#287e88','#12546a'][Math.ceil(4*ratio)];
        if (ratio>.5) td.style.color = 'white';
      });
    }
    $('status').textContent = rows.filter(r=>r.data).length+' unique verified matches among '+rows.length+' entries · '+visible.length+' rows shown.';
    $('csv').disabled = !visible.length;
    drawLogo();
  }
  function save(name,content,type='text/csv;charset=utf-8') {
    const a = document.createElement('a');
    a.download = name;
    a.href = URL.createObjectURL(new Blob([content],{type}));
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  const tr = add($('head'),'tr','');
  for (const label of ['Line · Site','Sequence check','Species',...columns.map(c=>c[1])]) add(tr,'th',label).scope='col';
  $('filter').onchange = $('sort').onchange = render;
  $('width').onchange = drawLogo;
  $('csv').onclick = () => {
    const keys = [...columns.slice(0,-1).map(c=>c[0]),'ortholog_exact','ortholog_species_aligned'];
    const data = [['line','accession','site','check','species',...keys,'source_sha256'],...visible.map(r=>
      [r.line,r.id,r.site,r.status,r.data?.species,...keys.map(k=>r.data?.[k]),digest])];
    save('atlas-sites.csv',Papa.unparse(data,{escapeFormulae:true}));
  };
  $('frequency').onclick = ()=>save('site-frequencies.csv',Papa.unparse(frequencies));
  $('svg').onclick = ()=>save('site-motif.svg',new XMLSerializer().serializeToString($('logo').firstChild),'image/svg+xml');
  let statistics = [];
  function resetTest() {
    $('stats-csv').disabled = true;
    $('output').hidden = true;
    $('info').textContent = '';
    $('custom').hidden = $('universe').value!=='own';
  }
  function setupTests(data) {
    resetTest();
    const choices = new Set(rows.filter(r=>r.data).map(r=>r.data.species));
    $('species').replaceChildren();
    for (const name of choices) add($('species'),'option',name).value=name;
    $('run').disabled = !choices.size;
    if (!choices.size) $('info').textContent='No verified input sites.';
    $('run').onclick = ()=>{
      resetTest();
      const species = $('species').value;
      const selected = rows.filter(r=>r.data?.species===species).map(r=>r.data);
      const universe = new Map();
      const key = r=>r.accession+':'+r.position;
      let exclusions='';
      if ($('universe').value==='own') {
        const input = parse($('background').value);
        if (!input.length || input.length>30000) {
          $('info').textContent='Enter 1 to 30,000 background rows.'; return;
        }
        annotate(input,data);
        for (const r of input) if (r.data?.species===species) universe.set(key(r.data),r.data);
        exclusions = (input.length-universe.size)+' background rows excluded (duplicates, other species or unverified). ';
      } else {
        for (const group of data.index.values()) {
          for (const r of group) {
            if (r.species===species && r.sequence_check==='verified' &&
                data.sequences[r.accession]?.[Number(r.position)-1]===r.residue &&
                group.filter(x=>x.residue===r.residue).length===1) universe.set(key(r),r);
          }
        }
      }
      const missing = selected.filter(r=>!universe.has(key(r)));
      if (missing.length || universe.size<=selected.length) {
        $('info').textContent=exclusions+(missing.length?missing.length+' input sites missing from background.':'Include additional verified background sites.');
        return;
      }
      statistics = SiteEnrichment(selected,[...universe.values()]);
      $('info').textContent=selected.length+' input sites · '+universe.size+' background sites. '+exclusions;
      $('tests').replaceChildren();
      const fmt = n=>n===null?'—':n===0?'0':n.toPrecision(3);
      for (const t of statistics) {
        const tr = add($('tests'),'tr','');
        for (const value of [t.label,t.k+'/'+t.n,t.K+'/'+t.N,fmt(t.fold),fmt(t.p),fmt(t.q)]) add(tr,'td',value);
      }
      $('output').hidden=false;
      $('stats-csv').disabled=false;
    };
  }
  $('species').onchange=$('universe').onchange=$('background').oninput=resetTest;
  $('stats-csv').onclick=()=>save('enrichment.csv',Papa.unparse(statistics.map(t=>({
    species:$('species').value,background:$('universe').value,annotation:t.label,
    input_positive:t.k,input_assessed:t.n,background_positive:t.K,background_assessed:t.N,
    fold:t.fold,p:t.p,bh_adjusted_p:t.q,source_sha256:digest
  }))));
  function clearResults() {
    generation++;
    $('results').hidden = true;
    $('status').textContent = '';
    $('form').querySelector('[type=submit]').disabled = false;
    $('rows').replaceChildren();
    $('logo').replaceChildren();
    visible=[]; rows=[]; frequencies=[];
  }
  $('form').onreset = clearResults;
  $('list').oninput = ()=>{clearResults(); $('file').value='';};
  $('sample').onclick = ()=>{
    $('form').reset();
    $('list').value = 'P12270 S111\nO15294 S3\nO15294 S399\nO15294 S437\nQ62417 S1201';
  };
  $('file').onchange = async ()=>{
    clearResults();
    const file = $('file').files[0], rev = generation;
    if (!file) return;
    $('list').value='';
    if (file.size>100000) { $('status').textContent='Choose a file up to 100 KB.'; return; }
    try {
      const text = await file.text();
      if (rev===generation) $('list').value=text;
    } catch { if (rev===generation) $('status').textContent='Could not read this file.'; }
  };
  $('form').onsubmit = async event=>{
    event.preventDefault();
    clearResults();
    const rev = generation, list = parse($('list').value);
    if (!list.length || list.length>500) { $('status').textContent='Enter 1 to 500 sites.'; return; }
    const submit = $('form').querySelector('[type=submit]');
    submit.disabled = true;
    $('status').textContent='Checking Atlas release and sequences…';
    try {
      cached ||= dataset().catch(error=>{cached=null; throw error;});
      const data = await cached;
      if (rev!==generation) return;
      annotate(list,data);
      rows=list;
      setupTests(data);
      $('filter').value='all'; $('sort').value='line';
      $('version').textContent='Atlas table SHA-256 · '+digest.slice(0,16)+'… · Sequence snapshot '+(data.date || 'undated');
      $('results').hidden=false;
      render();
    } catch (error) {
      if (rev===generation) {
        $('results').hidden=true;
        $('status').textContent='Unable to verify the Atlas data. Reload in a current browser and try again.';
        console.error(error);
      }
    } finally { if (rev===generation) submit.disabled=false; }
  };
})();
