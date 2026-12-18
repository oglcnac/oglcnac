// Read only the first model. Never combine chains or structures.
async function parseCoordinates(bytes, id, pdb, reference) {
  const alpha=!pdb;
  const parsed=await (alpha?BinaryCif.parseCifBinary(new Uint8Array(bytes)):AtlasCif.parseCifText(new TextDecoder().decode(bytes))).run();
  if(parsed.isError)throw Error('Coordinate file could not be decoded.');
  const c=parsed.result.blocks[0].categories;
  const value=(category,name,row=0)=>c[category]?.getField(name)?.str(row);
  const entry=value('entry','id')?.toUpperCase();
  if(entry!==(pdb||'AF_AF'+id+'F1'))throw Error('Structure identifier mismatch.');
  if(alpha){
    const accession=value('ma_target_ref_db_details','db_accession');
    const sequence=value('entity_poly','pdbx_seq_one_letter_code_can')?.replace(/\s/g,'');
    if(accession!==id||sequence!==reference)throw Error('A complete matching AlphaFold F1 sequence is required.');
  }
  const residues='ARNDCQEGHILKMFPSTWYV';
  const codes='ALA ARG ASN ASP CYS GLN GLU GLY HIS ILE LEU LYS MET PHE PRO SER THR TRP TYR VAL'.split(' ');
  const chains=new Map();
  for(let i=0;i<c.atom_site.rowCount;i++){
    const get=field=>value('atom_site',field,i);
    if(get('label_atom_id')!=='CA'||get('pdbx_PDB_model_num')!=='1'||!(Number(get('occupancy'))>0)||
      !['','.','1','A'].includes(get('label_alt_id')))continue;
    const p=Number(get(alpha?'label_seq_id':'pdbx_sifts_xref_db_num'));
    if(!Number.isInteger(p)||!reference[p-1]||reference[p-1]!==residues[codes.indexOf(get('label_comp_id'))])continue;
    if(!alpha&&(get('pdbx_sifts_xref_db_name')!=='UNP'||get('pdbx_sifts_xref_db_acc')!==id||
      get('pdbx_sifts_xref_db_res')!==reference[p-1]))continue;
    const coords=['Cartn_x','Cartn_y','Cartn_z'].map(key=>Number(get(key)));
    const confidence=alpha?Number(get('B_iso_or_equiv')):null;
    if(!coords.every(Number.isFinite)||(alpha&&!(confidence>=0&&confidence<=100)))continue;
    const chain=get('label_asym_id');
    if(!chains.has(chain))chains.set(chain,new Map());
    const points=chains.get(chain);
    points.set(p,points.has(p)?null:[p,...coords,confidence]);
  }
  const models=[...chains].map(([chain,map])=>({chain,points:[...map.values()].filter(Boolean).sort((a,b)=>a[0]-b[0])}));
  if(!models.some(m=>m.points.length))throw Error('No unambiguous matching Cα coordinates in this entry.');
  return {entry,id,alpha,models};
}
if(typeof importScripts==='function'){
  importScripts('/static/vendor/molstar-cif/parser.js?v=8ac32dfd37db882b','/static/vendor/molstar-cif/binary.js?v=3b0e0f1cf11ea100');
  self.onmessage=async({data})=>{
    try{
      const {url,id,pdb,reference}=data;
      const response=await fetch(url,{signal:AbortSignal.timeout(45000)});
      if(!response.ok)throw Error('Coordinate service returned '+response.status+'.');
      const reader=response.body.getReader(),chunks=[];
      let size=0;
      for(;;){
        const {done,value}=await reader.read();if(done)break;
        size+=value.length;
        if(size>48*1024*1024){await reader.cancel();throw Error('Coordinate file exceeds 48 MiB.');}
        chunks.push(value);
      }
      self.postMessage(await parseCoordinates(await new Blob(chunks).arrayBuffer(),id,pdb,reference));
    }catch(e){self.postMessage({error:e.message});}
  };
}
