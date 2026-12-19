importScripts('/static/vendor/molstar-cif/binary.js?v=3b0e0f1cf11ea100','/static/js/atlas-solvent.js?v=8c9af8486cb93058');
async function inspect({id,reference,positions,reported,mods}){
  const response=await fetch('https://models.rcsb.org/AF_AF'+id+'F1.bcif',{signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Model unavailable ('+response.status+')');
  const parsed=await BinaryCif.parseCifBinary(new Uint8Array(await response.arrayBuffer())).run();
  if(parsed.isError)throw Error('Invalid model');
  const c=parsed.result.blocks[0].categories;
  const get=(category,field,i=0)=>c[category]?.getField(field)?.str(i);
  if(get('entry','id')?.toUpperCase()!=='AF_AF'+id+'F1'||get('ma_target_ref_db_details','db_accession')!==id||
    get('entity_poly','pdbx_seq_one_letter_code_can')?.replace(/\s/g,'')!==reference)
    throw Error('Model sequence or accession mismatch');
  const points=new Map(),atoms=[],types=[],offsets=[0],indices=new Map();
  let chain,last;
  for(let i=0;i<c.atom_site.rowCount;i++){
    const read=k=>get('atom_site',k,i);
    if(read('pdbx_PDB_model_num')!=='1'||!(+read('occupancy')>0)||!['','.','1','A'].includes(read('label_alt_id')))continue;
    chain??=read('label_asym_id');
    if(chain!==read('label_asym_id'))throw Error('Multiple model chains');
    const pos=+read('label_seq_id');
    if(pos!==last){
      if(indices.has(pos))throw Error('Non-contiguous residue');
      if(last!=null)offsets.push(atoms.length);
      indices.set(pos,indices.size);last=pos;
    }
    const xyz=['Cartn_x','Cartn_y','Cartn_z'].map(k=>Number(read(k)));
    if(!xyz.every(Number.isFinite))throw Error('Invalid model coordinates');
    atoms.push(xyz);types.push(read('type_symbol'));
    if(read('label_atom_id')==='CA')points.set(pos,{xyz,plddt:+read('B_iso_or_equiv'),aa:read('label_comp_id')});
  }
  offsets.push(atoms.length);
  const model={atomicHierarchy:{atoms:{_rowCount:atoms.length,type_symbol:{value:i=>types[i]}},residueAtomSegments:{offsets}},
    atomicConformation:{x:atoms.map(a=>a[0]),y:atoms.map(a=>a[1]),z:atoms.map(a=>a[2])}};
  const out={};
  for(const pos of positions){
    const ref=points.get(pos);
    if(!ref||ref.aa!==({S:'SER',T:'THR',Y:'TYR'})[reference[pos-1]])continue;
    const area=OglcnacSolvent.measure(model,indices.get(pos),reference[pos-1]);
    const dist=p=>Math.hypot(...points.get(p).xyz.map((v,i)=>v-ref.xyz[i]));
    const eligible=p=>p!==pos&&points.get(p)?.plddt>=70;
    const distances=reported.filter(eligible).map(dist);
    const confident=ref.plddt>=70;
    let secondary=c.struct_conf?'Unassigned':'Unavailable';
    for(let i=0;i<(c.struct_conf?.rowCount||0);i++){
      if(+get('struct_conf','beg_label_seq_id',i)<=pos&&+get('struct_conf','end_label_seq_id',i)>=pos){
        const type=get('struct_conf','conf_type_id',i);
        secondary=type.startsWith('HELX')?'Helix':type==='STRN'?'Strand':type;
        break;
      }
    }
    out[pos]={chain,secondary,confidence:ref.plddt,rsa:area?100*area.relative:null,
      nearest:confident&&distances.length?Math.min(...distances):null,
      nearby:confident&&mods?mods.filter(p=>eligible(p)&&dist(p)<=10).length:null};
  }
  return out;
}
onmessage=async({data})=>{
  try{postMessage({models:await inspect(data)});}
  catch(e){postMessage({error:e.message});}
};
