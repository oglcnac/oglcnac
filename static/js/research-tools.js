window.ResearchTools=(()=>{
  // Spreadsheet formula prefixes, matching table-utils.js: signed numbers stay numeric.
  const FORMULA=/^(?![+-]+$)(?!\s*[+-](?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$)\s*[=+@-]/i;
  const $=id=>document.getElementById(id);
  const add=(parent,tag,text='')=>{
    const el=document.createElement(tag);
    el.textContent=text;
    parent.append(el);
    return el;
  };
  function link(parent,text,href) {add(parent,'a',text).href=href;}
  function shape(parent,tag,attrs={},text='') {
    const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs)) item.setAttribute(key,value);
    item.textContent=text;
    parent.append(item);
    return item;
  }
  function clickable(item,label,fn) {
    item.setAttribute('role','button'); item.setAttribute('tabindex','0'); item.setAttribute('aria-label',label);
    item.onclick=fn;
    item.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fn();}};
  }
  function save(name,content,type='text/csv;charset=utf-8') {
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([content],{type}));
    a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  function csv(name,data){save(name+'.csv',Papa.unparse(data,{escapeFormulae:FORMULA}));}
  function svg(name,element){
    const copy=element.cloneNode(true);
    if(element.id==='graph')copy.prepend(shape(copy,'style',{},'text {font:14px sans-serif;fill:#183e54}'));
    save(name+'.svg',new XMLSerializer().serializeToString(copy),'image/svg+xml');
  }
  async function json(path) {
    const res=await fetch('/static/data/'+path);
    if(!res.ok)throw Error('Data unavailable. Please retry.');
    return res.json();
  }
  function table(parent,headers,rows,limit=250) {
    parent.replaceChildren();
    const box=add(parent,'div');box.className='scroll';box.tabIndex=0;
    const t=add(box,'table'),head=t.createTHead().insertRow(),body=t.createTBody();
    for(const label of headers)add(head,'th',label).scope='col';
    let i=0;
    const more=add(parent,'button');
    function render(){
      const end=Math.min(rows.length,i+limit);
      for(;i<end;i++){
        const tr=body.insertRow();
        for(const value of rows[i]){
          const cell=tr.insertCell();
          if(typeof value==='function')value(cell);
          else cell.textContent=value??'—';
        }
      }
      more.hidden=i>=rows.length;
      more.textContent='Show more · '+(rows.length-i)+' remaining';
    }
    more.onclick=render;render();
  }
  function siteLink(id,site) {
    return cell=>link(cell,id+' '+site,'/atlas/site/?'+new URLSearchParams({id,site:site.slice(1),aa:site[0]}));
  }
  return {$,add,link,shape,clickable,csv,svg,json,table,siteLink};
})();
