(() => {
  'use strict';
  const D = window.OglcnacStaticData, E = window.OglcnacAtlasEvidence, F = window.OglcnacProteinFeatures;
  const el = key => document.getElementById('sr-' + key);
  const query = new URLSearchParams(location.search);
  const id = (query.get('id') || '').trim(), pos = E.coordinate(query.get('site'));
  const coordinate = r => E.coordinate(r.position_in_protein);
  const residue = r => (r.site_residue || '').trim().toUpperCase();
  const species = r => (r.species || 'unreported').trim().toLowerCase();
  const url = (id,site) => '/atlas/site/?' + new URLSearchParams({id,site});
  const add = (parent,tag,value) => {
    const node = document.createElement(tag);
    node.textContent = value ?? '';
    parent.append(node);
    return node;
  };
  function link(parent,label,href) {
    add(parent,'a',label).href = href;
  }
  function unavailable(message) {
    el('status').textContent = message + ' ';
    link(el('status'),'Example · TPR S111',url('P12270',111));
  }
  function context(parent,seq,i) {
    const code = add(parent,'code',seq.slice(Math.max(0,i-11),i-1));
    add(code,'mark',seq[i-1]);
    code.append(seq.slice(i,i+10));
    return code.textContent;
  }
  async function hash(seq) {
    const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seq));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
  }
  async function snapshot(name,revision) {
    if (!revision) return null;
    const res = await fetch('/static/data/site-context/' + name + '.json?v=' + encodeURIComponent(revision));
    if (!res.ok) return null;
    const data = await res.json();
    return data.atlas_revision === revision ? data : null;
  }
  function showPTMs(data,seq,report) {
    const range = el('range'), box = el('ptms'), entry = data?.proteins[id];
    if (!entry || entry.sha256 !== report.sequence_sha256) {
      range.disabled = true;
      // A missing snapshot is not evidence that the site has no nearby modifications.
      box.textContent = !data
        ? 'The UniProt modification snapshot for this Atlas release could not be loaded, so nearby modifications were not checked.'
        : 'No verified UniProt modification snapshot available for this sequence. Nearby modifications were not checked.';
      report.uniprot = {status:!data?'snapshot unavailable':'not covered'};
      return;
    }
    const note = el('ptm-note');
    link(note,'UniProt ' + data.release,'https://www.uniprot.org/uniprotkb/' + id + '/entry');
    note.append(' · Exact positions only. Proximity does not establish crosstalk. ');
    link(note,'CC BY 4.0','https://creativecommons.org/licenses/by/4.0/');
    function render() {
      box.replaceChildren();
      const distance = Number(range.value);
      const features = entry.features.filter(([p]) => Math.abs(p-pos) <= distance);
      report.uniprot = {release:data.release,distance,features:[]};
      if (!features.length) box.textContent = 'No annotations in this window in the selected UniProt snapshot.';
      for (const [p,type,description,pmids] of features) {
        const line = add(box,'p');
        add(line,'strong',seq[p-1] + p + (p === pos ? ' · same site' : ' (' + (p>pos?'+':'') + (p-pos) + ')'));
        line.append(' · ' + (description || type));
        for (const pmid of pmids) link(line,' PMID ' + pmid,'https://pubmed.ncbi.nlm.nih.gov/' + pmid + '/');
        report.uniprot.features.push({position:p,residue:seq[p-1],type,description,pmids});
      }
    }
    range.onchange = render;
    render();
  }
  async function showPair(data,seq,report) {
    const box = el('ortholog'), entry = data?.proteins[id];
    if (!entry || entry.sha256 !== report.sequence_sha256) return;
    const partner = entry.partner, i = entry.positions[pos], other = data.proteins[partner];
    if (!i) {
      box.textContent = 'The alignment has a gap or an uncertain correspondence at this position.';
      report.ortholog = {partner,status:'unresolved'};
      return;
    }
    const [snapshot,rows] = await Promise.all([
      D.loadAtlasSequenceSnapshotForAccessions([partner]),D.loadAtlasRecordsForAccessions([partner])
    ]);
    const s = snapshot.sequences[partner];
    if (!s?.[i-1] || other?.partner !== id || await hash(s) !== other.sha256) return;
    const aa = s[i-1], match = aa === seq[pos-1];
    const label = match ? 'Identical residue' : [aa,seq[pos-1]].sort().join('') === 'ST' ? 'Serine–threonine substitution' : 'Different residue';
    const hits = rows.filter(r => coordinate(r) === i && residue(r) === aa);
    box.textContent = label + ' · ' + species(rows[0]) + ' ';
    link(box,partner,'/atlas/detail/?id=' + partner);
    box.append(' · ' + aa + i);
    const window = context(add(box,'div'),s,i);
    if (hits.length) link(box,'View Atlas evidence for ' + aa + i,url(partner,i)+'&aa='+aa);
    else add(box,'p','No matching Atlas report at this aligned residue.');
    report.ortholog = {partner,position:i,residue:aa,window,comparison:label,matching_records:hits.length,
      group:entry.group,mgi_sha256:data.mgi_sha256,sequence_sha256:other.sha256};
  }
  function evidence(rows,pmids,meta) {
    for (const row of rows) {
      const tr = add(el('evidence'),'tr');
      for (const value of [(residue(row)||'?')+pos,row.peptide_seq,row.method,row.sample_type,row.ambiguous])
        add(tr,'td',value || '—');
      const cell = add(tr,'td');
      for (const pmid of E.pmids([row])) link(cell,pmid+' ','/atlas/study/?pmid='+pmid);
      if (!cell.children.length) cell.textContent = '—';
    }
    for (const pmid of pmids) {
      const paper = meta?.publications[pmid], li = add(el('sources'),'li');
      link(li,paper?.title || 'PMID '+pmid,'/atlas/study/?pmid='+pmid);
      li.append(' ' + (paper?.date || '') + ' · ');
      link(li,'PubMed','https://pubmed.ncbi.nlm.nih.gov/'+pmid+'/');
    }
    if (!pmids.length) add(el('sources'),'li','No PMID reported.');
  }
  async function alignments(seq,report,shard) {
    const response = await fetch('/static/data/residue-windows/'+shard+'.json?v='+report.atlas_revision);
    if (!response.ok) return;
    const data = await response.json(), item = data.proteins[id], sites = item?.sites[pos];
    if (!sites?.length || !report.sequence_sha256 || item.sha256!==report.sequence_sha256) return;
    const reference = ('.....'+seq+'.....').slice(pos-1,pos+10);
    const source = [species(report.records[0]),id,pos,reference];
    for (const [name,gene,position,window] of [source,...sites]) {
      const tr = add(el('alignments'),'tr');
      add(tr,'td',name.replaceAll('_',' '));

      const code = add(add(tr,'td'),'code');
      add(tr,'td',position || 'Gap');
      add(tr,'td',gene);
      for (let j=0;j<11;j++) {
        const cell = add(code,j===5?'mark':'span',window[j]);
        if (window[j]!==reference[j]) cell.className='sr-difference';
      }
    }
    el('align-note').textContent='Ensembl Compara '+data.release+' · One-to-one alignments projected onto the Atlas sequence. Positions use the aligned Ensembl proteins and can differ from UniProt numbering. Insertions are omitted. A dash marks a gap and a dot marks a sequence end.';
    report.compara = {release:data.release,columns:['species','identifier','position','window'],reference:source,orthologs:sites};
    el('msa').hidden=false;
  }
  function variants(seq,report) {
    if (!report.records.every(r=>species(r)==='human')) return;
    el('variants').hidden=false;
    const status = el('variant-status'),button = el('lookup');
    const endpoint = 'https://www.ebi.ac.uk/proteins/api/variation/'+encodeURIComponent(id)+'?format=json&location='+Math.max(1,pos-5)+'-'+Math.min(seq.length,pos+5);
    function render() {
      const list = report.variants.substitutions.filter(r=>!el('same').checked || r.position===pos);
      el('changes').replaceChildren();
      for (const r of list) {
        const tr = add(el('changes'),'tr');
        add(tr,'td',r.change+(r.position===pos?' · same site':''));
        add(tr,'td',r.conditions.join(' · ') || 'Not specified');
        const td = add(tr,'td');
        for (const ref of r.references) {
          const url = ref.startsWith('RCV')?'https://www.ncbi.nlm.nih.gov/clinvar/'+ref+'/':
            'https://web.expasy.org/variant_pages/'+ref+'.html';
          link(td,ref,url); td.append(' ');
        }
      }
      el('variant-table').hidden=!list.length;
      status.textContent=list.length?list.length+' matching substitutions.':'No matching substitutions in this response.';
    }
    let local=true;
    async function snapshotVariants() {
      status.textContent='Checking the Atlas snapshot…';
      try {
        const res=await fetch('/static/data/atlas-variants.json?v=a65aca46ff885561'+report.atlas_revision);
        if (!res.ok) throw Error('Snapshot unavailable');
        const item=(await res.json())[id];
        if (!item || !report.sequence_sha256 || item.sha256!==report.sequence_sha256 || !item.sites.includes(pos)) {
          status.textContent='This position is outside the verified local snapshot. Try a live lookup.';
          return;
        }
        report.variants={source:'Atlas snapshot of EMBL-EBI',endpoint:item.endpoint,retrieved:item.retrieved,
          response_sha256:item.response_sha256,substitutions:item.substitutions.filter(r=>Math.abs(r.position-pos)<=5)
            .sort((a,b)=>Math.abs(a.position-pos)-Math.abs(b.position-pos))};
        el('same').onchange=render;
        el('variant-origin').textContent='Atlas snapshot · '+item.retrieved+' · Human proteins with low-throughput or mutagenesis evidence.';
        render();
      } catch {
        status.textContent='The local snapshot could not be loaded.';
      } finally {
        local=false;
        button.disabled=false;
        button.textContent='Look up live at EMBL-EBI';
      }
    }
    button.onclick=async()=>{
      button.disabled=true;
      if (local) return snapshotVariants();
      el('same').disabled=true;
      status.textContent='Checking the EMBL-EBI reference sequence…';
      const controller = new AbortController(), timer=setTimeout(()=>controller.abort(),30000);
      try {
        const res=await fetch(endpoint,{headers:{Accept:'application/json'},referrerPolicy:'no-referrer',signal:controller.signal});
        if (!res.ok) throw Error('Lookup failed');
        const data=await res.json();
        if (data.accession!==id || data.sequence!==seq || Number(data.taxid)!==9606) {
          status.textContent='Live sequence mismatch. No live variants added.';
          return;
        }
        const substitutions=[];
        for (const f of data.features) {
          const p=Number(f.begin),alt=f.alternativeSequence;
          if (f.type!=='VARIANT' || !Number.isInteger(p) || p<1 || p>seq.length || Number(f.end)!==p ||
              Math.abs(p-pos)>5 || f.wildType!==seq[p-1] || !/^[ACDEFGHIKLMNPQRSTVWY]$/.test(alt) || alt===f.wildType) continue;
          const refs=(f.xrefs||[]).filter(x=>(x.name==='ClinVar' && /^RCV\d+$/.test(x.id)) ||
            (x.name==='UniProt' && /^VAR_\d+$/.test(x.id))).map(x=>x.id);
          if (!refs.length) continue;
          substitutions.push({position:p,change:f.wildType+p+alt,references:[...new Set(refs)],
            conditions:[...new Set((f.association||[]).map(a=>a.name).filter(Boolean))]});
        }
        substitutions.sort((a,b)=>Math.abs(a.position-pos)-Math.abs(b.position-pos));
        report.variants={endpoint,retrieved:new Date().toISOString(),substitutions};
        el('same').onchange=render;
        el('variant-origin').textContent='Live EMBL-EBI response · '+report.variants.retrieved;
        render();
        button.hidden=true;
      } catch {
        status.textContent='Variant lookup unavailable. Retry or check ';
        link(status,'UniProt','https://www.uniprot.org/uniprotkb/'+id+'/entry');
      } finally { clearTimeout(timer); button.disabled=false; el('same').disabled=false; }
    };
  }
  async function main() {
    if (!id || !pos) return unavailable('Choose an accession and a reported protein position.');
    const all = (await D.loadAtlasRecordsForAccessions([id])).filter(r => r.accession === id &&
      (!query.has('species') || species(r) === query.get('species').toLowerCase()));
    const rows = all.filter(r => coordinate(r) === pos && (!query.has('aa') || residue(r) === query.get('aa').toUpperCase()));
    if (!rows.length) return unavailable('No matching Atlas record for this site.');
    const [snapshotSeq,manifest,meta] = await Promise.all([
      D.loadAtlasSequenceSnapshotForAccessions([id]).catch(()=>null),
      D.loadAtlasDeliveryManifest().catch(()=>null),E.load(id).catch(()=>null)
    ]);
    const seq = snapshotSeq?.sequences[id], pmids = E.pmids(rows);
    const check = E.residueCheck(rows, seq, pos), mapped = check.mapped;
    const report = {id,position:pos,atlas_revision:manifest?.revision,records:rows,pmids,mapped,residue_check:check.state,uniprot:null,ortholog:null};
    const name = check.reported.join('/');
    el('title').textContent = (rows[0].gene_name || id) + ' · ' + (name ? name + pos : 'position ' + pos);
    document.title = el('title').textContent + ' | O-GlcNAcAtlas';
    el('description').textContent = [id,rows[0].protein_name,...new Set(rows.map(species))].filter(Boolean).join(' · ');
    const detail = '/atlas/detail/?' + new URLSearchParams({id,site:pos});
    el('protein').href = detail + '#atlas-landscape';
    el('structure').href = detail + '#atlas-structure';
    el('structure').hidden = !mapped;
    for (const [key,value] of [['Records',rows.length],['Publications',pmids.length],['Methods',new Set(rows.map(r=>r.method).filter(Boolean)).size]]) {
      const group = add(el('counts'),'div');
      add(group,'dt',key); add(group,'dd',value);
    }
    const sites = [...new Set(all.map(coordinate).filter(Boolean))].sort((a,b)=>a-b);
    const index = sites.indexOf(pos);
    for (const [label,p] of [['← Previous',sites[index-1]],['Next →',sites[index+1]]])
      if (p) link(el('neighbors'),label+' · '+p,url(id,p)+(query.has('species')?'&species='+encodeURIComponent(query.get('species')):''));
    evidence(rows,pmids,meta);
    el('status').hidden = true;
    el('record').hidden = false;
    el('export').disabled = true;
    el('copy').onclick = async () => {
      try { await navigator.clipboard.writeText(location.href); el('action-status').textContent='Link copied.'; }
      catch { el('action-status').textContent=location.href; }
    };
    const unreported = check.unreported ? ` ${check.unreported} of ${rows.length} records do not report the residue.` : '';
    el('check').textContent = {
      match: 'Residue matches the Atlas sequence · up to 10 residues on each side.' + unreported,
      conflict: 'Reported residue conflicts with the Atlas sequence at this position.',
      unreported: `The source records do not report a residue, so position ${pos} (${check.expected} in the Atlas sequence) is not verified.`,
      'no-sequence': 'Atlas sequence unavailable.',
    }[check.state];
    el('range').disabled = true;
    el('ptms').textContent = el('ortholog').textContent = mapped ? 'Checking annotations…' : 'Sequence mapping required.';
    EvidenceProfile.mount(id,seq?.[pos-1]+pos,[...new Set(rows.map(species))],mapped);
    if (mapped) {
      for(const [path,label] of [['structures','Structure and contacts'],['similar','Find similar sites'],['candidates','Filter and export'],['replication','Compare reports'],['regions','Inspect regions'],['crosstalk','Explore PTM proximity']]){
        link(el('analysis-links'),label,'/analysis/'+path+'/?'+new URLSearchParams({id,site:seq[pos-1]+pos}));
        el('analysis-links').append('  ');
      }
      report.window = context(el('window'),seq,pos);
      report.sequence_sha256 = await hash(seq).catch(()=>null);
      const shard = Array.from(id).reduce((n,c)=>n+c.charCodeAt(0),0)%32;
      const [ptms,pairs,verified] = await Promise.all([
        snapshot('ptms-'+shard,manifest?.revision).catch(()=>null),
        snapshot('orthologs',manifest?.revision).catch(()=>null),
        F.verify(meta?.protein,seq,id).catch(()=>null)
      ]);
      if (verified === 'verified') {
        report.regions = F.features(meta.protein,seq.length).filter(f=>f.start<=pos && f.end>=pos);
        el('domains').textContent = report.regions.map(f=>(f.description || f.type)+' ('+f.start+'–'+f.end+')').join(' · ');
      }
      el('range').disabled = false;
      showPTMs(ptms,seq,report);
      el('ortholog').textContent = pairs
        ? 'No verified human–mouse comparison available for this site.'
        : 'The human–mouse comparison for this Atlas release could not be loaded, so conservation was not checked.';
      await showPair(pairs,seq,report).catch(()=>{});
      variants(seq,report);
      await alignments(seq,report,shard).catch(()=>{});
    }
    el('export').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
      a.download = id+'-'+pos+'.json'; a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    el('export').disabled = false;
  }
  main().catch(error=>{ console.error(error); el('status').hidden=false; unavailable('Site evidence could not be loaded.'); });
})();
