// Project view engine, ported from the DesignEase migration prototype (reference/migration-v1.html)
// with the realism upgrade. Markup comes from ProjectView.tsx, data from Supabase (D), and changes go back through hooks (H).
// Regenerate with scripts/port-engine.ps1 rather than editing the ported block by hand.
import * as THREE from 'three';
import { buildScene, ENVS } from './scene.js';
import { addEnvironment, makePost, LUX } from './realism.js';
import { tileCanvas, sampleCanvas } from '../lib/tileFit';

export function mountProject(D, H) {
const AC = new AbortController(), signal = AC.signal; let alive = true; const OBS = [];
const winOn = (t, f, o) => window.addEventListener(t, f, { ...(typeof o === 'object' ? o : {}), signal });
const docOn = (t, f, o) => document.addEventListener(t, f, { ...(typeof o === 'object' ? o : {}), signal });
const ResizeObserver = class extends window.ResizeObserver { constructor(cb) { super(cb); OBS.push(this); } };
const IntersectionObserver = class extends window.IntersectionObserver { constructor(cb, o) { super(cb, o); OBS.push(this); } };
const requestAnimationFrame = (f) => (alive ? window.requestAnimationFrame(f) : 0);
const __sc = { v: null };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STAGES = D.stages, SITES = [D.site], SHEETS = D.sheets, PLAN = D.plan, CAT = D.cat, PHASES = D.phases, DOCS = D.docs;

/* ================= ported from the prototype ================= */
const CURRENT = D.site.stageNow;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
/* ================= hero UI ================= */
const stepsEl = document.getElementById('steps');
STAGES.forEach((s,i)=>{
  const li=document.createElement('li');
  li.className='step '+(i<CURRENT?'done':i===CURRENT?'now':'locked');
  li.innerHTML=`<button type="button" data-i="${i}"><span class="dot"></span><span class="nm">${s.name}</span><span class="gt">${i<=CURRENT?'Unlocked: ':'Unlocks at: '}${s.gate.toLowerCase()}</span></button>`;
  stepsEl.appendChild(li);
});
const fill=document.getElementById('fill');
function layoutFill(){const ol=stepsEl;const w=ol.scrollWidth;fill.style.width=((w/6)*CURRENT)+'px';}
let viewing=CURRENT;
function setStage(i){
  viewing=i;
  document.querySelectorAll('.step').forEach((el,k)=>el.classList.toggle('viewing',k===i));
  document.getElementById('stageName').textContent=STAGES[i].name;
  document.getElementById('stageDesc').textContent=STAGES[i].desc;
  const badge=document.getElementById('stageBadge'), kick=document.getElementById('kicker'), back=document.getElementById('backBtn'), line=document.getElementById('gateLine');
  if(i===CURRENT){badge.className='badge';badge.textContent='Current stage';kick.textContent=D.weekLine;back.hidden=true;line.innerHTML='Each approved and paid gate adds the next layer of the house.';}
  else if(i===1){badge.className='badge done';badge.textContent='Approved design';kick.textContent='Your villa as designed';back.hidden=false;line.innerHTML='Shown faded until it is built. Each approved and paid gate makes part of it real.';}
  else if(i<CURRENT){badge.className='badge done';badge.textContent='Completed';kick.textContent='Looking back';back.hidden=false;line.innerHTML=`Unlocked when: <b>${STAGES[i].gate.toLowerCase()}</b>`;}
  else{badge.className='badge preview';badge.textContent='Preview';kick.textContent='How it will look';back.hidden=false;line.innerHTML=`Unlocks when: <b>${STAGES[i].gate.toLowerCase()}</b>`;}
  if(__sc.v) __sc.v.stage(i);
}
stepsEl.addEventListener('click',e=>{const b=e.target.closest('button[data-i]');if(b)setStage(+b.dataset.i);});
document.getElementById('backBtn').addEventListener('click',()=>setStage(CURRENT));


let env='noon', auto=!reduce, autoTimer=0;
const autoBtn=document.getElementById('autoBtn');
autoBtn.setAttribute('aria-pressed',String(auto));
function setEnv(e){env=e;document.querySelectorAll('#hero .sky').forEach(s=>s.classList.toggle('on',s.dataset.env===e));
  document.querySelectorAll('#hero .envs button[data-env]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.env===e)));
  if(__sc.v) __sc.v.env(e);}
document.querySelectorAll('.envs button[data-env]').forEach(b=>b.addEventListener('click',()=>{auto=false;autoBtn.setAttribute('aria-pressed','false');setEnv(b.dataset.env);}));
autoBtn.addEventListener('click',()=>{auto=!auto;autoBtn.setAttribute('aria-pressed',String(auto));autoTimer=0;});

if(THREE){__sc.v=buildScene(document.getElementById('hero'),document.getElementById('scene'),SITES[0],{startStage:1,tick:dt=>{if(auto){autoTimer+=dt;if(autoTimer>9){autoTimer=0;setEnv(ENVS[(ENVS.indexOf(env)+1)%4]);}}}});}
setStage(1);setEnv('noon');
layoutFill();winOn('resize',layoutFill);

/* ================= finishes ================= */
const OUTDOOR=new Set(['terrace','balcony','pool','garden','parking']),CIRC=new Set(['lobby','entry']),WET=new Set(['bath','wc','laundry','kitchen','kitchen2']);
const VEIN=['None','Light','Medium','Heavy'];
const TILES={};const addTiles=rows=>rows.forEach(([id,name,mat,color,origin,finish,thick,size,tw,th,rate,kind,base,vein,veinCol,uses,anti,ps,img,sample,sampleTiles])=>{
  TILES[id]={id,name,mat,color,origin,finish,thick,size:/\d/.test(size)?size+' cm':size,tw,th,area:+(tw*th).toFixed(4),rate,kind,base,vein,veinCol,uses,anti:!!anti,ps,img:img&&D.images?D.images[img]||null:null,sampleImg:sample&&sampleTiles&&D.images?D.images[sample]||null:null,sampleTiles:sampleTiles||null,
    rough:{Polished:.18,Glossy:.15,Honed:.45,Matte:.7,Textured:.9}[finish]};});addTiles(CAT);
const COLORS={White:'#F2F0EB',Beige:'#D8C6A6',Grey:'#9A9A96',Black:'#262626',Brown:'#7A5338',Red:'#A3473A',Yellow:'#D9B44A',Green:'#8CA289',Blue:'#22406A',Pink:'#D9A7A5'};
const FLT={color:null,mat:null,finish:null,vein:null,origin:null,thick:null,maxPrice:null,anti:false,sort:'price',adv:false,all:false};
// wall-tile surfaces: baths and WCs full height, kitchens a backsplash along their counters, laundry half height on its long wall
function wallSpec(z){const[x0,x1,y0,y1]=z.r,T=[[x0,y0,x1,y0]],B=[[x0,y1,x1,y1]],Lf=[[x0,y0,x0,y1]],Rt=[[x1,y0,x1,y1]];
  if(z.type==='bath'||z.type==='wc')return{label:'Walls',h:2.7,vis:2.2,y0:0,sides:[...T,...B,...Lf,...Rt]};
  if(z.type==='kitchen')return{label:'Backsplash',h:.6,vis:.6,y0:.92,sides:[...B,...Rt]};
  if(z.type==='kitchen2')return{label:'Backsplash',h:.6,vis:.6,y0:.92,sides:[...B,...Lf]};
  if(z.type==='laundry')return{label:'Walls',h:1.5,vis:1.5,y0:0,sides:(x1-x0)>(y1-y0)?B:Rt};
  return null;}
const ZONES={},GROUPS={};
Object.entries(PLAN).forEach(([f,fl])=>fl.rooms.forEach(rm=>{const id=f+'-'+rm.id;const z=Object.assign({},rm,{id,key:rm.id,floor:f,rect:[rm.r[0],rm.r[2],rm.r[1]-rm.r[0],rm.r[3]-rm.r[2]],minus:(rm.minus||[]).map(m=>[m[0],m[2],m[1]-m[0],m[3]-m[2]])});
  z.wall=wallSpec(z);ZONES[id]=z;const gid=f+'-'+(rm.group||rm.id);if(!GROUPS[gid])GROUPS[gid]={id:gid,floor:f,name:rm.group||rm.name,zones:[]};GROUPS[gid].zones.push(z);z.group=GROUPS[gid];}));
const PAINT_H=2.9,PAINT_RATE=3.5,PAINT_COVER=10;
const SIDES=['top','right','bottom','left'],SIDE_LAB={top:'Top wall',right:'Right wall',bottom:'Bottom wall',left:'Left wall'};
const canPaint=z=>!OUTDOOR.has(z.type)&&z.type!=='bath'&&z.type!=='wc';
const surfsOf=z=>['floor'].concat(z.wall?['wall']:[],canPaint(z)?['paint','feat']:[]);
Object.values(ZONES).forEach(z=>{const[x0,x1,y0,y1]=z.r;z.sideLen={top:x1-x0,bottom:x1-x0,left:y1-y0,right:y1-y0};z.featDefault=(x1-x0)>=(y1-y0)?'top':'left';});
const SURF_TOTAL=Object.values(ZONES).reduce((n,z)=>n+surfsOf(z).filter(s=>s!=='feat').length,0);
const PAINTS=D.paints;
const hexRGB=h=>{const n=parseInt(h.slice(1),16);return[n>>16,n>>8&255,n&255];};
const nearest=h=>{const a=hexRGB(h);return PAINTS.slice().sort((p,q)=>{const d=x=>{const b=hexRGB(x[1]);return(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;};return d(p)-d(q);})[0];};
const paintName=h=>(PAINTS.find(p=>p[1]===h)||['Custom'])[0];
const featSide=z=>{const s=choices[z.id+':featSide'];return s&&z.sideLen[s]>.5?s:z.featDefault;};
const unitOf=T=>T.kind==='micro'?'m²':T.kind==='slat'||T.kind==='fluted'?'panels':'tiles';
const choices=new Proxy(Object.assign({},D.choices),{set(t,k,v){t[k]=v;H.saveChoice(k,v);return true;},deleteProperty(t,k){delete t[k];H.saveChoice(k,null);return true;}});let waste=D.waste,curFloor=Object.keys(PLAN)[0];
const sel={zone:ZONES['G-living']?'G-living':Object.keys(ZONES)[0],surf:'floor'};

const floorArea=z=>z.rect[2]*z.rect[3]-(z.minus||[]).reduce((s,m)=>s+m[2]*m[3],0);
const wallArea=z=>z.wall.sides.reduce((s,d)=>s+Math.hypot(d[2]-d[0],d[3]-d[1]),0)*z.wall.h;
const featArea=z=>z.sideLen[featSide(z)]*PAINT_H;
const paintArea=z=>Math.max(0,SIDES.reduce((t,d)=>t+z.sideLen[d],0)*PAINT_H*.88-(choices[z.id+':feat']?featArea(z):0)-(z.wall?wallArea(z):0));
const surfArea=(z,s)=>s==='floor'?floorArea(z):s==='wall'?wallArea(z):s==='paint'?paintArea(z):featArea(z);
const surfLabel=(z,s)=>s==='floor'?'Floor':s==='wall'?z.wall.label:s==='paint'?'Paint':'Feature wall';
function calc(z,s,key=choices[z.id+':'+s]){const a=surfArea(z,s);if(!key)return{a};
  if(s==='paint'){const L=Math.ceil(a*2/PAINT_COVER-1e-9);return{a,need:a,hex:key,L,tot:L*PAINT_RATE,done:1};}
  const T=TILES[key];const need=a*(1+waste);const n=Math.ceil(need/T.area-1e-9);const pt=T.rate*T.area;return{a,need,n,pt,tot:n*pt,T,done:1};}
const one=x=>x.toFixed(1),bd3=x=>x.toFixed(3),bd0=x=>'BD '+Math.round(x).toLocaleString('en-US');

/* ---- tile textures (shared by the swatches and the rendered plan) ---- */
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function shade(hex,a){const n=parseInt(hex.slice(1),16);let r=n>>16,g=n>>8&255,b=n&255;const f=a<0?0:255,p=Math.abs(a);r=Math.round((f-r)*p+r);g=Math.round((f-g)*p+g);b=Math.round((f-b)*p+b);return`rgb(${r},${g},${b})`;}
const TEX={};const tbc=T=>!!T&&(T.ps==='tbc'||!T.rate),noSize=T=>/to confirm/i.test(String(T.size));
function tileTex(key){
  if(TEX[key])return TEX[key];
  const T=TILES[key];const nx=Math.max(2,Math.ceil(1.2/T.tw)),ny=Math.max(2,Math.ceil(1.2/T.th));
  const bw=nx*T.tw,bh=ny*T.th;const BASE=T.img||T.sampleImg?1024:512;let W=BASE,H=Math.round(BASE*bh/bw);if(H>BASE*2){H=BASE*2;W=Math.round(BASE*2*bw/bh);}
  const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
  const r=rng(key.charCodeAt(0)*97+key.charCodeAt(1)*13+7);const pw=W/nx,ph=H/ny,ppm=W/bw;
  const grout=T.kind==='gloss'?'rgba(238,235,229,.95)':T.kind==='wood'?'rgba(70,45,25,.38)':T.kind==='zellige'?'rgba(236,232,224,.9)':'rgba(255,255,255,.8)';
  const noGrout=['slat','fluted','micro'].includes(T.kind);
  const gw=noGrout?0:Math.max(1.2,(T.kind==='wood'?.0015:.003)*ppm);
  // catalogue photos are fitted first: turned to lie as the size is listed, page margins trimmed, a sheet read as one piece
  const S=T.sampleImg&&T.sampleImg.width?(T.sampleFit||(T.sampleFit=sampleCanvas(T.sampleImg,T.tw,T.th,T.sampleTiles))):null;
  const F=T.img&&T.img.width?(T.imgFit||(T.imgFit=tileCanvas(T.img,T.tw,T.th,null))):T.img;
  if(S){const sw=pw*S.tiles[0],sh=ph*S.tiles[1];for(let yy=0;yy<H;yy+=sh)for(let xx=0;xx<W;xx+=sw)x.drawImage(S.canvas,xx,yy,sw,sh);}else for(let j=0;j<ny;j++){const off=T.kind==='wood'?((j*0.37)%1)*pw:0,oy=j*ph;
    for(let i=-1;i<=nx;i++){const ox=i*pw+off;
      x.save();x.beginPath();x.rect(ox,oy,pw,ph);x.clip();
      const v=T.kind==='micro'?0:(r()-.5)*(T.kind==='slat'?.12:T.kind==='fluted'?.03:T.kind==='zellige'?.3:T.kind==='wood'?.18:T.kind==='gloss'?.1:.06);
      if(T.img){if(r()<.5&&T.kind!=='wood'){x.save();x.translate(ox+pw,oy);x.scale(-1,1);x.drawImage(F,0,0,pw,ph);x.restore();}else x.drawImage(F,ox,oy,pw,ph);}else{x.fillStyle=shade(T.base,v);x.fillRect(ox,oy,pw,ph);}
      if(T.img){}else if(T.kind==='marble'){const vl=T.vein||0,vc=T.veinCol||'105,98,92',amp=[0,.55,1,1.45][vl];
        for(let k=0;k<3;k++){const g=x.createRadialGradient(ox+r()*pw,oy+r()*ph,0,ox+r()*pw,oy+r()*ph,pw*.7);g.addColorStop(0,`rgba(${vc},.10)`);g.addColorStop(1,`rgba(${vc},0)`);x.fillStyle=g;x.fillRect(ox,oy,pw,ph);}
        const nv=[0,2,4,6][vl];for(let k=0;k<nv;k++){x.beginPath();x.moveTo(ox-pw*.1,oy+r()*ph);x.bezierCurveTo(ox+pw*.3,oy+r()*ph,ox+pw*.6,oy+r()*ph,ox+pw*1.1,oy+r()*ph);
          x.strokeStyle=`rgba(${vc},${Math.min(.9,(.18+r()*.25)*amp)})`;x.lineWidth=.6+r()*(k===0?1+vl*.9:1.3);x.stroke();}
      }else if(T.kind==='slat'){
        const n=6,sw=pw/n;for(let k=0;k<n;k++){x.fillStyle=shade(T.base,(r()-.5)*.16);x.fillRect(ox+k*sw,oy,sw,ph);
          for(let q=0;q<5;q++){x.beginPath();const gx=ox+k*sw+r()*sw;x.moveTo(gx,oy);x.bezierCurveTo(gx+(r()-.5)*3,oy+ph*.3,gx+(r()-.5)*3,oy+ph*.7,gx,oy+ph);x.strokeStyle=`rgba(40,24,12,${.1+r()*.15})`;x.lineWidth=.5+r();x.stroke();}
          x.fillStyle='rgba(18,10,4,.78)';x.fillRect(ox+k*sw+sw-Math.max(1.5,sw*.22),oy,Math.max(1.5,sw*.22),ph);}
      }else if(T.kind==='fluted'){
        const n=6,fw=pw/n;for(let k=0;k<n;k++){const g=x.createLinearGradient(ox+k*fw,0,ox+(k+1)*fw,0);g.addColorStop(0,'rgba(0,0,0,.26)');g.addColorStop(.35,'rgba(255,255,255,.16)');g.addColorStop(.7,'rgba(0,0,0,.02)');g.addColorStop(1,'rgba(0,0,0,.3)');x.fillStyle=g;x.fillRect(ox+k*fw,oy,fw,ph);}
      }else if(T.kind==='micro'){
        for(let k=0;k<26;k++){const gx=ox+r()*pw,gy=oy+r()*ph,rr=pw*(.15+r()*.35);const g=x.createRadialGradient(gx,gy,0,gx,gy,rr);const c=r()<.5?'255,255,255':'60,55,50';g.addColorStop(0,`rgba(${c},${.05+r()*.07})`);g.addColorStop(1,`rgba(${c},0)`);x.fillStyle=g;x.fillRect(ox,oy,pw,ph);}
        for(let k=0;k<220;k++){x.fillStyle=r()<.5?'rgba(0,0,0,.04)':'rgba(255,255,255,.06)';x.fillRect(ox+r()*pw,oy+r()*ph,1.2,1.2);}
      }else if(T.kind==='terrazzo'){
        const pal=['#8E8172','#B9A58A','#6E6A66','#F2EDE5','#A0563A','#4F5B63'];
        for(let k=0;k<120;k++){x.fillStyle=pal[Math.floor(r()*pal.length)];x.globalAlpha=.55+r()*.45;x.beginPath();const s=1+r()*4.5;x.ellipse(ox+r()*pw,oy+r()*ph,s,s*(.5+r()*.6),r()*3,0,6.3);x.fill();}x.globalAlpha=1;
      }else if(T.kind==='wood'){
        for(let k=0;k<14;k++){x.beginPath();const y0=oy+(k+.5)*ph/14+(r()-.5)*2;x.moveTo(ox,y0);for(let s=0;s<=10;s++)x.lineTo(ox+s*pw/10,y0+Math.sin(s*.9+k)*1.4*r());x.strokeStyle=`rgba(85,52,28,${.08+r()*.18})`;x.lineWidth=.5+r()*1.1;x.stroke();}
        if(r()<.35){x.fillStyle='rgba(80,48,24,.35)';x.beginPath();x.ellipse(ox+r()*pw,oy+ph/2,5,2.2,0,0,6.3);x.fill();}
      }else if(T.kind==='zellige'){
        const g=x.createRadialGradient(ox+pw*(.25+r()*.5),oy+ph*(.25+r()*.5),0,ox+pw/2,oy+ph/2,pw*.8);g.addColorStop(0,'rgba(255,255,255,.28)');g.addColorStop(.6,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(0,0,0,.14)');x.fillStyle=g;x.fillRect(ox,oy,pw,ph);
      }else if(T.kind==='gloss'){
        const g=x.createLinearGradient(ox,oy,ox,oy+ph);g.addColorStop(0,'rgba(255,255,255,.22)');g.addColorStop(.5,'rgba(255,255,255,0)');g.addColorStop(1,'rgba(0,0,0,.12)');x.fillStyle=g;x.fillRect(ox,oy,pw,ph);
      }else{for(let k=0;k<160;k++){x.fillStyle=r()<.5?'rgba(0,0,0,.05)':'rgba(255,255,255,.08)';x.fillRect(ox+r()*pw,oy+r()*ph,1.4,1.4);}}
      x.restore();
      if(gw){x.fillStyle=grout;x.fillRect(ox+pw-gw/2,oy,gw,ph);}
    }
    if(gw){x.fillStyle=grout;x.fillRect(0,oy+ph-gw/2,W,gw);}
  }
  const t={canvas:c,bw,bh,url:c.toDataURL('image/jpeg',.88)};TEX[key]=t;return t;
}
Object.keys(TILES).forEach(tileTex);

/* ---- rendered plan, generated from PLAN ---- */
function buildPlan(){
  const box=document.getElementById('stagebox'),canvas=document.getElementById('planCanvas'),labelsEl=document.getElementById('labels');
  let R;try{R=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});}catch(e){box.classList.add('no-gl');return null;}
  R.setPixelRatio(Math.min(window.devicePixelRatio||1,2));R.shadowMap.enabled=true;R.shadowMap.type=THREE.PCFShadowMap;
  R.outputColorSpace=THREE.SRGBColorSpace;R.toneMapping=THREE.ACESFilmicToneMapping;R.setClearColor(0,0);
  const maxAniso=R.capabilities.getMaxAnisotropy();
  const S=new THREE.Scene();const envRT=addEnvironment(R,S,.4);
  const cam=new THREE.OrthographicCamera(-10,10,7,-7,.1,200);
  const hemi=new THREE.HemisphereLight(0xFFFFFF,0xC9BBA6,.9);S.add(hemi);
  const sun=new THREE.DirectionalLight(0xFFF0DC,1.55);sun.position.set(-10,24,12);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:1,far:80});sun.shadow.bias=-.0005;sun.shadow.normalBias=.02;S.add(sun);
  const M=(c,r=.8,m=0,o={})=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:r,metalness:m},o));
  const m={terrace:M(0xE7E0D4,.95),lawn:M(0x9FB282,1),screed:M(0xD7D2C9,.95),wall:M(0xF4F1EC,.9),wallTop:M(0x2E2C29,.9),
    fab:M(0xD9CDBB,.95),fab2:M(0xC6B097,.95),cush:M(0xB46A36,.9),woodD:M(0x5E412D,.65),woodL:M(0xB58C61,.6),white:M(0xF4F2EE,.6),
    black:M(0x232323,.4),brass:M(0xB99659,.35,.7),stone:M(0xECE7E0,.3),steel:M(0xC9CDD1,.35,.6),leaf:M(0x5B7746,.85),leaf2:M(0x6E8A55,.85),pot:M(0xCBB79C,.9),
    san:M(0xF8F8F6,.25),duvet:M(0xDCCBB2,.95),duvet2:M(0xC2A27E,.95),navy:M(0x2F4A6B,.4),rugA:M(0x8C5A3E,1),rugB:M(0xD3C8B8,1),rugC:M(0x6E7F8F,1),
    glass:new THREE.MeshStandardMaterial({color:0xBFD6E6,roughness:.05,metalness:.2,transparent:true,opacity:.35}),
    lampShade:M(0xF3E6CF,.9,0,{emissive:0xFFD9A8,emissiveIntensity:.4})};
  const bulbMat=new THREE.MeshBasicMaterial({color:0xFFE6C0});
  const CX=D.planCenter[0],CZ=D.planCenter[1],WX=x=>x-CX,WZ=y=>y-CZ;
  let tgt=S;const tall=[];const addTall=o=>{o.userData.y0=o.position.y;tall.push(o);return o;};
  function B(x,y,w,d,h,mat,e=0,cast=true){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);o.position.set(WX(x+w/2),e+h/2,WZ(y+d/2));o.castShadow=cast;o.receiveShadow=true;tgt.add(o);return o;}
  function C(x,y,r,h,mat,e=0,seg=28){const o=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,seg),mat);o.position.set(WX(x),e+h/2,WZ(y));o.castShadow=true;o.receiveShadow=true;tgt.add(o);return o;}
  function Sph(x,y,r,mat,e,sy=1){const o=new THREE.Mesh(new THREE.SphereGeometry(r,18,14),mat);o.position.set(WX(x),e,WZ(y));o.scale.set(1,sy,1);o.castShadow=true;tgt.add(o);return o;}
  const texFrom=(cv,rx=1,ry=1)=>{const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=maxAniso;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);return t;};

  // the surveyed plot as context under every floor
  const plotPts=SITES[0].plot;
  {const s=new THREE.Shape();plotPts.forEach(([x,y],i)=>i?s.lineTo(WX(x),-WZ(y)):s.moveTo(WX(x),-WZ(y)));s.closePath();
   const p=new THREE.Mesh(new THREE.ShapeGeometry(s),m.lawn);p.rotation.x=-Math.PI/2;p.position.y=-.02;p.receiveShadow=true;S.add(p);
   const big=new THREE.Mesh(new THREE.PlaneGeometry(80,80),m.terrace);big.rotation.x=-Math.PI/2;big.position.y=-.03;big.receiveShadow=true;S.add(big);}

  const floorsG={},floorsPick={},pools={},lights={},labs={};
  const poolCv=(()=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');const g=x.createRadialGradient(128,128,0,128,128,128);g.addColorStop(0,'rgba(255,214,160,1)');g.addColorStop(.35,'rgba(255,196,130,.55)');g.addColorStop(1,'rgba(255,190,120,0)');x.fillStyle=g;x.fillRect(0,0,256,256);return c;})();
  const poolTex=texFrom(poolCv);
  const arcMat=new THREE.LineBasicMaterial({color:0x8C857C});

  function zoneShape(z){const[x,y,w,h]=z.rect;const s=new THREE.Shape();const V=(a,b)=>[a-CX,-(b-CZ)];
    [[x,y],[x+w,y],[x+w,y+h],[x,y+h]].forEach((q,i)=>{const[u,v]=V(...q);i?s.lineTo(u,v):s.moveTo(u,v);});s.closePath();
    (z.minus||[]).forEach(([a,b,c,d])=>{const ph=new THREE.Path();[[a,b],[a,b+d],[a+c,b+d],[a+c,b]].forEach((q,i)=>{const[u,v]=V(...q);i?ph.lineTo(u,v):ph.moveTo(u,v);});ph.closePath();s.holes.push(ph);});
    return new THREE.ShapeGeometry(s);}

  // ---- walls from room edges: merge shared edges, cut doors and open-plan links ----
  const sub=(iv,a,b)=>iv.flatMap(([s,e])=>(b<=s||a>=e)?[[s,e]]:[[s,Math.max(s,a)],[Math.min(e,b),e]].filter(([p,q])=>q-p>.04));
  const union=iv=>{const s=iv.slice().sort((a,b)=>a[0]-b[0]),o=[];s.forEach(([a,b])=>{if(o.length&&a<=o[o.length-1][1]+.02)o[o.length-1][1]=Math.max(o[o.length-1][1],b);else o.push([a,b]);});return o;};
  function edgesOf(z){const[x0,x1,y0,y1]=z.r;return[{o:'h',c:y0,a:x0,b:x1,side:'top'},{o:'h',c:y1,a:x0,b:x1,side:'bottom'},{o:'v',c:x0,a:y0,b:y1,side:'left'},{o:'v',c:x1,a:y0,b:y1,side:'right'}];}
  function buildFloor(f){
    const fl=PLAN[f],zs=fl.rooms.map(r=>ZONES[f+'-'+r.id]);const g=new THREE.Group();S.add(g);tgt=g;floorsG[f]=g;floorsPick[f]=[];pools[f]=[];lights[f]=[];
    const openSet=new Set((fl.open||[]).map(p=>p.slice().sort().join('|')));
    const lines={},gaps={},doors=[];
    const key=(o,c)=>o+':'+c.toFixed(2);
    zs.forEach(z=>edgesOf(z).forEach(e=>{if(OUTDOOR.has(z.type)&&z.type!=='balcony'&&f===Object.keys(PLAN)[0])return;const k=key(e.o,e.c);(lines[k]=lines[k]||{o:e.o,c:e.c,full:[],low:[]})[OUTDOOR.has(z.type)?'low':'full'].push([e.a,e.b]);}));
    // shared edges between room pairs
    const hasDoor=new Set();
    const pairs=[];
    for(let i=0;i<zs.length;i++)for(let j=i+1;j<zs.length;j++){const A=zs[i],Bz=zs[j];
      edgesOf(A).forEach(ea=>edgesOf(Bz).forEach(eb=>{if(ea.o!==eb.o||Math.abs(ea.c-eb.c)>.01)return;if(ea.side===eb.side)return;const a=Math.max(ea.a,eb.a),b=Math.min(ea.b,eb.b);if(b-a<.9)return;pairs.push({A,B:Bz,o:ea.o,c:ea.c,a,b});}));}
    const addGap=(p,w,door)=>{const k=key(p.o,p.c),mid=(p.a+p.b)/2,a=w?mid-w/2:p.a,b=w?mid+w/2:p.b;(gaps[k]=gaps[k]||[]).push([a,b]);hasDoor.add(p.A.id);hasDoor.add(p.B.id);if(door)doors.push({o:p.o,c:p.c,a,b,into:p.A.type==='lobby'||p.A.type==='entry'?p.B:p.A});};
    const isMain=z=>z.group.zones[0]===z,circDone=new Set();
    pairs.sort((p,q)=>(q.b-q.a)-(p.b-p.a)).forEach(p=>{const t=[p.A.key,p.B.key].sort().join('|');const oA=OUTDOOR.has(p.A.type),oB=OUTDOOR.has(p.B.type);
      if(openSet.has(t)||(oA&&oB))addGap(p,0,false);
      else if(CIRC.has(p.A.type)!==CIRC.has(p.B.type)){const Rz=CIRC.has(p.A.type)?p.B:p.A;if(circDone.has(Rz.id)||(Rz.group.zones.length>1&&!isMain(Rz)))return;circDone.add(Rz.id);addGap(p,OUTDOOR.has(Rz.type)?1.8:.9,true);}
      else if(p.A.group===p.B.group&&p.A.group.zones.length>1)addGap(p,.8,true);
      else if((oA||oB)&&!(WET.has(p.A.type)||WET.has(p.B.type)))addGap(p,1.8,true);});
    zs.forEach(z=>{if(hasDoor.has(z.id))return;const other=p=>p.A===z?p.B:p.A;const cand=pairs.filter(p=>(p.A===z||p.B===z)).sort((p,q)=>((q.b-q.a)-(other(q).type==='stair'?100:0)-(WET.has(other(q).type)?10:0))-((p.b-p.a)-(other(p).type==='stair'?100:0)-(WET.has(other(p).type)?10:0)))[0];if(cand)addGap(cand,.9,true);});
    const wm=[m.wall,m.wall,m.wallTop,m.wall,m.wall,m.wall];
    Object.entries(lines).forEach(([k,L])=>{let full=union(L.full),low=union(L.low);full.forEach(([a,b])=>{low=sub(low,a,b);});
      (gaps[k]||[]).forEach(([a,b])=>{full=sub(full,a,b);low=sub(low,a,b);});
      const t=.18;const mk=(a,b,h,mats)=>L.o==='h'?B(a-t/2,L.c-t/2,b-a+t,t,h,mats):B(L.c-t/2,a-t/2,t,b-a+t,h,mats);
      full.forEach(([a,b])=>addTall(mk(a,b,2.3,wm)));low.forEach(([a,b])=>{mk(a,b,.9,wm);if(L.o==='h')B(a,L.c-.02,b-a,.04,.5,m.glass,.9,false);else B(L.c-.02,a,.04,b-a,.5,m.glass,.9,false);});});
    // solid wall runs per room side (doors and open-plan links removed): paint, feature walls and their areas
    zs.forEach(z=>{z.segs={};edgesOf(z).forEach(e=>{let iv=[[e.a+.09,e.b-.09]];(gaps[key(e.o,e.c)]||[]).forEach(([a,b])=>{iv=sub(iv,a,b);});iv=iv.filter(([p,q])=>q-p>.15);z.segs[e.side]=iv;z.sideLen[e.side]=iv.reduce((n,[p,q])=>n+q-p,0);});
      z.featDefault=SIDES.slice().sort((p,q)=>z.sideLen[q]-z.sideLen[p])[0];});
    // door swings
    doors.forEach(d=>{const w=d.b-d.a;if(w>1.2)return;const[x0,x1,y0,y1]=d.into.r;const pts=[];
      for(let i=0;i<=20;i++){const t=i/20*Math.PI/2;let x,y;if(d.o==='h'){const dir=(y0+y1)/2>d.c?1:-1;x=d.a+w*Math.cos(t);y=d.c+dir*w*Math.sin(t);}else{const dir=(x0+x1)/2>d.c?1:-1;x=d.c+dir*w*Math.sin(t);y=d.a+w*Math.cos(t);}pts.push(new THREE.Vector3(WX(x),.03,WZ(y)));}
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),arcMat));});
    // floors, overlays, cladding, furniture, light
    const lit=zs.slice().filter(z=>!OUTDOOR.has(z.type)).sort((a,b)=>floorArea(b)-floorArea(a)).slice(0,5);
    zs.forEach(z=>{
      const geo=zoneShape(z);
      const fm=new THREE.Mesh(geo,m.screed.clone());fm.rotation.x=-Math.PI/2;fm.position.y=.01;fm.receiveShadow=true;fm.userData.zone=z.id;g.add(fm);floorsPick[f].push(fm);z.floorMesh=fm;
      const ov=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:0xBF6C2D,transparent:true,opacity:0,depthWrite:false}));ov.rotation.x=-Math.PI/2;ov.position.y=.02;g.add(ov);z.ov=ov;if(z.type==='pool'){const wt=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x2C8C9C,roughness:.08,metalness:.25,emissive:0x1E7E8C,emissiveIntensity:.15,transparent:true,opacity:.6,depthWrite:false}));wt.rotation.x=-Math.PI/2;wt.position.y=.05;wt.raycast=()=>{};g.add(wt);}
      if(z.wall){z.clad=[];const cx=z.rect[0]+z.rect[2]/2,cy=z.rect[1]+z.rect[3]/2;z.wall.sides.forEach(([x1,y1,x2,y2])=>{
        const len=Math.hypot(x2-x1,y2-y1)-.22,vis=z.wall.vis;let o;const mat=M(0xffffff,.5);
        if(y1===y2){const sg=cy>y1?1:-1;o=new THREE.Mesh(new THREE.BoxGeometry(len,vis,.025),mat);o.position.set(WX((x1+x2)/2),z.wall.y0+vis/2,WZ(y1+sg*.11));}
        else{const sg=cx>x1?1:-1;o=new THREE.Mesh(new THREE.BoxGeometry(.025,vis,len),mat);o.position.set(WX(x1+sg*.11),z.wall.y0+vis/2,WZ((y1+y2)/2));}
        o.userData.len=len;o.receiveShadow=true;o.visible=false;g.add(o);z.clad.push(o);});}
      if(canPaint(z)){const cx=z.rect[0]+z.rect[2]/2,cy=z.rect[1]+z.rect[3]/2;z.paintMat=M(0xffffff,.92);z.paint=[];z.feat={};
        edgesOf(z).forEach(e=>{z.feat[e.side]=[];z.segs[e.side].forEach(([a,b])=>{z.paint.push(panel(e,a,b,.093,.006,z.paintMat,cx,cy));const p=panel(e,a,b,.10,.022,M(0xffffff,.6),cx,cy);p.userData.len=b-a;z.feat[e.side].push(p);});});}
      furnish(z);
      const[x0,x1,y0,y1]=z.r,cx=(x0+x1)/2,cy=(y0+y1)/2,rad=Math.min(x1-x0,y1-y0)*.75+.6;
      const p=new THREE.Mesh(new THREE.PlaneGeometry(rad*2,rad*2),new THREE.MeshBasicMaterial({map:poolTex,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,opacity:0}));p.rotation.x=-Math.PI/2;p.position.set(WX(cx),.04,WZ(cy));p.userData.s=OUTDOOR.has(z.type)?.35:.8;g.add(p);pools[f].push(p);
      if(lit.includes(z)){const l=new THREE.PointLight(0xFFC98E,0,8,2);l.position.set(WX(cx),2,WZ(cy));g.add(l);lights[f].push(l);}
      const d=document.createElement('div');d.className='lab'+(floorArea(z)<9?' sm':'');d.innerHTML=`<b>${z.name}</b><span>${one(floorArea(z))} m²</span>`;d.hidden=true;labelsEl.appendChild(d);labs[z.id]=d;
    });
    g.visible=false;
  }

  function panel(e,a,b,ins,th,mat,cx,cy){const H=2.28,len=b-a;let o;
    if(e.o==='h'){const sg=cy>e.c?1:-1;o=new THREE.Mesh(new THREE.BoxGeometry(len,H,th),mat);o.position.set(WX((a+b)/2),H/2,WZ(e.c+sg*(ins+th/2)));}
    else{const sg=cx>e.c?1:-1;o=new THREE.Mesh(new THREE.BoxGeometry(th,H,len),mat);o.position.set(WX(e.c+sg*(ins+th/2)),H/2,WZ((a+b)/2));}
    o.receiveShadow=true;o.visible=false;tgt.add(o);return addTall(o);}
  // ---- furniture by room type, fitted to each room's rectangle ----
  function sofa(x,y,w,d,back,c=m.fab){B(x,y,w,d,.42,c);const t=.22;let bx=x,by=y,bw=w,bd=d;if(back==='N')bd=t;else if(back==='S'){by=y+d-t;bd=t;}else if(back==='W')bw=t;else{bx=x+w-t;bw=t;}B(bx,by,bw,bd,.78,c);
    const hz=back==='N'||back==='S',L=hz?w:d,n=Math.max(1,Math.floor(L/1.1));for(let i=0;i<n;i++){const s=L/n;if(hz)B(x+i*s+s*.25,back==='N'?y+t:y+d-t-.14,s*.5,.14,.34,m.cush,.42);else B(back==='W'?x+t:x+w-t-.14,y+i*s+s*.25,.14,s*.5,.34,m.cush,.42);}}
  function plant(x,y,s=1){C(x,y,.2*s,.4*s,m.pot);Sph(x,y,.33*s,m.leaf,.72*s,.9);Sph(x+.14*s,y-.1*s,.24*s,m.leaf2,.95*s);}
  function rug(x,y,w,d,mat){B(x,y,w,d,.015,mat,.012,false);}
  function bed(z,single){const[x0,x1,y0,y1]=z.r,W=x1-x0,D=y1-y0,bw=single?1.0:1.9,bl=single?1.95:2.15;
    if(D>=W*.8){const bx=single?x0+.25:x0+(W-bw)/2,by=y0+.2;rug(bx-.5,by+.6,bw+1,bl,m.rugB);B(bx,by,bw,bl,.35,m.woodD);B(bx+.03,by+.03,bw-.06,bl-.1,.15,m.white,.35);B(bx+.01,by+.75,bw-.02,bl-.75,.08,m.duvet,.5);B(bx+.01,by+.7,bw-.02,.14,.1,m.duvet2,.5);
      B(bx+.1,by+.18,single?.8:.75,.36,.12,m.white,.5);if(!single)B(bx+bw-.85,by+.18,.75,.36,.12,m.white,.5);B(bx-.05,by,bw+.1,.12,1.05,m.fab2);
      if(!single){[bx-.55,bx+bw+.1].forEach(nx=>{B(nx,by+.1,.45,.42,.5,m.woodL);C(nx+.22,by+.31,.1,.25,m.lampShade,.5);});}}
    else{const by=single?y0+.25:y0+(D-bw)/2,bx=x0+.2;rug(bx+.6,by-.5,bl,bw+1,m.rugB);B(bx,by,bl,bw,.35,m.woodD);B(bx+.03,by+.03,bl-.1,bw-.06,.15,m.white,.35);B(bx+.75,by+.01,bl-.75,bw-.02,.08,m.duvet,.5);
      B(bx+.18,by+.1,.36,single?.8:.75,.12,m.white,.5);if(!single)B(bx+.18,by+bw-.85,.36,.75,.12,m.white,.5);B(bx,by-.05,.12,bw+.1,1.05,m.fab2);
      if(!single){[by-.55,by+bw+.1].forEach(ny=>{B(bx+.1,ny,.42,.45,.5,m.woodL);C(bx+.31,ny+.22,.1,.25,m.lampShade,.5);});}}
    if(!single&&W*D>24)plant(x1-.5,y1-.5);}
  function lounge(z,tv){const[x0,x1,y0,y1]=z.r,W=x1-x0,D=y1-y0;
    if(W>=D){const sl=Math.min(W-1.2,3.6),sx=x0+(W-sl)/2;rug(sx-.2,y0+.9,sl+.4,Math.min(D-1.6,3.2),m.rugA);sofa(sx,y0+.25,sl,.9,'N');sofa(sx-.95,y0+.25,.9,Math.min(2.4,D-1),'W');
      B(sx+sl/2-.7,y0+1.7,1.4,.8,.36,m.stone);if(tv){B(sx+sl/2-1,y1-.55,2,.42,.45,m.woodD);B(sx+sl/2-.9,y1-.3,1.8,.05,.7,m.black,.95);}else{[sx+.3,sx+sl-1.1].forEach(ax=>{B(ax,y1-1.15,.8,.8,.42,m.fab2);B(ax,y1-.35,.8,.16,.78,m.fab2);});}}
    else{const sl=Math.min(D-1.2,3.6),sy=y0+(D-sl)/2;rug(x0+.9,sy-.2,Math.min(W-1.6,3.2),sl+.4,m.rugA);sofa(x0+.25,sy,.9,sl,'W');sofa(x0+.25,sy-.95,Math.min(2.4,W-1),.9,'N');
      B(x0+1.7,sy+sl/2-.7,.8,1.4,.36,m.stone);if(tv){B(x1-.55,sy+sl/2-1,.42,2,.45,m.woodD);B(x1-.3,sy+sl/2-.9,.05,1.8,.7,m.black,.95);}else{[sy+.3,sy+sl-1.1].forEach(ay=>{B(x1-1.15,ay,.8,.8,.42,m.fab2);B(x1-.35,ay,.16,.8,.78,m.fab2);});}}
    plant(x0+.4,y1-.4,.9);}
  function dining(z){const[x0,x1,y0,y1]=z.r,W=x1-x0,D=y1-y0,along=D>W,L=Math.min((along?D:W)-1.8,3.2),cx=(x0+x1)/2,cy=(y0+y1)/2,n=Math.max(2,Math.floor(L/.65));
    if(along){B(cx-.55,cy-L/2,1.1,L,.05,m.woodL,.72);B(cx-.15,cy-L/3,.3,L*2/3,.72,m.woodD);for(let i=0;i<n;i++){const yy=cy-L/2+(i+.5)*L/n-.22;B(cx-1.05,yy,.45,.45,.46,m.fab2);B(cx+.6,yy,.45,.45,.46,m.fab2);}B(cx-.22,cy-L/2-.55,.45,.45,.46,m.fab2);B(cx-.22,cy+L/2+.1,.45,.45,.46,m.fab2);B(cx-.05,cy-L/2+.2,.1,L-.4,.05,bulbMat,1.75,false);}
    else{B(cx-L/2,cy-.55,L,1.1,.05,m.woodL,.72);B(cx-L/3,cy-.15,L*2/3,.3,.72,m.woodD);for(let i=0;i<n;i++){const xx=cx-L/2+(i+.5)*L/n-.22;B(xx,cy-1.05,.45,.45,.46,m.fab2);B(xx,cy+.6,.45,.45,.46,m.fab2);}B(cx-L/2-.55,cy-.22,.45,.45,.46,m.fab2);B(cx+L/2+.1,cy-.22,.45,.45,.46,m.fab2);B(cx-L/2+.2,cy-.05,L-.4,.1,.05,bulbMat,1.75,false);}
    B(x0+.15,y0+.4,.42,Math.min(2,D-.8),.8,m.woodD);}
  function counters(z,sides,island){const[x0,x1,y0,y1]=z.r,cm=M(0xE9E4DC,.6);
    sides.forEach(s=>{if(s==='B'){B(x0+.15,y1-.72,x1-x0-.3,.6,.88,cm);B(x0+.13,y1-.74,x1-x0-.26,.62,.04,m.stone,.88);}
      if(s==='R'){B(x1-.72,y0+.15,.6,y1-y0-.9,.88,cm);B(x1-.74,y0+.13,.62,y1-y0-.86,.04,m.stone,.88);}
      if(s==='L'){B(x0+.12,y0+.15,.6,y1-y0-.9,.88,cm);B(x0+.1,y0+.13,.62,y1-y0-.86,.04,m.stone,.88);}});
    if(island&&(x1-x0)*(y1-y0)>18){const cx=(x0+x1)/2-.4,cy=(y0+y1)/2-.4;B(cx-1,cy-.55,2,1.1,.88,m.woodD);B(cx-1.05,cy-.6,2.1,1.2,.05,m.stone,.88);[-.6,0,.6].forEach(d=>C(cx+d,cy-.95,.19,.65,m.woodL));B(cx-.4,cy-.25,.8,.5,.012,m.black,.93);}}
  function bath(z){const[x0,x1,y0,y1]=z.r,W=x1-x0,D=y1-y0,big=W*D>8;
    const vw=Math.min(1.4,W-.6);B(x0+.3,y0+.12,vw,.46,.82,m.woodD);B(x0+.28,y0+.1,vw+.04,.5,.04,m.stone,.82);C(x0+.3+vw/2,y0+.35,.17,.04,m.san,.86);
    B(x0+.12,y1-.75,.2,.42,.78,m.san);B(x0+.3,y1-.72,.48,.36,.4,m.san);
    if(big){B(x1-.85,y0+(D-1.75)/2,.75,1.75,.55,m.san);B(x1-.8,y0+(D-1.75)/2+.05,.65,1.65,.02,M(0xBFD9E4,.1),.55);}
    else{B(x1-.95,y1-.95,.85,.85,.03,m.stone,.01);B(x1-.98,y1-.98,.04,.92,2,m.glass,0,false);}}
  function wc(z){const[x0,x1,y0,y1]=z.r;B(x0+.12,y0+.3,.2,.42,.78,m.san);B(x0+.3,y0+.33,.48,.36,.4,m.san);const vw=Math.min(1,x1-x0-1);if(vw>.4){B(x1-vw-.15,y1-.55,vw,.42,.82,m.woodD);C(x1-vw/2-.15,y1-.34,.15,.04,m.san,.86);}}
  function wardrobes(z){const[x0,x1,y0,y1]=z.r,W=x1-x0,D=y1-y0;if(W>=D){B(x0+.1,y0+.1,W-.2,.6,2.1,m.woodL);if(D>1.8)B(x0+.1,y1-.7,W-.2,.6,2.1,m.woodL);}else{B(x0+.1,y0+.1,.6,D-.2,2.1,m.woodL);if(W>1.8)B(x1-.7,y0+.1,.6,D-.2,2.1,m.woodL);}
    if(W>2.4&&D>2.4)B((x0+x1)/2-.5,(y0+y1)/2-.4,1,.8,.85,m.stone);}
  function stair(z){const[x0,x1,y0,y1]=z.r,W=x1-x0,D=y1-y0,fw=Math.min(1.1,W/3),n=12,sd=(D-1.4)/n;
    for(let i=0;i<n;i++){B(x0+.15,y1-.2-(i+1)*sd,fw,sd,.17*(i+1),m.stone);B(x1-.15-fw,y0+1.2+i*sd,fw,sd,2.04+.17*(i+1)-2.04,m.stone);}
    B(x0+.15,y0+.2,W-.3,1.0,2.04,m.stone);B(x0+.2+fw,y0+1.3,W-.4-2*fw,D-1.6,2.3,M(0x8A8F94,.6,.3));}
  function car(x,y,col){const cm=M(col,.25,.6);B(x,y,4.5,1.85,.62,cm,.2);B(x+1.1,y+.12,2.3,1.6,.5,M(0x1C2430,.1,.5),.82);}
  function furnish(z){const[x0,x1,y0,y1]=z.r,W=x1-x0,D=y1-y0,cx=(x0+x1)/2,cy=(y0+y1)/2;
    switch(z.type){
      case'bedroom':bed(z);break;case'maid':bed(z,true);B(x1-.7,y0+.1,.6,Math.min(1.6,D-.3),2.1,m.woodL);break;
      case'living':case'seating':lounge(z,false);break;case'family':lounge(z,true);break;
      case'dining':dining(z);break;
      case'kitchen':counters(z,['B','R'],true);break;case'kitchen2':counters(z,['B','L'],false);break;
      case'laundry':counters(z,[W>D?'B':'R'],false);B(W>D?x0+.3:x1-.7,W>D?y1-.7:y0+.3,.6,.6,.85,m.white);break;
      case'pantry':wardrobes(z);break;case'dress':case'store':wardrobes(z);break;
      case'bath':bath(z);break;case'wc':wc(z);break;case'stair':stair(z);break;
      case'garage':if(D>W){car(cx-.95,y0+1,0xEDEDEA);}else{car(x0+.6,cy-2.1,0xEDEDEA);car(x0+.6,cy+.3,0x2A2E33);}break;
      case'lobby':case'entry':rug(W>D?x0+.6:cx-.45,W>D?cy-.45:y0+.6,W>D?W-1.2:.9,W>D?.9:D-1.2,m.rugC);if(W>2.5)plant(x0+.45,y0+.45,.8);break;
      case'gym':B(x0+.4,y0+.4,W-.8,D*.45,.02,m.black,.01,false);B(x0+.5,y1-2.3,.8,1.9,.35,m.black);B(x0+.6,y1-2.2,.6,1.5,.02,M(0x3A3A3A,.6),.36);B(x1-1.3,y0+.6,.5,1.3,.45,m.black);C(x1-.6,y1-.8,.2,.9,m.steel);break;
      case'play':C(cx,cy,Math.min(W,D)*.32,.015,m.rugA,.012,40);[[x0+.6,y0+.6,0xBF6C2D],[x0+1.4,y0+.55,0x10418C],[x1-.7,y1-.7,0x8FB07A]].forEach(([a,b,c])=>Sph(a,b,.38,M(c,.9),.3,.7));B(x1-.55,y0+.2,.45,Math.min(2.4,D-.4),1.1,m.woodL);break;
      case'coffee':B(x0+.1,y0+.15,.6,D-.3,.9,m.woodD);B(x0+.08,y0+.13,.64,D-.26,.04,m.stone,.9);C(cx+.3,cy,.4,.75,m.woodL);[[-0.55,0],[1.15,0]].forEach(([a,b])=>C(cx+a,cy+b,.22,.46,m.fab2));break;
      case'terrace':case'balcony':{const n=Math.max(1,Math.floor(Math.max(W,D)/2.2));for(let i=0;i<n;i++){const t=(i+.5)/n;const px=W>=D?x0+t*W:cx,py=W>=D?cy:y0+t*D;B(px-.35,py-.35,.7,.7,.4,M(0xE6DED2,.9));}plant(x0+.4,y0+.4,1);plant(x1-.4,y1-.4,1.1);break;}
    }}

  Object.keys(PLAN).forEach(buildFloor);

  // selection outline
  const outline=new THREE.Group();S.add(outline);const olMat=new THREE.MeshBasicMaterial({color:0xBF6C2D});
  function drawOutline(z){outline.clear();const[x,y,w,h]=z.rect,t=.07;
    [[x,y,w,t],[x,y+h-t,w,t],[x,y,t,h],[x+w-t,y,t,h]].forEach(([a,b,c,d])=>{const o=new THREE.Mesh(new THREE.BoxGeometry(c,.03,d),olMat);o.position.set(WX(a+c/2),.035,WZ(b+d/2));outline.add(o);});}

  // camera
  let yaw=0;const pitch=62*Math.PI/180;
  const pc=new THREE.PerspectiveCamera(70,1,.05,120);let room=null,ry=0,rp=-.06,ceil=null;
  const ceilMat=new THREE.MeshStandardMaterial({color:0xF7F4EF,roughness:.95,side:THREE.DoubleSide});
  const rLight=new THREE.PointLight(0xFFE2BF,0,10,2);S.add(rLight);
  function fit(){const w=box.clientWidth,h=box.clientHeight;R.setSize(w,h,false);if(post)post.setSize(w,h);const a=w/h;pc.aspect=a;pc.updateProjectionMatrix();const hh=Math.max(9.2,12.9/a)*1.02;cam.left=-hh*a;cam.right=hh*a;cam.top=hh;cam.bottom=-hh;cam.updateProjectionMatrix();}
  function place(){const D=50;cam.position.set(Math.sin(yaw)*Math.cos(pitch)*D,Math.sin(pitch)*D,Math.cos(yaw)*Math.cos(pitch)*D);cam.lookAt(0,.4,.3);}
  let post=null;new ResizeObserver(fit).observe(box);fit();place();post=makePost(R,S,cam);fit();
  // ---- standing in a room: eye height 1.55 m, ceiling raised to 2.9 m, drag to look ----
  const bar=document.getElementById('roomBar'),fadeEl=document.getElementById('rfade');
  const ROOM_K=2.9/2.3;
  const setTall=k=>tall.forEach(o=>{o.scale.y=k;o.position.y=o.userData.y0*k;});
  const aim=()=>{rp=Math.max(-.75,Math.min(.6,rp));const t=pc.position;pc.lookAt(t.x+Math.sin(ry)*Math.cos(rp),t.y+Math.sin(rp),t.z-Math.cos(ry)*Math.cos(rp));};
  function fade(){if(reduce)return;fadeEl.style.transition='none';fadeEl.style.opacity='1';void fadeEl.offsetWidth;fadeEl.style.transition='opacity .45s ease-out';fadeEl.style.opacity='0';}
  function enterRoom(id){const z=ZONES[id];if(z.floor!==curFloor)return;room=id;
    const[x0,x1,y0,y1]=z.r,cx=(x0+x1)/2,cy=(y0+y1)/2,sd=choices[id+':feat']?featSide(z):z.featDefault||'top';
    ry={top:0,right:Math.PI/2,bottom:Math.PI,left:-Math.PI/2}[sd];rp=-.06;
    const depth=sd==='top'||sd==='bottom'?y1-y0:x1-x0,off=Math.max(0,Math.min(depth*.32,depth/2-.45));
    const px=sd==='left'?cx+off:sd==='right'?cx-off:cx,py=sd==='top'?cy+off:sd==='bottom'?cy-off:cy;
    pc.position.set(WX(px),1.55,WZ(py));pc.fov=70;pc.updateProjectionMatrix();aim();
    setTall(ROOM_K);if(ceil){ceil.parent.remove(ceil);ceil=null;}
    if(!OUTDOOR.has(z.type)){ceil=new THREE.Mesh(zoneShape(z),ceilMat);ceil.rotation.x=-Math.PI/2;ceil.position.y=2.9;floorsG[curFloor].add(ceil);}
    rLight.position.set(WX(cx),2.55,WZ(cy));outline.visible=false;
    box.classList.add('inroom');bar.hidden=false;bar.querySelector('b').textContent=z.name;canvas.setAttribute('aria-label',`Standing in the ${z.name.toLowerCase()}. Drag to look around.`);fade();}
  function exitRoom(){if(!room)return;room=null;setTall(1);if(ceil){ceil.parent.remove(ceil);ceil=null;}rLight.intensity=0;
    box.classList.remove('inroom');bar.hidden=true;canvas.setAttribute('aria-label','Rendered floor plan. Select a room to choose its finishes.');fade();}
  const turn=d=>{ry+=d;aim();};
  bar.addEventListener('click',e=>{const b=e.target.closest('[data-r]');if(!b)return;const r=b.dataset.r;if(r==='exit'){exitRoom();renderPanel();}else turn(r==='left'?-Math.PI/4:Math.PI/4);});
  winOn('keydown',e=>{if(!room)return;const w=document.getElementById('wiz');if(w&&!w.hidden)return;if(e.key==='Escape'){exitRoom();renderPanel();}
    else if(document.activeElement===canvas&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();turn(e.key==='ArrowLeft'?-.2:.2);}});
  canvas.addEventListener('wheel',e=>{if(!room)return;e.preventDefault();pc.fov=Math.max(35,Math.min(88,pc.fov+e.deltaY*.04));pc.updateProjectionMatrix();},{passive:false});
  canvas.addEventListener('dblclick',e=>{if(room)return;const z=pick(e);if(z){sel.zone=z;if(sel.surf==='floor'||!surfsOf(ZONES[z]).includes(sel.surf))sel.surf='floor';renderAll();enterRoom(z);renderPanel();}});

  // interaction
  const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();let down=null,moved=false,hover=null;
  function pick(e){const r=canvas.getBoundingClientRect();ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);ray.setFromCamera(ndc,cam);const h=ray.intersectObjects(floorsPick[curFloor],false)[0];return h?h.object.userData.zone:null;}
  canvas.addEventListener('pointerdown',e=>{down={x:e.clientX,y:e.clientY,yaw,ry,rp};moved=false;canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(down){const dx=e.clientX-down.x;if(Math.abs(dx)>5)moved=true;if(Math.abs(e.clientY-down.y)>5)moved=true;if(moved){if(room){ry=down.ry-dx*.005;rp=down.rp+(e.clientY-down.y)*.004;aim();}else{yaw=Math.max(-.5,Math.min(.5,down.yaw-dx*.004));place();}}}else if(!room){const z=pick(e);if(z!==hover){hover=z;canvas.style.cursor=z?'pointer':'default';}}});
  canvas.addEventListener('pointerup',e=>{if(down&&!moved&&!room){const z=pick(e);if(z){sel.zone=z;sel.surf='floor';renderAll();}}down=null;});
  canvas.addEventListener('pointerleave',()=>{hover=null;});

  function apply(){
    Object.keys(floorsG).forEach(f=>{floorsG[f].visible=f===curFloor;});
    Object.values(ZONES).forEach(z=>{
      const fk=choices[z.id+':floor'];const mt=z.floorMesh.material;
      if(fk){const T=tileTex(fk);if(mt.userData.key!==fk){mt.map=texFrom(T.canvas,1/T.bw,1/T.bh);mt.color.set(0xffffff);mt.roughness=TILES[fk].rough;mt.userData.key=fk;mt.needsUpdate=true;}}
      else if(mt.userData.key){mt.map=null;mt.color.set(0xD7D2C9);mt.roughness=.95;mt.userData.key=null;mt.needsUpdate=true;}
      if(z.clad){const wk=choices[z.id+':wall'];z.clad.forEach(o=>{o.visible=!!wk;if(wk&&o.material.userData.key!==wk){const T=tileTex(wk);o.material.map=texFrom(T.canvas,o.userData.len/T.bw,z.wall.vis/T.bh);o.material.roughness=TILES[wk].rough;o.material.userData.key=wk;o.material.needsUpdate=true;}});}
      if(z.paint){const hx=choices[z.id+':paint'];z.paint.forEach(o=>{o.visible=!!hx;});if(hx&&z.paintMat.userData.hex!==hx){z.paintMat.color.set(hx);z.paintMat.userData.hex=hx;}
        const ck=choices[z.id+':feat'],fs=featSide(z);SIDES.forEach(sd=>z.feat[sd].forEach(o=>{const on=!!ck&&sd===fs;o.visible=on;
          if(on&&o.material.userData.key!==ck){const T=tileTex(ck);o.material.map=texFrom(T.canvas,o.userData.len/T.bw,2.9/T.bh);o.material.color.set(0xffffff);o.material.roughness=TILES[ck].rough;o.material.userData.key=ck;o.material.needsUpdate=true;}}));}
      const L=labs[z.id];L.hidden=z.floor!==curFloor;L.classList.toggle('has',surfsOf(z).some(s=>choices[z.id+':'+s]));L.classList.toggle('on',z.id===sel.zone);
    });
    const sz=ZONES[sel.zone];
    if(room&&(sz.floor!==curFloor))exitRoom();else if(room&&sel.zone!==room)enterRoom(sel.zone);
    if(sz.floor===curFloor&&!room){outline.visible=true;drawOutline(sz);}else outline.visible=false;
  }

  let mode='day';const LM={day:{hI:.9,sI:1.55,exp:1.0,pool:.16,pl:0,sky:0xFFFFFF,gnd:0xC9BBA6,sun:0xFFF0DC},eve:{hI:.22,sI:.18,exp:1.3,pool:1,pl:1.3,sky:0x7D8DB0,gnd:0x2A2420,sun:0x9DB3E0}};
  const cur={hI:.9,sI:1.55,exp:1,pool:.16,pl:0};const tc=new THREE.Color();
  let running=true;new IntersectionObserver(es=>{running=es[0].isIntersecting;}).observe(box);
  const v=new THREE.Vector3();
  function frame(){requestAnimationFrame(frame);if(!running)return;
    const t=LM[mode],k=reduce?1:.08;['hI','sI','exp','pool','pl'].forEach(n=>cur[n]+=(t[n]-cur[n])*k);
    hemi.intensity=cur.hI*LUX;sun.intensity=cur.sI*LUX;S.environmentIntensity=cur.hI*.45;hemi.color.lerp(tc.set(t.sky),k);hemi.groundColor.lerp(tc.set(t.gnd),k);sun.color.lerp(tc.set(t.sun),k);R.toneMappingExposure=cur.exp;
    pools[curFloor].forEach(p=>p.material.opacity=p.userData.s*cur.pool*.9);Object.keys(lights).forEach(f=>lights[f].forEach(l=>l.intensity=f===curFloor?cur.pl*LUX:0));
    Object.values(ZONES).forEach(z=>{if(z.floor!==curFloor)return;const tg=room?0:z.id===sel.zone?.12:z.id===hover?.08:0;z.ov.material.opacity+=(tg-z.ov.material.opacity)*.25;z.ov.material.color.set(z.id===sel.zone?0xBF6C2D:0x10418C);});
    rLight.intensity=room?(.55+cur.pl*.9)*LUX:0;
    if(post)post.render(room?pc:cam);else R.render(S,room?pc:cam);if(room)return;
    const w=box.clientWidth,h=box.clientHeight;
    Object.values(ZONES).forEach(z=>{if(z.floor!==curFloor)return;const[x0,x1,y0,y1]=z.r;v.set(WX((x0+x1)/2),.9,WZ((y0+y1)/2)).project(cam);const d=labs[z.id];d.hidden=!(z.id===sel.zone||z.id===hover);if(d.hidden)return;d.style.left=((v.x+1)/2*w)+'px';d.style.top=((1-v.y)/2*h)+'px';});
  }
  requestAnimationFrame(frame);
  document.getElementById('planLight').addEventListener('click',e=>{const b=e.target.closest('button[data-m]');if(!b)return;mode=b.dataset.m;box.classList.toggle('eve',mode==='eve');document.querySelectorAll('#planLight button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});
  return {apply,enterRoom,exitRoom,inRoom:()=>room,setHover:id=>{hover=id;},dispose:()=>{try{if(post)post.dispose();envRT.dispose();R.dispose();R.forceContextLoss();}catch(e){}}};
}
const plan=true?buildPlan():null;
if(!true)document.getElementById('stagebox').classList.add('no-gl');

/* ---- panel + list ---- */
function setFloor(f){curFloor=f;document.querySelectorAll('#floors button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===f)));document.getElementById('planTitle').textContent=`${PLAN[f].name}, level ${PLAN[f].level}`;}
let PHOTO=null,hexErr=false,photoErr=false;
const cap=w=>w[0].toUpperCase()+w.slice(1);
function paintHTML(z){const cur=choices[z.id+':paint'],fl=choices[z.id+':floor'];
  return `<div class="mk"><div class="frow"><span class="fl">Colours</span><div class="pswatch">${PAINTS.map(([n,h])=>`<button type="button" class="psw" data-hex="${h}" aria-pressed="${cur===h}"><i style="background:${h}"></i><span>${n}</span></button>`).join('')}</div></div>
    <div class="frow"><label class="fl" for="paintHex">Hex code</label><div class="hexrow"><input type="color" id="paintPick" value="${(cur||'#D9C7A7').toLowerCase()}" aria-label="Colour picker"><input id="paintHex" value="${cur||''}" placeholder="#D9C7A7" spellcheck="false" autocomplete="off" maxlength="7"${hexErr?' aria-invalid="true" aria-describedby="hexErr"':''}></div>${hexErr?'<p class="ferr" id="hexErr">Use six hex digits, for example #D9C7A7.</p>':''}</div>
    <div class="frow"><span class="fl">Match from a photo</span><label class="photo"><input type="file" id="paintPhoto" accept="image/*">${PHOTO?`<img src="${PHOTO.url}" alt="Your paint sample">`:'<span class="ph-ic" aria-hidden="true"></span>'}<span><b>${PHOTO?'Try another photo':'Upload a photo of the sample'}</b><small>${PHOTO?`Read as ${PHOTO.hex}, closest preset ${nearest(PHOTO.hex)[0].toLowerCase()}. Close, not exact.`:'A fan deck card or a digital swatch. We average the centre of the image.'}</small></span></label>${photoErr?'<p class="ferr">That file could not be read as an image. Try a JPG or PNG.</p>':''}</div>
    ${fl?`<div class="pair"><img src="${tileTex(fl).url}" alt=""><span>The floor here is ${TILES[fl].name}. Step into the room to see them together.</span></div>`:''}</div>`;}
function sideHTML(z){const fs=featSide(z);
  return `<div class="frow sidepick"><span class="fl">Which wall</span><div class="chips">${SIDES.filter(s=>z.sideLen[s]>.5).map(s=>`<button type="button" class="chip2" data-side="${s}" aria-pressed="${s===fs}">${SIDE_LAB[s]}, ${one(z.sideLen[s])} m</button>`).join('')}</div><p class="note">Sides as they sit on the plan. Doorways and open links are left out.</p></div>`;}
function renderPanel(){
  const z=ZONES[sel.zone],grp=z.group;
  const total=grp.zones.reduce((s,q)=>s+floorArea(q),0);
  document.getElementById('pMeta').textContent=(grp.zones.length>1?`${one(total)} m² across ${grp.zones.length} areas`:`${one(total)} m² floor`)+`, ${PLAN[z.floor].name.toLowerCase()}`;
  document.getElementById('pName').textContent=grp.name;
  const si=document.getElementById('stepIn');if(si){si.hidden=!plan;const inside=plan&&plan.inRoom()===z.id;si.querySelector('span').textContent=inside?'Back to plan':`Stand in the ${z.name.toLowerCase()}`;si.setAttribute('aria-pressed',String(!!inside));}
  const zs=document.getElementById('zones');zs.hidden=grp.zones.length<2;
  zs.innerHTML=grp.zones.map(q=>{const done=surfsOf(q).some(s=>choices[q.id+':'+s]);return`<button type="button" class="zone" data-z="${q.id}" aria-pressed="${q.id===sel.zone}">${done?'<i class="tick"></i>':''}${q.name}<small>${one(floorArea(q))} m²</small></button>`;}).join('');
  const surfs=surfsOf(z);if(!surfs.includes(sel.surf))sel.surf='floor';
  document.getElementById('surfaces').innerHTML=surfs.map(s=>{const v=choices[z.id+':'+s];return`<button type="button" class="surf" role="tab" data-s="${s}" aria-selected="${s===sel.surf}">${v?(s==='paint'?`<i class="pdot" style="background:${v}"></i>`:'<i class="tick"></i>'):''}${surfLabel(z,s)}<span style="color:var(--ink-3);font-size:12px">${one(surfArea(z,s))} m²</span></button>`;}).join('');
  const cur=choices[z.id+':'+sel.surf],c=calc(z,sel.surf);
  const label=sel.surf==='feat'?`${z.name} feature wall (${SIDE_LAB[featSide(z)].toLowerCase()})`:`${z.name} ${surfLabel(z,sel.surf).toLowerCase()}`;
  const det=document.getElementById('detail');
  if(sel.surf==='paint'){
    document.getElementById('market').innerHTML=paintHTML(z);
    det.innerHTML=cur?`<div class="detail"><div class="lead"><span><i class="pdot big" style="background:${cur}"></i>${paintName(cur)}, ${cur}</span><b>${bd0(c.tot)}</b></div>
      <div class="facts"><div><span>Wall area</span><b>${one(c.a)} m²</b></div><div><span>Paint, two coats</span><b>${c.L} L</b></div><div><span>Coverage</span><b>${PAINT_COVER} m² per litre</b></div><div><span>About per litre</span><b>BD ${bd3(PAINT_RATE)}</b></div></div>
      <div class="dfoot"><p class="note">${PAINT_H} m ceilings, less about 12% for doors and windows${choices[z.id+':feat']?' and the feature wall':''}. Screens shift colour, so confirm with a painted sample.</p><button type="button" class="clear" data-act="remove">Remove</button></div></div>`
      :`<div class="empty">Pick a colour, type a hex code or match one from a photo. Wall area and litres appear here.</div>`;
  }else{
    const t=sel.surf==='floor'?'floor':sel.surf==='wall'?'wall':'clad';
    document.getElementById('market').innerHTML=(sel.surf==='feat'?sideHTML(z):'')+marketHTML(z,t,cur);
    const U=c.T?unitOf(c.T):'';
    det.innerHTML=cur?`<div class="detail"><div class="lead"><span>${c.T.name}</span><b>${tbc(c.T)?'Price TBC':bd0(c.tot)}</b></div>
    <dl class="specs"><dt>Material</dt><dd>${c.T.mat}, ${c.T.finish.toLowerCase()}</dd><dt>Size</dt><dd>${c.T.size}, ${c.T.thick} mm thick</dd><dt>Origin</dt><dd>${c.T.origin}</dd>${c.T.kind==='marble'?`<dt>Veining</dt><dd>${VEIN[c.T.vein]}</dd>`:''}${c.T.anti?'<dt>Slip rating</dt><dd>R11, suits wet and outdoor floors</dd>':''}</dl>
    <div class="facts"><div><span>Area</span><b>${one(c.a)} m²</b></div><div><span>With ${Math.round(waste*100)}% for cuts</span><b>${one(c.need)} m²</b></div><div><span>${U==='m²'?'To order':cap(U)}</span><b>${noSize(c.T)&&U!=='m²'?'Once the size is confirmed':c.n.toLocaleString('en-US')+(U==='m²'?' m²':'')}</b></div><div><span>About per ${U==='panels'?'panel':U==='m²'?'m²':'tile'}</span><b>${tbc(c.T)?'To confirm':'BD '+bd3(c.pt)}</b></div></div>
    <div class="dfoot"><p class="note">For the ${label.toLowerCase()}. Estimate until the supplier confirms.</p><button type="button" class="clear" data-act="remove">Remove</button></div></div>`
    :`<div class="empty">${sel.surf==='feat'?`Pick the wall, then a cladding for the ${label.toLowerCase()}. Area, panel count and an estimate appear here.`:`Pick a tile for the ${label.toLowerCase()}. Area, tile count and an estimate appear here.`}</div>`;
  }
  let n=0,tot=0,sum=0;grp.zones.forEach(q=>surfsOf(q).forEach(s=>{const k=calc(q,s);if(s!=='feat')n++;if(k.done){sum++;tot+=k.tot;}}));
  document.getElementById('roomsum').innerHTML=`<span>${grp.name}: ${sum} of ${n} surfaces chosen</span><b>${sum?bd0(tot):'—'}</b>`;
}
function renderList(){
  let all=0,feats=0,tot=0;const groups=Object.values(GROUPS).map(g=>{const items=[];g.zones.forEach(z=>surfsOf(z).forEach(s=>{const c=calc(z,s);if(c.done){if(s==='feat')feats++;else all++;tot+=c.tot;items.push({z,s,c,key:choices[z.id+':'+s]});}}));return{g,items};}).filter(x=>x.items.length);
  const what=i=>i.s==='feat'?`feature wall, ${SIDE_LAB[featSide(i.z)].toLowerCase()}`:surfLabel(i.z,i.s).toLowerCase();
  document.getElementById('list').innerHTML=groups.length?groups.map(x=>`<div class="grp"><h4>${x.g.name} <span style="font-family:var(--body);font-size:12.5px;color:var(--ink-3)">${PLAN[x.g.floor].name}</span></h4>${x.items.map(i=>`<div class="item" role="button" tabindex="0" data-z="${i.z.id}" data-s="${i.s}">${i.s==='paint'?`<i class="psq" style="background:${i.key}"></i>`:`<img src="${tileTex(i.key).url}" alt="">`}<div class="a">${x.g.zones.length>1?i.z.name+', ':''}${what(i)}<small>${i.s==='paint'?`${paintName(i.key)}, ${i.key}`:`${i.c.T.name}, ${i.c.T.size}`}</small></div><div class="q">${i.s==='paint'?`${one(i.c.a)} m², ${i.c.L} L`:`${one(i.c.need)} m², ${noSize(i.c.T)&&unitOf(i.c.T)!=='m²'?'size to confirm':i.c.n.toLocaleString('en-US')+' '+(unitOf(i.c.T)==='m²'?'m² to order':unitOf(i.c.T))}`}</div><div class="v">${tbc(i.c.T)?'Price TBC':bd0(i.c.tot)}</div></div>`).join('')}</div>`).join('')
    :`<div class="s-empty">Nothing chosen yet. The living room is open beside the plan: pick its floor tile to start.</div>`;
  document.getElementById('sCount').textContent=`${all} of ${SURF_TOTAL} surfaces chosen across ${Object.keys(PLAN).length} floor${Object.keys(PLAN).length>1?'s':''}${feats?`, plus ${feats} feature wall${feats>1?'s':''}`:''}`;
  document.getElementById('sTotal').textContent=bd0(tot);
  document.getElementById('sendBtn').disabled=!(all+feats);
  document.getElementById('hint').hidden=all+feats>0;
}
function renderAll(){setFloor(ZONES[sel.zone].floor===curFloor?curFloor:ZONES[sel.zone].floor);if(plan)plan.apply();renderPanel();renderList();renderPills();}
document.getElementById('floors').addEventListener('click',e=>{const b=e.target.closest('button[data-f]');if(!b)return;curFloor=b.dataset.f;const first=Object.values(ZONES).find(z=>z.floor===curFloor&&!['stair','lobby','entry'].includes(z.type))??Object.values(ZONES).find(z=>z.floor===curFloor);sel.zone=first.id;sel.surf='floor';renderAll();});
document.getElementById('zones').addEventListener('click',e=>{const b=e.target.closest('[data-z]');if(b){sel.zone=b.dataset.z;sel.surf='floor';renderAll();}});
document.getElementById('surfaces').addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(b){sel.surf=b.dataset.s;renderAll();}});
/* ---- catalogue: colour and material up front, the rest under advanced filters ---- */
let MQ='',MQIDS=null,MQBUSY=false;
function runSearch(){const q=((document.getElementById('mkq')||{}).value||'').trim();if(!q){MQ='';MQIDS=null;renderAll();return;}
  MQ=q;MQBUSY=true;renderAll();const t=sel.surf==='floor'?'floor':sel.surf==='wall'?'wall':'clad';
  Promise.resolve(H.searchTiles(q,t)).then(r=>{if(!alive)return;Object.assign(D.images||(D.images={}),r.images||{});addTiles(r.rows||[]);MQIDS=new Set((r.rows||[]).map(x=>x[0]));MQBUSY=false;FLT.all=false;renderAll();})
    .catch(()=>{if(!alive)return;MQIDS=new Set();MQBUSY=false;renderAll();});}
const searchHTML=()=>H.searchTiles?`<div class="frow"><span class="fl">Search ${D.marketTotal>Object.keys(TILES).length?`all ${D.marketTotal.toLocaleString('en-US')} marketplace products`:'the marketplace'}</span><div class="msearch"><input type="search" id="mkq" value="${esc(MQ)}" placeholder="Name, colour, supplier or code" aria-label="Search the marketplace"><button type="button" class="chip2" data-act="search">${MQBUSY?'Searching…':'Search'}</button>${MQIDS?'<button type="button" class="clear" data-act="unsearch">Clear search</button>':''}</div>${MQIDS&&!MQBUSY?`<span class="fl">${MQIDS.size?`${MQIDS.size} found for “${esc(MQ)}”`:`Nothing found for “${esc(MQ)}”`}</span>`:''}</div>`:'';
function eligible(z,t){return Object.values(TILES).filter(T=>(!MQIDS||MQIDS.has(T.id))&&T.uses.includes(t)&&(!(t==='floor'&&OUTDOOR.has(z.type))||T.uses.includes('outdoor')));}
function filtered(list){let L=list.filter(T=>(!FLT.color||T.color===FLT.color)&&(!FLT.mat||T.mat===FLT.mat)&&(!FLT.finish||T.finish===FLT.finish)&&(FLT.vein===null||T.vein===FLT.vein)&&(!FLT.origin||T.origin===FLT.origin)&&(!FLT.thick||T.thick===FLT.thick)&&(!FLT.maxPrice||T.rate<=FLT.maxPrice)&&(!FLT.anti||T.anti));
  const s={price:(a,b)=>a.rate-b.rate,'price-desc':(a,b)=>b.rate-a.rate,name:(a,b)=>a.name.localeCompare(b.name)}[FLT.sort];return L.sort(s);}
const uniq=a=>[...new Set(a)];
const chip=(f,v,label,on)=>`<button type="button" class="chip2" data-f="${f}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
function marketHTML(z,t,cur){
  const base=eligible(z,t),list=filtered(base),wetFloor=t==='floor'&&WET.has(z.type);
  if(wetFloor&&FLT.sort==='price')list.sort((a,b)=>(b.anti-a.anti)||(a.rate-b.rate));
  const advN=['finish','origin','thick','maxPrice'].filter(k=>FLT[k]).length+(FLT.vein!==null?1:0)+(FLT.anti?1:0);
  const any=advN||FLT.color||FLT.mat;
  const colors=uniq(base.map(T=>T.color)),mats=uniq(base.map(T=>T.mat));
  const shown=FLT.all?list:list.slice(0,6);
  let h=`<div class="mk">${searchHTML()}<div class="frow"><span class="fl">Colour</span><div class="colors">${colors.map(c=>`<button type="button" class="cdot" data-f="color" data-v="${c}" aria-pressed="${FLT.color===c}" title="${c}" style="background:${COLORS[c]}"><span class="sr">${c}</span></button>`).join('')}</div></div>
    <div class="frow"><span class="fl">Material</span><div class="chips">${mats.map(mt=>chip('mat',mt,mt,FLT.mat===mt)).join('')}</div></div>
    <div class="mrow"><button type="button" class="advbtn" data-act="adv" aria-expanded="${FLT.adv}">${FLT.adv?'Hide':'Show'} advanced filters${advN?` (${advN} on)`:''}</button>${any?'<button type="button" class="clear" data-act="clear">Clear filters</button>':''}</div>`;
  if(FLT.adv){const opt=(k,vals,lab=v=>v)=>vals.map(v=>chip(k,v,lab(v),FLT[k]===v)).join('');
    const veins=uniq(base.filter(T=>T.kind==='marble').map(T=>T.vein)).sort();
    h+=`<div class="adv">
      <div><div class="lab2">Finish</div><div class="chips">${opt('finish',uniq(base.map(T=>T.finish)))}</div></div>
      ${veins.length?`<div><div class="lab2">Veining</div><div class="chips">${veins.map(v=>chip('vein',v,VEIN[v],FLT.vein===v)).join('')}</div></div>`:''}
      <div><div class="lab2">Origin</div><div class="chips">${opt('origin',uniq(base.map(T=>T.origin)).sort())}</div></div>
      <div><div class="lab2">Thickness</div><div class="chips">${opt('thick',uniq(base.map(T=>T.thick)).sort((a,b)=>a-b),v=>v+' mm')}</div></div>
      <div><div class="lab2">Price per m²</div><div class="chips">${opt('maxPrice',[15,25,40],v=>'Up to BD '+v)}</div></div>
      ${base.some(T=>T.anti)?`<div><div class="chips">${chip('anti','1','Anti-slip only',FLT.anti)}</div></div>`:''}
    </div>`;}
  h+=`<div class="meta"><span>${list.length} of ${base.length} ${t==='clad'?'cladding finishes':(t==='wall'?'wall':OUTDOOR.has(z.type)?'outdoor':'floor')+' tiles'}${wetFloor?', anti-slip first':''}</span><label>Sort <select id="sortSel"><option value="price"${FLT.sort==='price'?' selected':''}>Price, low to high</option><option value="price-desc"${FLT.sort==='price-desc'?' selected':''}>Price, high to low</option><option value="name"${FLT.sort==='name'?' selected':''}>Name</option></select></label></div>`;
  h+=list.length?`<div class="cards" role="radiogroup" aria-label="Tiles">${shown.map(T=>`<button type="button" class="pc" role="radio" aria-checked="${cur===T.id}" data-k="${T.id}"><img src="${tileTex(T.id).url}" alt=""><span class="b"><span class="n">${T.name}</span><span class="s">${T.mat}, ${T.size}</span><span class="pr">${T.ps==='tbc'?'Price TBC':'BD '+T.rate+' per m²'}</span><span class="tg">${T.anti?'Anti-slip R11':T.kind==='marble'&&T.vein>=2?VEIN[T.vein]+' veining':T.origin}</span></span></button>`).join('')}</div>`
    :`<div class="empty">No tiles match these filters. <button type="button" class="clear" data-act="clear">Clear filters</button></div>`;
  if(list.length>6&&!FLT.all)h+=`<button type="button" class="more" data-act="more">Show all ${list.length}</button>`;
  return h+'</div>';
}
const setPaint=h=>{choices[sel.zone+':paint']=h.toUpperCase();hexErr=false;renderAll();};
function readPhoto(f){photoErr=false;const rd=new FileReader();rd.onerror=()=>{photoErr=true;renderPanel();};rd.onload=()=>{const img=new Image();img.onerror=()=>{photoErr=true;renderPanel();};img.onload=()=>{
  const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),s=Math.min(img.width,img.height)*.5;x.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,64,64);
  const d=x.getImageData(0,0,64,64).data;let r=0,g=0,b=0;for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];}const n=d.length/4;
  const hex='#'+[r,g,b].map(v=>Math.round(v/n).toString(16).padStart(2,'0')).join('').toUpperCase();
  const t=document.createElement('canvas'),k=Math.min(1,160/Math.max(img.width,img.height));t.width=Math.round(img.width*k);t.height=Math.round(img.height*k);t.getContext('2d').drawImage(img,0,0,t.width,t.height);
  PHOTO={url:t.toDataURL('image/jpeg',.85),hex};setPaint(hex);};img.src=rd.result;};rd.readAsDataURL(f);}
document.getElementById('market').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='mkq'){e.preventDefault();runSearch();}});document.getElementById('market').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.act==='search'){runSearch();return;}if(b.dataset.act==='unsearch'){MQ='';MQIDS=null;FLT.all=false;renderAll();return;}
  if(b.dataset.hex){setPaint(b.dataset.hex);return;}
  if(b.dataset.side){choices[sel.zone+':featSide']=b.dataset.side;renderAll();return;}
  if(b.dataset.k){choices[sel.zone+':'+sel.surf]=b.dataset.k;renderAll();return;}
  if(b.dataset.f){const f=b.dataset.f;let v=b.dataset.v;if(f==='thick'||f==='maxPrice'||f==='vein')v=+v;if(f==='anti')FLT.anti=!FLT.anti;else FLT[f]=FLT[f]===v?(f==='vein'?null:null):v;FLT.all=false;renderAll();return;}
  const a=b.dataset.act;if(a==='adv')FLT.adv=!FLT.adv;if(a==='more')FLT.all=true;
  if(a==='clear'){Object.assign(FLT,{color:null,mat:null,finish:null,vein:null,origin:null,thick:null,maxPrice:null,anti:false,all:false});}
  renderAll();});
document.getElementById('market').addEventListener('change',e=>{const id=e.target.id;if(id==='sortSel'){FLT.sort=e.target.value;renderAll();}
  if(id==='paintPick')setPaint(e.target.value);
  if(id==='paintHex'){const v=e.target.value.trim().replace(/^#?/,'#');if(/^#[0-9a-f]{6}$/i.test(v))setPaint(v);else if(e.target.value.trim()){hexErr=true;renderPanel();document.getElementById('paintHex').focus();}}
  if(id==='paintPhoto'&&e.target.files[0])readPhoto(e.target.files[0]);});
document.getElementById('market').addEventListener('input',e=>{if(e.target.id==='paintPick'){choices[sel.zone+':paint']=e.target.value.toUpperCase();const h=document.getElementById('paintHex');if(h)h.value=e.target.value.toUpperCase();if(plan)plan.apply();}
  if(e.target.id==='paintHex'&&hexErr&&/^#?[0-9a-f]{6}$/i.test(e.target.value.trim())){hexErr=false;e.target.removeAttribute('aria-invalid');const m=document.getElementById('hexErr');if(m)m.remove();}});
document.getElementById('market').addEventListener('keydown',e=>{if(e.target.id==='paintHex'&&e.key==='Enter'){e.preventDefault();e.target.blur();}});
{const si=document.getElementById('stepIn');if(si)si.addEventListener('click',()=>{if(!plan)return;if(plan.inRoom()===sel.zone)plan.exitRoom();else{plan.enterRoom(sel.zone);document.getElementById('stagebox').scrollIntoView({behavior:reduce?'auto':'smooth',block:'nearest'});}renderPanel();});}
document.getElementById('detail').addEventListener('click',e=>{const b=e.target.closest('[data-act="remove"]');if(b){delete choices[sel.zone+':'+sel.surf];renderAll();}});
const pickItem=el=>{sel.zone=el.dataset.z;sel.surf=el.dataset.s;curFloor=ZONES[sel.zone].floor;renderAll();document.querySelector('.panel').scrollIntoView({behavior:reduce?'auto':'smooth',block:'nearest'});};
document.getElementById('list').addEventListener('click',e=>{const it=e.target.closest('.item');if(it)pickItem(it);});
document.getElementById('list').addEventListener('keydown',e=>{const it=e.target.closest('.item');if(it&&(e.key==='Enter'||e.key===' ')){e.preventDefault();pickItem(it);}});
document.getElementById('waste').addEventListener('click',e=>{const b=e.target.closest('button[data-w]');if(!b)return;waste=+b.dataset.w;H.saveWaste(waste);document.querySelectorAll('#waste button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));renderAll();});
document.getElementById('sendBtn').addEventListener('click',e=>{const btn=e.currentTarget;btn.disabled=true;btn.textContent='Sending…';H.requestQuote(quoteItems()).then(ok=>{btn.textContent=ok?'Sent to DesignEase sourcing':'Could not send. Try again';btn.disabled=!!ok;});});
/* ---- room pills: one per room or suite on the current floor ---- */
function renderPills(){const el=document.getElementById('pills');if(!el)return;const cg=ZONES[sel.zone].group;
  el.innerHTML=Object.values(GROUPS).filter(g=>g.floor===curFloor).map(g=>{const done=g.zones.some(z=>surfsOf(z).some(s=>choices[z.id+':'+s]));
    return`<button type="button" class="pill" data-g="${g.id}" aria-pressed="${g===cg}">${done?'<i class="tick"></i>':''}${g.name}</button>`;}).join('');}
{const el=document.getElementById('pills');if(el){
  el.addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(!b)return;const g=GROUPS[b.dataset.g];if(g!==ZONES[sel.zone].group){sel.zone=g.zones[0].id;sel.surf='floor';}renderAll();});
  el.addEventListener('pointerover',e=>{const b=e.target.closest('[data-g]');if(plan)plan.setHover(b?GROUPS[b.dataset.g].zones[0].id:null);});
  el.addEventListener('pointerleave',()=>{if(plan)plan.setHover(null);});}}

/* ---- bulk instructions: "paint all lobbies warm white, travertine floors" ---- */
const TYPEW=[[/\b(lobby|lobbies|halls?|hallways?|corridors?|landings?)\b/,['lobby']],[/\b(entry|entries|entrance|entrances|foyer)\b/,['entry']],[/\bcirculation\b/,['lobby','entry','stair']],
  [/\bbed ?rooms?\b/,['bedroom']],[/\bmaids?'? ?rooms?\b|\bmaids?\b/,['maid']],[/\bbath ?rooms?\b|\bbaths\b/,['bath','wc']],[/\b(wcs?|toilets?|powder rooms?)\b/,['wc']],
  [/\b(dress(ing)?( rooms?)?|closets?|walk-?ins?)\b/,['dress']],[/\bkitchens?\b/,['kitchen','kitchen2']],[/\bpantr(y|ies)\b/,['pantry']],[/\b(living|lounges?)\b/,['living']],
  [/\bfamily\b/,['family']],[/\b(majlis|seating|sitting)\b/,['seating']],[/\bdining\b/,['dining']],[/\bgym\b/,['gym']],[/\bplay ?rooms?\b/,['play']],[/\blaundr(y|ies)\b/,['laundry']],
  [/\b(stores?|storage)\b/,['store']],[/\bgarages?\b/,['garage']],[/\bstair(s|case|cases)?\b/,['stair']],[/\b(terraces?|balcon(y|ies)|outdoors?|outside)\b/,['terrace','balcony']],
  [/\bcoffee\b/,['coffee']],[/\bwet (rooms?|areas?)\b/,['bath','wc','laundry']]];
const ALLW=/\b(all rooms|every room|everywhere|whole house|entire house|all indoor|every area|all areas|throughout)\b/;
const FLW=[[/\b(mezz?anine|mezz)\b/,'M'],[/\b(ground|downstairs)\b/,'G'],[/\bfirst\b/,'F'],[/\b(second|top floor|upstairs)\b/,'S']];
const COLW={white:'Warm white',ivory:'Warm white',cream:'Warm white',beige:'Sand dune',sand:'Sand dune',grey:'Stone grey',gray:'Stone grey',blue:'Night blue',navy:'Night blue',green:'Sage',
  clay:'Clay',sage:'Sage',terracotta:'Terracotta',olive:'Olive'};
const STOP=new Set('the and all with for floor floors flooring wall walls paint painted painting colour color make set use put tile tiles room rooms every each area areas into them their this that please feature cladding clad accent tiled backsplash splashback finish finishes'.split(' '));
const surfKey=s=>s==='floor'?'floor':s==='wall'?'wall':'clad';
const NAMED=Object.values(ZONES).map(z=>z.name).concat(Object.values(GROUPS).map(g=>g.name)).filter((n,i,a)=>(/\s|\d/.test(n))&&a.indexOf(n)===i).sort((a,b)=>b.length-a.length);
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function bestTile(words,surf){let best=null,bs=0;Object.values(TILES).filter(T=>T.uses.includes(surfKey(surf))).forEach(T=>{const nm=T.name.toLowerCase().split(/[^a-z]+/),other=(T.mat+' '+T.color).toLowerCase().split(/[^a-z]+/);
  let s=0;words.forEach(w=>{if(nm.includes(w)||nm.some(n=>n.length>4&&(n.startsWith(w)||w.startsWith(n))))s+=2;else if(other.includes(w))s+=1;});if(s>bs){bs=s;best=T;}});return best;}
function paintValue(t){const hx=t.match(/#?\b([0-9a-f]{6})\b/i);if(hx)return'#'+hx[1].toUpperCase();
  const p=PAINTS.find(([n])=>t.includes(n.toLowerCase()));if(p)return p[1];
  for(const w in COLW)if(new RegExp('\\b'+w+'\\b').test(t))return PAINTS.find(p=>p[0]===COLW[w])[1];return null;}
function parseCmd(text){const out=[],bad=[];let last=null,pending=null;
  text.toLowerCase().replace(/[“”"]/g,'').split(/[,;.\n]+|\band then\b|\bthen\b|\band\b|\balso\b/).map(s=>s.trim()).filter(Boolean).forEach(cl=>{
    let t=' '+cl+' ',zs=null;const add=list=>{zs=(zs||[]).concat(list);};
    NAMED.forEach(n=>{const re=new RegExp('\\b'+reEsc(n.toLowerCase())+'\\b');if(re.test(t)){add(Object.values(ZONES).filter(z=>z.name===n||z.group.name===n));t=t.replace(re,' ');}});
    TYPEW.forEach(([re,types])=>{if(re.test(t)){add(Object.values(ZONES).filter(z=>types.includes(z.type)));t=t.replace(re,' ');}});
    if(ALLW.test(t)){add(Object.values(ZONES).filter(z=>!OUTDOOR.has(z.type)));t=t.replace(ALLW,' ');}
    const fls=FLW.filter(([re])=>re.test(t)).map(([,f])=>f);
    if(fls.length){FLW.forEach(([re])=>{t=t.replace(re,' ');});if(!zs)zs=(pending||last||Object.values(ZONES).filter(z=>!OUTDOOR.has(z.type)));zs=zs.filter(z=>fls.includes(z.floor));}
    if(zs&&pending)zs=pending.concat(zs);
    zs=zs?[...new Set(zs)]:null;
    const clear=/\b(remove|clear|reset|strip|delete|no)\b/.test(t);
    let surf=/feature wall|accent wall|cladding|\bclad\b/.test(cl)?'feat':/wall tiles?|backsplash|splashback|tiled walls?|walls? tiled/.test(cl)?'wall':null;
    const pv=paintValue(t),words=t.split(/[^a-z]+/).filter(w=>w.length>2&&!STOP.has(w));
    if(!surf)surf=/\bpaint|painted\b|colou?r/.test(cl)||(pv&&!bestTile(words,'floor'))?'paint':/\bfloor/.test(cl)?'floor':null;
    let value;if(clear)value=null;else if(surf==='paint')value=pv;else{const T=bestTile(words,surf||'floor');value=T?T.id:undefined;if(!surf&&T)surf='floor';}
    if(!surf&&value===undefined&&!clear){if(zs)pending=zs;else if(cl.length>2)bad.push(cl);return;}
    const tg=zs||last;if(!tg||!tg.length){bad.push(cl);return;}
    if(value===undefined){bad.push(cl);return;}
    out.push({zones:tg,surf:surf||'floor',value});last=tg;pending=null;});
  if(pending)bad.push('which finish for '+[...new Set(pending.map(z=>z.name.toLowerCase()))].slice(0,3).join(', '));
  return{acts:out,bad};}
const plural=(n,w)=>n+' '+w+(n===1?'':'s');
function applyActs(acts){const lines=[];
  acts.forEach(a=>{let n=0;const skip={};a.zones.forEach(z=>{
      if(!surfsOf(z).includes(a.surf)){const r=a.surf==='paint'||a.surf==='feat'?(OUTDOOR.has(z.type)?'outdoor':'tiled walls'):'no wall tiles there';skip[r]=(skip[r]||0)+1;return;}
      if(a.value&&a.surf!=='paint'&&!eligible(z,surfKey(a.surf)).some(T=>T.id===a.value)){skip['not rated for outdoors']=(skip['not rated for outdoors']||0)+1;return;}
      if(a.value===null)delete choices[z.id+':'+a.surf];else choices[z.id+':'+a.surf]=a.value;n++;});
    const what=a.value===null?`Cleared ${a.surf==='paint'?'paint':surfLabel(a.zones[0],a.surf).toLowerCase()}`:a.surf==='paint'?`Painted in ${paintName(a.value)==='Custom'?a.value:paintName(a.value)}`:`${TILES[a.value].name} on the ${a.surf==='feat'?'feature wall':a.surf==='wall'?'wall tiles':'floor'}`;
    const sk=Object.entries(skip).map(([r,k])=>`skipped ${k} (${r})`).join(', ');
    lines.push(`${what}: ${plural(n,'area')}${sk?', '+sk:''}.`);});
  return lines;}
let undoSnap=null,cmdBusy=false;
const cmdOut=document.getElementById('cmdOut'),cmdIn=document.getElementById('cmdIn');
function cmdSay(html,kind){cmdOut.hidden=false;cmdOut.className='cmd-out '+(kind||'');cmdOut.innerHTML=html;}
async function askClaude(text){const sample=H.claude;if(!sample)return null;
  const rooms=Object.values(ZONES).map(z=>`${z.id}|${z.name}|${z.type}|${PLAN[z.floor].name}|${surfsOf(z).join(',')}`).join('\n');
  const tiles=Object.values(TILES).map(T=>`${T.id}|${T.name}|${T.mat}|${T.color}|${T.uses.join(',')}`).join('\n');
  const prompt=`You turn an interior designer's instruction into finish selections for a house plan. Reply with JSON only.
Rooms (id|name|type|floor|surfaces it has):\n${rooms}
Surfaces: floor = floor tile, wall = wall tiles, paint = wall paint (hex colour), feat = feature wall cladding.
Products (id|name|material|colour|uses; floor needs "floor", wall needs "wall", feat needs "clad", outdoor floors need "outdoor"):\n${tiles}
Paint presets: ${PAINTS.map(p=>p.join(' ')).join(', ')}. Any other colour: give the closest hex.
Instruction: """${text}"""
Return {"actions":[{"rooms":["room ids"],"surface":"floor|wall|paint|feat","value":"product id, #hex for paint, or null to clear"}],"note":"one short sentence only if part of the instruction can't be done, else empty"}`;
  return sample.json(prompt,{modelTier:'quick'});}
async function runCmd(text){if(cmdBusy||!text.trim())return;
  const before=JSON.stringify(choices);let {acts,bad}=parseCmd(text),note='';
  if(!acts.length||bad.length){cmdBusy=true;cmdSay('<span class="spin" aria-hidden="true"></span>Reading the instruction…','busy');
    try{const r=await askClaude(text);if(r&&Array.isArray(r.actions)){
        acts=r.actions.map(a=>({zones:(a.rooms||[]).map(id=>ZONES[id]).filter(Boolean),surf:a.surface,value:a.value===null?null:a.surface==='paint'?(/^#?[0-9a-f]{6}$/i.test(a.value||'')?('#'+String(a.value).replace('#','').toUpperCase()):undefined):(TILES[a.value]?a.value:undefined)}))
          .filter(a=>a.zones.length&&['floor','wall','paint','feat'].includes(a.surf)&&a.value!==undefined);bad=[];note=r.note||'';}}
    catch(e){if(e&&e.code==='rate_limited')note='Too many requests just now. Try again in a minute.';}
    cmdBusy=false;}
  if(!acts.length){cmdSay(`Couldn't match that to rooms and finishes${bad.length?` (“${esc(bad[0])}”)`:''}. Try naming the rooms and the finish, for example “bedroom floors oak natural”.${note?' '+esc(note):''}`,'err');return;}
  undoSnap=before;const lines=applyActs(acts);
  if(!acts.some(a=>a.zones.some(z=>z.id===sel.zone))){const z=acts[0].zones.find(q=>surfsOf(q).includes(acts[0].surf))||acts[0].zones[0];sel.zone=z.id;}
  sel.surf=acts[acts.length-1].surf;if(!surfsOf(ZONES[sel.zone]).includes(sel.surf))sel.surf='floor';
  renderAll();
  cmdSay(`<ul>${lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>${bad.length?`<p>Not understood: “${esc(bad.join('”, “'))}”.</p>`:''}${note?`<p>${esc(note)}</p>`:''}<button type="button" class="clear" data-act="undo">Undo</button>`,'ok');
  cmdIn.value='';}
{const f=document.getElementById('cmd');f.addEventListener('focusin',()=>f.classList.add('open'));docOn('pointerdown',e=>{if(!f.contains(e.target))f.classList.remove('open');});}
document.getElementById('cmd').addEventListener('submit',e=>{e.preventDefault();runCmd(cmdIn.value);});
document.getElementById('cmd').addEventListener('click',e=>{const b=e.target.closest('[data-ex]');if(b){cmdIn.value=b.dataset.ex;cmdIn.focus();}});
cmdOut.addEventListener('click',e=>{if(e.target.closest('[data-act="undo"]')&&undoSnap){Object.keys(choices).forEach(k=>delete choices[k]);Object.assign(choices,JSON.parse(undoSnap));undoSnap=null;renderAll();cmdSay('Undone.','');}});
renderAll();
/* ================= phases and documents ================= */
const SRC={upload:['From your upload','ok'],ref:['Listed in permit','ref'],live:['Live in this project','ok'],example:['Example','ex'],pending:['Not yet','wait']};
const PROJ=D.site;
function docRow(d,i){const s=SRC[d.src];const open=d.facts||d.sheets||d.action||d.url;
  return `<li class="doc"><button type="button" class="drow" data-doc="${i}"${open?'':' disabled'}><span class="dic" aria-hidden="true">${d.src==='pending'?'':'PDF'}</span><span class="dtx"><b>${d.t}</b><small>${d.ref}</small></span><span class="dsrc ${s[1]}">${s[0]}</span></button>
    ${d.facts?`<dl class="dfacts" id="df${i}" hidden>${d.facts.map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`:''}${d.meta?`<p class="dmeta">${d.meta}</p>`:''}</li>`;}
function renderDocs(){document.getElementById('docList').innerHTML=PHASES.map((ph,p)=>{const ds=DOCS.map((d,i)=>[d,i]).filter(([d])=>d.p===p);if(!ds.length)return'';
  return `<section class="dgrp"><h4><span class="pnum">${p}</span>${ph.n}</h4><ul>${ds.map(([d,i])=>docRow(d,i)).join('')}</ul></section>`;}).join('');}
let curPhaseView=PROJ.phase;
function renderPhases(){
  document.getElementById('phaseRail').innerHTML=PHASES.map((ph,p)=>`<li><button type="button" class="ph ${p<PROJ.phase?'done':p===PROJ.phase?'now':'next'}" data-p="${p}" aria-pressed="${p===curPhaseView}"><span class="pnum">${p}</span><span>${ph.n}</span></button></li>`).join('');
  const p=curPhaseView,ph=PHASES[p],ds=DOCS.map((d,i)=>[d,i]).filter(([d])=>d.p===p);
  const state=p<PROJ.phase?'Gate passed':p===PROJ.phase?'In progress':'Ahead';
  document.getElementById('phasePanel').innerHTML=`<div class="pp-head"><div><span class="pstate ${p<PROJ.phase?'done':p===PROJ.phase?'now':'next'}">${state}</span><h3>${p}. ${ph.n}</h3><p>${ph.d}</p></div>${p===3?'<button type="button" class="btn ghostb" data-go="finishes">Open finish selections</button>':''}</div>
    <ul class="pp-docs">${ds.map(([d,i])=>docRow(d,i)).join('')||'<li class="dmeta">No documents for this phase yet.</li>'}</ul>`;
}
document.getElementById('phaseRail').addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(b){curPhaseView=+b.dataset.p;renderPhases();}});
function onDocClick(e){const g=e.target.closest('[data-go]');if(g){closeDrawer();document.getElementById('fin-h').scrollIntoView({behavior:reduce?'auto':'smooth'});return;}
  const b=e.target.closest('[data-doc]');if(!b)return;const d=DOCS[+b.dataset.doc];if(d.url){window.open(d.url,'_blank','noopener');return;}
  if(d.sheets){openLB(0);return;}if(d.action==='finishes'){closeDrawer();document.getElementById('fin-h').scrollIntoView({behavior:reduce?'auto':'smooth'});return;}
  const f=b.parentElement.querySelector('.dfacts');if(f){f.hidden=!f.hidden;b.setAttribute('aria-expanded',String(!f.hidden));}}
document.getElementById('phasePanel').addEventListener('click',onDocClick);
document.getElementById('docList').addEventListener('click',onDocClick);
const drawer=document.getElementById('drawer');let lastFocus=null;
function openDrawer(){lastFocus=document.activeElement;renderDocs();drawer.hidden=false;document.getElementById('dClose').focus();}
function closeDrawer(){if(drawer.hidden)return;drawer.hidden=true;if(lastFocus)lastFocus.focus();}
document.getElementById('docsBtn').addEventListener('click',openDrawer);
drawer.addEventListener('click',e=>{if(e.target.closest('[data-close]'))closeDrawer();});
const lb=document.getElementById('lb');let lbI=0;
function openLB(i){lbI=i;lb.hidden=false;showLB();document.getElementById('lbClose').focus();}
function showLB(){const s=SHEETS[lbI];document.getElementById('lbImg').src=s.src;document.getElementById('lbImg').alt=s.title;document.getElementById('lbCap').textContent=`${s.code}  ${s.title}  (${lbI+1} of ${SHEETS.length})`;}
lb.addEventListener('click',e=>{if(e.target.closest('[data-lb="prev"]')){lbI=(lbI+SHEETS.length-1)%SHEETS.length;showLB();}else if(e.target.closest('[data-lb="next"]')){lbI=(lbI+1)%SHEETS.length;showLB();}else if(e.target.closest('[data-lb="close"]'))lb.hidden=true;});
winOn('keydown',e=>{if(e.key==='Escape'){if(!lb.hidden)lb.hidden=true;else closeDrawer();}if(!lb.hidden&&e.key==='ArrowRight'){lbI=(lbI+1)%SHEETS.length;showLB();}if(!lb.hidden&&e.key==='ArrowLeft'){lbI=(lbI+SHEETS.length-1)%SHEETS.length;showLB();}});
renderPhases();
/* ================= end of ported code ================= */

function quoteItems() {
  const items = [];
  Object.values(ZONES).forEach((z) => surfsOf(z).forEach((s) => { const c = calc(z, s); if (!c.done) return;
    items.push({ zone: z.id, room: z.group.name, area_name: z.name, surface: s, key: choices[z.id + ':' + s], product: s === 'paint' ? paintName(c.hex) : c.T.name,
      area_m2: +c.a.toFixed(2), order_qty: s === 'paint' ? c.L : c.n, unit: s === 'paint' ? 'L' : unitOf(c.T), estimate_bhd: Math.round(c.tot) }); }));
  return { waste, items, total_bhd: items.reduce((n, i) => n + i.estimate_bhd, 0) };
}
layoutFill();
return { destroy() { alive = false; AC.abort(); OBS.forEach((o) => o.disconnect()); if (__sc.v) __sc.v.destroy(); if (plan && plan.dispose) plan.dispose(); } };
}