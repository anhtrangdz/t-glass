// T-Lumi • all distances in a 340 × 170 design canvas, the aperture is 238 × 62.
const pi=Math.PI, tau=2*pi, sin=Math.sin, cos=Math.cos;
const fract=n=>n-Math.floor(n), rand=n=>fract(sin(n*127.1+31.7)*43758.5453);
let ctx;
function pose(x,y,angle,scale,fn){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);fn();ctx.restore();
}
function fill(color){ctx.fillStyle=color;ctx.fill()}
function line(col,w){ctx.lineWidth=w;ctx.strokeStyle=col;ctx.stroke()}
function shape(p,col,width){
 ctx.beginPath(); for(const q of p)ctx.lineTo(q[0],q[1]);
 if(width)line(col,width);else fill(col)
}
function dot(x,y,r,c){
 ctx.beginPath();ctx.arc(x,y,r,0,tau);fill(c)
}
function fade(v,paint){ctx.save();ctx.globalAlpha*=Math.min(1,Math.max(0,v));paint();ctx.restore()}
function light(x,y,r,c,intensity){
 const grad=ctx.createRadialGradient(x,y,0,x,y,r);
 grad.addColorStop(0,c);grad.addColorStop(.41,c+'88');grad.addColorStop(1,c+'00');
 fade(intensity,()=>dot(x,y,r,grad))
}
function gem(x,y,r,c,angle=0){
 if(r<.5)return;
 pose(x,y,angle,r,()=>{
  shape([[0,-1],[.14,-.16],[.73,0],[.14,.16],[0,1],[-.14,.16],[-.73,0],[-.14,-.16]],c);
  dot(0,0,.2,'#ffffff')
 })
}
// The offset is along the normal, so the crests do not slide sideways in the bends.
function point(u,off=0){
 const r=31+off,L=352+tau*31;
 let q=fract(u+88/L)*L;
 if(q<176)return [q-88,-r,0];
 q-=176;
 if(q<31*pi){const a=q/31;return [88+sin(a)*r,-cos(a)*r,a]}
 q-=31*pi;
 if(q<176)return [88-q,r,pi];
 const a=pi+(q-176)/31;
 return [-88+sin(a)*r,-cos(a)*r,a]
}
function silk(start,span,fn,width,col){
 const outer=[],inner=[];
 for(let j=0;j<=88;j++){
  const u=j/88,v=start+span*u,d=fn(u),w=Math.pow(sin(pi*u),.66)*width;
  outer.push(point(v,d+w));inner.push(point(v,d-w))
 }
 shape(outer.concat(inner.reverse()),col)
}
function sparkles(t,ice){
 for(let i=0;i<35;i++){
  const a=fract(3*t+rand(i)),h=sin(pi*a),u=rand(300+i)+.053*a;
  const [x,y]=point(u,3+rand(i+16)*27+7*sin(a*pi+i));
  if(i%4)dot(x,y,h*1.3,i%2?'#fff9da':ice?'#95faff':'#ffb0e4');
  else{
   const r=Math.pow(h,3)*(4+rand(i)*5);
   light(x,y,r+1,ice?'#24afff':'#ff5ba5',.50*h);
   gem(x,y,r,'#ffffff',.15*sin(a*tau))
  }
 }
}
function flower(x,y,size,rotation,stage,ivory){
 pose(x,y,rotation,size/20,()=>{
  light(0,0,27,ivory?'#ff6d86':'#ff0757',.52);
  // Curved, notched petals open in two staggered rings.
  for(let row=0;row<2;row++){
   for(let i=0;i<5;i++){
    const s=stage*(.94+.08*sin(rotation*2+i));
    pose(0,0,1.257*i+row*.63,(row?.58:1)*s,()=>{
     ctx.scale(.42+.58*s,1);
     const grad=ctx.createLinearGradient(0,0,2,-18);
     grad.addColorStop(0,'#a40852');
     grad.addColorStop(.34,ivory?'#ff72a3':'#ee1b65');
     grad.addColorStop(.72,ivory?'#ffe0cd':'#ff7db1');
     grad.addColorStop(1,ivory?'#ffffee':'#ffe6ec');
     ctx.beginPath();ctx.moveTo(0,0);
     ctx.bezierCurveTo(-4,-2,-11,-13,-3,-19);
     ctx.lineTo(0,-16);ctx.lineTo(2,-20);
     ctx.bezierCurveTo(12,-16,6,-4,0,0);
     fill(grad);line('#fff5dcb0',.79);
     shape([[0,-1],[.3,-12],[2,-7],[4,-13],[2,-4]],'#fff3df99');
     shape([[-1,-2],[-5,-12],[-1,-7]],'#bb165697')
    })
   }
  }
  dot(0,0,4.1,'#e11853');
  for(let j=0;j<9;j++){
   const a=j*tau/9,k=4.5+1.8*sin(8*j);
   shape([[0,0],[k*sin(a),k*cos(a)]],'#ffbf42',.88);
   dot(k*sin(a),k*cos(a),1.07,'#fff9a3')
  }
  dot(0,0,2,'#fff9b3')
 })
}
function petal(x,y,a,w,roll,col){
 pose(x,y,a,w,()=>{
  ctx.scale(1,.3+.7*Math.abs(sin(roll)));
  ctx.beginPath();ctx.moveTo(-1,0);ctx.quadraticCurveTo(.2,-1,.95,-.3);
  ctx.lineTo(.7,0);ctx.lineTo(1,.18);ctx.quadraticCurveTo(.2,.78,-1,0);
  fill(col);
  shape([[-1,0],[.85,-.2],[0,.25]],'#ffe9e6ca')
 })
}
function hana(t){
 const p=t*tau;
 for(let side=0;side<2;side++){
  const q=p*2+side*pi,open=.5+.5*cos(q);
  const u=t+.068+side*.5+.019*sin(q);
  const wave=v=>10+sin(v*pi)*5*sin(7*v-p*2);
  silk(u,-.156,wave,1.45,'#ff478c97');
  silk(u,-.154,wave,.57,'#fff2d1');
  silk(u,-.123,v=>11+sin(v*pi)*8*sin(5*v-p*2),.62,'#ffc69e');
  for(let j=0;j<19;j++){
   const i=j+side*19,k=fract(t*3+j/19),s=sin(k*pi);
   const [x,y,r]=point(u-.195*k,10+s*(rand(i)*19+6*sin(q+i)-5));
   petal(x,y,r+.86*sin(k*8+i),(2.3+rand(i+40)*3.5)*s**.45,3*p+i,
     ['#ff6a98','#ffba9d','#ff5996','#ffdaed'][i%4])
  }
  // Loosen the outer petals as the flower reaches its widest pose.
  for(let i=0;i<5;i++){
   const age=fract(t*2+side*.5+.25+i*.045);
   const [x,y,a]=point(u-age*(.03+.065*rand(i)),11+age*(8+16*rand(i+13)));
   petal(x,y,a+age*tau+i,4.6*sin(pi*age),p*3+i,'#ffa4cf')
  }
  const [x,y]=point(u,12+1.7*sin(q));
  flower(x,y,14+3*open,.54*sin(q)+side,.68+.32*open,!!side);
  const [X,Y]=point(u-.052,10+4*sin(2*p));
  flower(X,Y,8+2*sin(q),p,.9,!side);
  gem(x+7,y-8,8*open,'#fffbda',.15)
 }
 sparkles(t,false)
}
function jewel(x,y,a,s){
 pose(x,y,a,s,()=>{
  light(0,0,12,'#588fff',.6);
  shape([[0,-8],[4,-1],[0,7],[-4,-1]],'#b8feff');
  shape([[0,-8],[0,1],[-4,-1]],'#ffffff');
  shape([[4,-1],[0,7],[0,-1]],'#567fff');
  shape([[0,7],[-4,-1],[0,-2]],'#17deff');
  shape([[-4,-1],[0,-8],[4,-1],[0,7],[-4,-1]],'#f4f5ff',.7)
 })
}
function lunar(t){
 const p=tau*t;
 for(let j=0;j<2;j++){
  const u=t+.103+j*.5+.021*sin(2*p+j);
  const wave=v=>9+(6+2*cos(p*3))*sin(v*pi);
  silk(u,-.151,wave,1.6,'#779eff68');
  silk(u,-.151,wave,.68,'#dbefff');
  silk(u,-.094,v=>9+4*sin(v*tau),.62,'#ffe4a0');
  for(let i=1;i<=12;i++){
   const [x,y]=point(u-i*.0121,wave(i*.08));
   dot(x,y,1.15+.44*cos(4*p+i),i%3?'#fbdd96':'#d4fdff')
  }
  // Pendant swing follows gravity even as the orbit turns a corner.
  const [D,E,r]=point(u-.067,wave(.067/.151));
  const swing=.29*sin(4*p+j);
  const [dx,dy]=point(u-.067,25);
  shape([[D,E],[dx+sin(swing)*4,dy]],'#ffeca0',1);
  jewel(dx+sin(r)*2+sin(swing)*4,dy-cos(r)*2,swing,.75);
  const [x,y]=point(u,11+sin(2*p+j)*2);
  if(j===0){
   pose(x,y,-.46+.25*sin(p*2),.83,()=>{
    light(0,0,23,'#467efe',.61);
    ctx.beginPath();ctx.moveTo(10,-14);
    ctx.bezierCurveTo(-12,-22,-16,19,13,13);
    ctx.bezierCurveTo(-15,34,-34,-17,0,-18);
    ctx.quadraticCurveTo(6,-18,10,-14);
    const grad=ctx.createLinearGradient(0,-17,0,17);
    grad.addColorStop(0,'#fffdee');grad.addColorStop(.6,'#ffbf57');grad.addColorStop(1,'#fff993');
    fill(grad);line('#fff2c9',1);
    for(let i=0;i<6;i++)dot(-13*cos(i*.33-.9),16*sin(i*.33-.9),.87,'#fff');
    gem(5,0,9+3*sin(3*p),'#fffce4',p);
    gem(13,-10,4,'#b0f6ff')
   })
  }else{
   light(x,y,21,'#49d6ff',.55);
   pose(x,y,p,.91,()=>{
    shape([[0,-15],[10,0],[0,15],[-10,0],[0,-15]],'#ffe7a4',1.2);
    for(let k=0;k<4;k++){
     dot(0,-14,1.45,'#fffce3');ctx.rotate(pi/2)
    }
   });
   gem(x,y,15,'#a3ffff',-p);gem(x,y,10,'#ffffff');
  }
  for(let i=0;i<17;i++){
   const k=fract(t*2+i/17);
   const [a,b]=point(u-.175*k,9+sin(k*pi)*(21*rand(i+7)-3));
   gem(a,b,(3+rand(i)*4)*sin(pi*k)**2,i%2?'#b0eaff':'#fff7c4',.1)
  }
 }
 sparkles(t,true)
}
function butterfly(x,y,a,size,phase,violet){
 const tint=violet?'#e6b2ff':'#79ffff',shade=violet?'#a548e9':'#108bef';
 const glide=Math.pow(.5+.5*cos(phase*.25),2);
 const beat=(.5+.5*cos(phase-.4*sin(phase)));
 const spread=.25+.75*(glide+(1-glide)*beat);
 light(x,y,20*size,shade,.49);
 pose(x,y,a,size,()=>{
  for(const sign of [-1,1]){
   ctx.save();ctx.scale(sign*spread,1);
   const wash=ctx.createLinearGradient(0,0,15,-7);
   wash.addColorStop(0,'#ffe990');wash.addColorStop(.28,shade);
   wash.addColorStop(.82,tint+'80');wash.addColorStop(1,'#ffffff');
   ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(3,-9,11,-10,17,-13);
   ctx.bezierCurveTo(16,-3,13,1,4,1);
   ctx.bezierCurveTo(13,1,14,5,11,9);ctx.quadraticCurveTo(9,8,10,15);
   ctx.quadraticCurveTo(7,9,5,10);ctx.quadraticCurveTo(1,8,0,0);
   fill(wash);line(tint,1.1);
   shape([[1,0],[9,-5],[16,-12],[12,-3],[1,0],[10,6],[4,4]],'#eeffffba',.88);
   shape([[3,-1],[11,-7],[7,-6]],'#fff6ee');
   dot(12,-4,1.15,'#fff');dot(8,6,1.3,'#ffe481');
   ctx.restore();
   shape([[0,-3],[sign*2,-7],[sign*4,-8]],'#ffedc9',.76)
  }
  shape([[0,-4],[0,6]],'#ffdf9a',1.85);dot(0,-3,1.26,'#fffce7')
 })
}
function wings(t){
 const p=tau*t;
 for(let i=0;i<2;i++){
  const a=2*p+i*pi;
  const u=t+.09+.5*i+.036*sin(a);
  const rise=k=>13+6*sin(3*p-6*k+i)+2*cos(5*p+i-k);
  silk(u,-.129,rise,1,i?'#e5b4ff':'#79edff');
  silk(u,-.104,k=>rise(k)+5*sin(k*pi*2),.57,'#ffdfa4');
  for(let n=0;n<32;n++){
   const k=fract(t*3+n/32),d=sin(k*pi);
   const [x,y]=point(u-k*.166,rise(k)+(rand(n)-.3)*d*18);
   if(n%4)dot(x,y,d*(.6+rand(n)*.98),n%2?'#ffedb2':i?'#f39fff':'#86fffe');
   else gem(x,y,d*(3.6+rand(n)*3),'#f1ffff',.18)
  }
  const [x,y]=point(u,rise(0));
  butterfly(x,y,.36*sin(a)+.21*cos(3*p),1.02+.1*sin(a),p*12+i*3,!!i);
  const [X,Y]=point(u-.065,18-7*sin(3*p+i));
  butterfly(X,Y,-.4*cos(a),.54,p*16+2*i,!i)
 }
 sparkles(t,true)
}
const designs=[['Hoa vũ',hana],['Trăng ngọc',lunar],['Điệp mộng',wings]];
function paint(g,id,t){
 ctx=g;ctx.save();ctx.lineCap='round';ctx.lineJoin='round';
 designs[id][1](t);
 ctx.globalCompositeOperation='destination-out';
 ctx.beginPath();ctx.roundRect(-114,-26,228,52,26);fill('#ffffff');
 ctx.restore()
}
