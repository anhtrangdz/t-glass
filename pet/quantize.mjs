// Weighted median cut in RGBA. Keep a separate transparent index and
// preserve the solid outline independently of the softer glow.
export function quantize(pixels,limit=255){
  const counts=new Map();
  for(let j=0;j<pixels.length;j+=4){
    const k=pixels.readUInt32BE(j);
    if(k)counts.set(k,(counts.get(k)||0)+1);
  }
  function box(colors){
    const lo=[255,255,255,255],hi=[0,0,0,0];
    let weight=0;
    for(const c of colors){
      weight+=c.w;
      for(let n=0;n<4;n++){
        lo[n]=Math.min(lo[n],c.rgba[n]);
        hi[n]=Math.max(hi[n],c.rgba[n]);
      }
    }
    const span=hi.map((v,i)=>(v-lo[i])*(i===3?1.7:1));
    const max=Math.max(...span);
    return {colors,weight,axis:span.indexOf(max),score:max*Math.sqrt(weight)};
  }
  const colors=Array.from(counts,([k,count])=>({
    k,rgba:[k>>>24,k>>>16&255,k>>>8&255,k&255],w:Math.sqrt(count)*(k&255)/255
  }));
  const boxes=[box(colors.filter(c=>c.rgba[3]===255)),box(colors.filter(c=>c.rgba[3]<255))];
  while(boxes.length<limit){
    boxes.sort((a,b)=>a.score-b.score);
    const {colors,axis,weight}=boxes.pop();
    colors.sort((a,b)=>a.rgba[axis]-b.rgba[axis]);
    let sum=0,m=0;
    while(sum<weight/2 && m<colors.length-1)sum+=colors[m++].w;
    boxes.push(box(colors.slice(0,m)),box(colors.slice(m)));
  }
  for(const {colors,weight} of boxes){
    const avg=Buffer.from([0,1,2,3].map(i=>Math.round(colors.reduce((s,c)=>s+c.w*c.rgba[i],0)/weight)));
    for(const c of colors)counts.set(c.k,avg.readUInt32BE(0));
  }
  for(let j=0;j<pixels.length;j+=4){
    const k=pixels.readUInt32BE(j);
    if(k)pixels.writeUInt32BE(counts.get(k),j);
  }
  return pixels;
}
