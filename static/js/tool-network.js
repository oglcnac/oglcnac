(async()=>{
  const {$,add,link,json,shape,clickable,table,csv,svg,siteLink}=ResearchTools;
  const D=OglcnacStaticData;
  let page=0,active,revision=0,edges=[],lookup=new Map(),records;
  const graph=$('graph');
  const pub=(cell,id)=>/^\d+$/.test(id)?link(cell,id,'https://pubmed.ncbi.nlm.nih.gov/'+id+'/'):cell.append(id||'—');
  const unique=rows=>new Set(rows.flatMap(r=>String(r.pmid||'').match(/\d+/g)||[])).size;
  const transferred=ToolTransfer.incoming?new Set(ToolTransfer.incoming.ids):null;
  const restrict=document.createElement('input');restrict.type='checkbox';
  if(transferred){
    restrict.checked=true;
    const label=add($('hub').closest('.controls'),'label',' Transferred proteins ('+transferred.size+')');
    label.prepend(restrict);restrict.onchange=filter;
  }
  function filter(){
    page=0;active=null;
    const query=$('query').value.trim().toLowerCase(),groups=new Map();
    for(const r of records){
      if(restrict.checked&&!transferred.has(r.uuid_b))continue;
      if(r.uuid_a!==$('hub').value || !r.uuid_b || ($('atlas').checked&&!lookup.has(r.uuid_b)))continue;
      if($('evidence').value==='low'&&!/low throughput/i.test(r.analytic_throughput||''))continue;
      if(!groups.has(r.uuid_b))groups.set(r.uuid_b,[]);
      groups.get(r.uuid_b).push(r);
    }
    edges=[...groups].map(([id,rows])=>({id,rows,label:rows[0].gene_name_b||id,papers:unique(rows)}))
      .filter(t=>($('evidence').value!=='multi'||t.papers>=2) && t.rows.some(r=>[t.id,r.gene_name_b,r.protein_name_b].join(' ').toLowerCase().includes(query)))
      .sort((a,b)=>b.papers-a.papers||b.rows.length-a.rows.length||a.id.localeCompare(b.id));
    draw();
  }
  function draw(){
    const visible=edges.slice(page*10,page*10+10);
    $('panel').hidden=!visible.length;
    $('status').textContent=edges.length?edges.length+' interactors · showing '+(page*10+1)+'–'+(page*10+visible.length)+' by publication count':'No matching interactors.';
    if(!visible.length)return;
    if(!visible.includes(active))active=visible[0];
    $('prev').disabled=!page;$('next').disabled=(page+1)*10>=edges.length;
    graph.replaceChildren();
    const compact=matchMedia('(max-width: 620px)').matches;
    graph.setAttribute('viewBox',compact?'0 0 366 660':'0 0 740 390');
    const center=compact?[67,330]:[370,195];
    const pos=visible.map((item,i)=>{
      if(compact)return {item,x:171,y:330+(i-(visible.length-1)/2)*64};
      const count=Math.ceil((visible.length-i%2)/2);
      return {item,x:i%2?548:192,y:195+(Math.floor(i/2)-(count-1)/2)*75};
    });
    for(const {item,x,y} of pos)shape(graph,'line',{x1:center[0],y1:center[1],x2:x,y2:y,stroke:item===active?'#b56818':'#9dbbcb','stroke-width':1+Math.min(item.papers,7)});
    shape(graph,'circle',{cx:center[0],cy:center[1],r:51,fill:'#d7ebf6',stroke:'#206990','stroke-width':2});
    shape(graph,'text',{x:center[0],y:center[1]-3,'text-anchor':'middle'},visible[0].rows[0].gene_name_a||'OGT');
    shape(graph,'text',{x:center[0],y:center[1]+16,'text-anchor':'middle'},$('hub').value);
    for(const {item,x,y} of pos){
      const g=shape(graph,'g'),left=!compact&&x<370;
      shape(g,'rect',{x:left?4:x-16,y:y-28,width:compact?208:204,height:56,fill:'transparent'});
      shape(g,'circle',{cx:x,cy:y,r:14,fill:lookup.has(item.id)?'#1a8582':'#cedde6',stroke:item===active?'#b35a10':'#366485','stroke-width':item===active?4:1});
      const attrs={x:x+(left?-24:24),'text-anchor':left?'end':'start'};
      shape(g,'text',{...attrs,y:y-3},item.id===$('hub').value?'Self-interaction':item.label.slice(0,18));
      shape(g,'text',{...attrs,y:y+16},item.id+' · '+item.papers+' PMID'+(item.papers===1?'':'s'));
      clickable(g,item.label+' '+item.id,()=>{active=item;draw();});
    }
    FigureBuilder.mount($('figure'),'ogt-network','OGT interactions · '+$('hub').value,({node,primary,accent})=>{
      const group=node('g',{transform:'translate(30 48)'});
      for(const child of graph.children){
        const clone=child.cloneNode(true);
        for(const item of [clone,...clone.querySelectorAll('*')]){
          if(item.getAttribute('fill')==='#1a8582')item.setAttribute('fill',primary);
          if(['#b35a10','#b56818'].includes(item.getAttribute('stroke')))item.setAttribute('stroke',accent);
          item.removeAttribute('tabindex');item.removeAttribute('role');
        }
        group.append(clone);
      }
      if(compact)group.setAttribute('transform','translate(217 48)');
      return compact?730:462;
    });
    $('title').textContent=active.label+' · '+active.id+' · '+active.rows.length+' OGT-PIN records';
    const links=$('links');links.replaceChildren();
    link(links,'Interaction record','/ogt-pin/detail/?id='+encodeURIComponent(active.id));
    const sites=lookup.get(active.id)||[];
    link(links,'Study bias','/analysis/bias/?id='+encodeURIComponent(active.id));
    if(sites.length)link(links,sites.length+' Atlas site entries','/atlas/detail/?id='+encodeURIComponent(active.id));
    for(const site of sites.slice(0,4))siteLink(active.id,site)(links);
    table($('papers'),['Species','Method','Throughput','PMID','Source'],active.rows.map(r=>[r.ncbi_id_b,r.detection_method,r.analytic_throughput,c=>pub(c,r.pmid),r.source]));
    $('symbol').value='';loadPartners();
  }
  async function loadPartners(){
    const token=++revision;
    $('partners').replaceChildren();$('export').disabled=true;
    if(!$('physical').open||!active)return;
    $('count').textContent='Loading partner evidence…';
    try{
      const data=await D.loadPhysicalPartners(active.id);
      if(token!==revision)return;
      const render=()=>{
        const items=Object.entries(data.accessions[active.id]||{}).filter(([, [symbol,rows]])=>
          symbol.toLowerCase().includes($('symbol').value.trim().toLowerCase())&&
          (!$('repeated').checked||new Set(rows.map(r=>r[0]).filter(x=>/^PUBMED:\d+$/.test(x))).size>=2));
        $('count').textContent=items.length+' partners of '+active.id+' · BioGRID '+data.release;
        $('export').disabled=!items.length;
        $('export').onclick=()=>csv('physical-partners',[['accession','biogrid_id','symbol','publication','method','interaction_id'],...items.flatMap(([id,[name,rows]])=>rows.map(r=>[active.id,id,name,...r]))]);
        table($('partners'),['Partner','Publications','Methods'],items.map(([id,[symbol,rows]])=>[
          c=>link(c,symbol,'https://thebiogrid.org/'+encodeURIComponent(id)),
          c=>{for(const ref of new Set(rows.map(r=>r[0]))){pub(c,ref.replace(/^PUBMED:/,''));c.append(' ');}},
          [...new Set(rows.map(r=>r[1]))].join(', ')
        ]),25);
      };
      $('symbol').oninput=$('repeated').onchange=render;render();
    }catch{if(token===revision)$('count').textContent='Partner evidence unavailable.';}
  }
  try{
    const [pin,sites]=await Promise.all([D.loadOgtPinRecords(),json('atlas-sites-v1.json')]);
    records=pin;
    for(const [,id,pos,aa] of sites){
      if(!/^[A-Z]$/.test(aa))continue;
      if(!lookup.has(id))lookup.set(id,[]);
      lookup.get(id).push(aa+pos);
    }
    for(const id of new Set(records.map(r=>r.uuid_a).filter(Boolean)))add($('hub'),'option',id).value=id;
    $('hub').value='O15294';
    $('query').oninput=$('hub').onchange=$('atlas').onchange=$('evidence').onchange=filter;
    $('prev').onclick=()=>{page--;draw();};$('next').onclick=()=>{page++;draw();};
    $('svg').onclick=()=>svg('ogt-network',graph);
    $('csv').onclick=()=>csv('ogt-interactions',edges.flatMap(t=>t.rows.map(r=>({...r,atlas_sites:(lookup.get(t.id)||[]).join('|')}))));
    matchMedia('(max-width: 620px)').addEventListener('change',()=>{if(edges.length)draw();});
    $('physical').ontoggle=loadPartners;
    filter();
  }catch(e){$('status').textContent='Could not load the OGT-PIN network.';console.error(e);}
})();
