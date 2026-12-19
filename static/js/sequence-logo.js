// Input sites must be unique and sequence-verified by the caller.
window.drawSequenceLogo = function(parent, matched, width) {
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
    parent.append(svg);
    const frequencies = [['offset','residue','count','total','fraction']];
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
    return frequencies;
};
