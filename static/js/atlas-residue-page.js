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
      box.textContent = 'No verified UniProt modification snapshot available for this sequence.';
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
    const mapped = !!seq?.[pos-1] && rows.every(r => residue(r) === seq[pos-1]);
    const report = {id,position:pos,atlas_revision:manifest?.revision,records:rows,pmids,mapped,uniprot:null,ortholog:null};
    const name = [...new Set(rows.map(residue))].join('/') || '?';
    el('title').textContent = (rows[0].gene_name || id) + ' · ' + name + pos;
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
    el('check').textContent = mapped ? 'Residue matches the Atlas sequence · up to 10 residues on each side.' :
      seq ? 'Reported position or residue conflicts with the Atlas sequence.' : 'Atlas sequence unavailable.';
    el('range').disabled = true;
    el('ptms').textContent = el('ortholog').textContent = mapped ? 'Checking annotations…' : 'Sequence mapping required.';
    if (mapped) {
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
      el('ortholog').textContent = 'No verified human–mouse comparison available for this site.';
      await showPair(pairs,seq,report).catch(()=>{});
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
