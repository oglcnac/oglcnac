// Generate standalone SVG and a print-size PDF using a 300 dpi rendering of the same SVG.
window.FigureBuilder=(()=>{
  const {add,shape}=(()=>({
    add:(parent,tag,text='')=>{const e=document.createElement(tag);e.textContent=text;parent.append(e);return e;},
    shape:(...args)=>ResearchTools.shape(...args)
  }))();
  function pdf(jpeg,w,h,mm){
    const encoder=new TextEncoder(),parts=[],offsets=[0];
    let size=0;
    function write(data){
      const bytes=typeof data==='string'?encoder.encode(data):data;
      parts.push(bytes);size+=bytes.length;
    }
    const width=mm*72/25.4,height=width*h/w;
    function obj(n,text){offsets[n]=size;write(n+' 0 obj\n'+text+'\n');}
    write('%PDF-1.4\n');
    obj(1,'<< /Type /Catalog /Pages 2 0 R >>\nendobj');
    obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj');
    obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Resources << /XObject << /Img 4 0 R >> >> /Contents 5 0 R >>\nendobj');
    obj(4,'<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream');
    write(jpeg);write('\nendstream\nendobj\n');
    const commands='q\n'+width+' 0 0 '+height+' 0 0 cm\n/Img Do\nQ\n';
    obj(5,'<< /Length '+commands.length+' >>\nstream\n'+commands+'endstream\nendobj');
    const start=size;
    write('xref\n0 6\n0000000000 65535 f \n');
    for(const offset of offsets.slice(1))write(String(offset).padStart(10,'0')+' 00000 n \n');
    write('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
    return new Blob(parts,{type:'application/pdf'});
  }
  function mount(parent,name,title,draw,expanded=false){
    parent.replaceChildren();
    const panel=add(parent,'details');panel.open=expanded;
    add(panel,'summary','Figure builder · '+title);
    const controls=add(panel,'div');controls.className='bar';
    function field(label,tag,defaultValue,values){
      const item=add(add(controls,'label',label),tag);
      if(values)for(const v of values)item.add(new Option(v,v));
      item.value=defaultValue;
      return item;
    }
    const heading=field('Title','input',title);heading.maxLength=72;
    const font=field('Font','select','sans-serif',['sans-serif','serif','monospace']);
    const mm=field('Width (mm)','select',170,[85,120,170,190]);
    const size=field('Text size','select',14,[12,14,16]);
    const color=field('Primary','input','');color.type='color';color.value='#126c83';
    const accent=field('Accent','input','');accent.type='color';accent.value='#bb5226';
    const preview=add(panel,'div');preview.className='plot figure-preview';
    const actions=add(panel,'div');actions.className='bar';
    const vector=add(actions,'button','Download SVG'),print=add(actions,'button','Download PDF');
    const status=add(actions,'small','SVG is vector. PDF uses a 300 dpi image.');
    function render(){
      preview.replaceChildren();
      const svg=shape(preview,'svg',{role:'img','aria-label':heading.value});
      const family=font.value,px=Number(size.value);
      const node=(tag,attrs,text)=>shape(svg,tag,attrs,text);
      const label=(x,y,text,anchor='start',max=0,bold=false)=>{
        const el=node('text',{x,y,'text-anchor':anchor,style:'font-family:'+family+';font-size:'+(bold?px+3:px)+'px;fill:#153748;font-weight:'+(bold?700:400)},text);
        if(max && el.getComputedTextLength()>max){
          const full=el.textContent;
          let end=full.length;
          while(end>1&&el.getComputedTextLength()>max)el.textContent=full.slice(0,--end)+'…';
          shape(el,'title',{},full);
        }
        return el;
      };
      label(24,30,heading.value,'start',740,true);
      const h=draw({node,label,primary:color.value,accent:accent.value,svg});
      for(const text of svg.querySelectorAll('text:not([style])')){
        text.setAttribute('style','font-family:'+family+';font-size:'+px+'px;fill:#153748');
      }
      svg.setAttribute('viewBox','0 0 800 '+h);
      svg.setAttribute('width',mm.value+'mm');
      svg.setAttribute('height',Number(mm.value)*h/800+'mm');
      svg.prepend(node('rect',{width:800,height:h,fill:'white'}));
      return {content:new XMLSerializer().serializeToString(svg),height:h};
    }
    function download(blob,ext){
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name+'.'+ext;a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    }
    const svgBlob=content=>new Blob([content],{type:'image/svg+xml;charset=utf-8'});
    vector.onclick=()=>download(svgBlob(render().content),'svg');
    print.onclick=async()=>{
      const {content,height}=render(),width=Number(mm.value),url=URL.createObjectURL(svgBlob(content));
      print.disabled=true;
      try{
        const img=new Image();img.src=url;await img.decode();
        const c=document.createElement('canvas');c.width=Math.round(width*300/25.4);c.height=Math.round(c.width*height/800);
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        const jpeg=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.98));
        download(pdf(new Uint8Array(await jpeg.arrayBuffer()),c.width,c.height,width),'pdf');
      }catch{status.textContent='PDF rendering unavailable. Download the vector SVG instead.';}
      finally{URL.revokeObjectURL(url);print.disabled=false;}
    };
    panel.ontoggle=()=>{if(panel.open)render();};
    controls.oninput=render;
    if(expanded)render();
  }
  function bars(parent,name,title,items){
    if(!items.length){parent.replaceChildren();return;}
    mount(parent,name,title,({label,node,primary})=>{
      const data=items.slice(0,15),max=Math.max(1,...data.map(r=>r[1]));
      data.forEach(([text,v],i)=>{
        const y=58+25*i;
        label(20,y+4,text,'start',352);
        const width=330*v/max;
        node('rect',{x:380,y:y-10,width,height:15,fill:primary});
        label(388+width,y+3,String(v));
      });
      return 72+data.length*25;
    });
  }
  return {mount,bars};
})();
