// 3D build-stage scene, ported from the DesignEase migration prototype (reference/migration-v1.html)
// with the realism upgrade (current three.js, reflections). Regenerate with scripts/port-engine.ps1.
// A site is described only by data; nothing is guessed.
import * as THREE from 'three';
import { addEnvironment, LUX } from './realism.js';

export const ENVS = ['dawn', 'noon', 'dusk', 'night'];

/* ================= 3D scene ================= */
export function buildScene(hero,canvas,SITE,opts={}){
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer;
  try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});}catch(err){hero.classList.add('no-gl');return null;}
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
  renderer.setClearColor(0x000000,0);
  const scene=new THREE.Scene();
  scene.fog=new THREE.Fog(0xECE3D3,80,220);
  const camera=new THREE.PerspectiveCamera(30,1,0.5,500);const envRT=addEnvironment(renderer,scene,.35);

  const hemi=new THREE.HemisphereLight(0xCFE3F7,0xB59A78,0.7);scene.add(hemi);
  const sun=new THREE.DirectionalLight(0xFFF4E0,3);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-30,right:30,top:30,bottom:-30,near:1,far:180});
  sun.shadow.bias=-0.0004;sun.shadow.normalBias=0.03;scene.add(sun);scene.add(sun.target);sun.target.position.set(0,2,0);

  const M=(c,r=.85,m=0,extra={})=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:r,metalness:m},extra));
  const mat={
    ground:M(0xD8C3A0,1),plot:M(0xD6BF98,1),concrete:M(0x9C9E9F,.92),concreteDark:M(0x86898C,.95),rebar:M(0x6B4A36,.6,.4),
    wall:M(0xB6AA96,.95),stone:M(0xCFC3AE,.9),wood:M(0x7A5134,.7),woodDark:M(0x5B3B26,.8),bronze:M(0x2E2722,.5,.6),
    leather:M(0x8A5A3B,.75),grass:M(0x6F8F55,1),hedge:M(0x4E6B3B,1),palm:M(0x4C6A38,.9),crane:M(0xE0A84E,.55,.2),
    peg:M(0xB23B3B,.6),pegWood:M(0xA58A66,.9),
    glass:new THREE.MeshStandardMaterial({color:0x6E8FB0,roughness:.06,metalness:.7,transparent:true,opacity:.78,emissive:0xFFC685,emissiveIntensity:0}),
    water:new THREE.MeshStandardMaterial({color:0x2C8C9C,roughness:.08,metalness:.25,emissive:0x1E7E8C,emissiveIntensity:.15}),
    lamp:new THREE.MeshStandardMaterial({color:0xFFE1B0,emissive:0xFFC27A,emissiveIntensity:0})
  };
  const box=(w,h,d,m,x=0,y=0,z=0,parent)=>{const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;if(parent)parent.add(o);return o;};
  const grp=n=>{const g=new THREE.Group();g.name=n;g.userData.t=1;scene.add(g);return g;};

  // ===================== HOUSE FROM SITE MODEL =====================
  const xs=SITE.plot.map(p=>p[0]),ys=SITE.plot.map(p=>p[1]);
  const bx0=Math.min(...xs),bx1=Math.max(...xs),by0=Math.min(...ys),by1=Math.max(...ys),CXs=(bx0+bx1)/2,CYs=(by0+by1)/2;
  const P=(x,y)=>[x-CXs,y-CYs];
  const LV=SITE.levels,base=i=>LV.bases[i],top=i=>LV.bases[i]+LV.heights[i];
  const vols=i=>SITE.floors[i]||[];
  const span=Math.max(bx1-bx0,by1-by0),maxH=SITE.floors.length?top(SITE.floors.length-1)+1:3;
  const camR=Math.max(36,span*2.05),lookY=Math.max(3,maxH*.42);

  const ground=new THREE.Mesh(new THREE.CircleGeometry(200,64),mat.ground);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  const plotShape=()=>{const s=new THREE.Shape();SITE.plot.forEach(([x,y],i)=>{const[X,Z]=P(x,y);i?s.lineTo(X,-Z):s.moveTo(X,-Z);});s.closePath();return new THREE.ShapeGeometry(s);};
  const plot=new THREE.Mesh(plotShape(),mat.plot);plot.rotation.x=-Math.PI/2;plot.position.y=.01;plot.receiveShadow=true;scene.add(plot);

  const G={pegs:grp('pegs'),blueprint:grp('blueprint'),starters:grp('starters'),foundation:grp('foundation'),structure:grp('structure'),walls:grp('walls'),finish:grp('finish'),landscape:grp('landscape'),crane:grp('crane')};
  const jib=new THREE.Group();const lamps=[];
  const bx=(x0,x1,y0,y1,h0,h1,m,parent)=>{const[X0,Z0]=P(x0,y0),[X1,Z1]=P(x1,y1);return box(Math.abs(X1-X0),h1-h0,Math.abs(Z1-Z0),m,(X0+X1)/2,(h0+h1)/2,(Z0+Z1)/2,parent);};

  // neighbouring buildings on shared sides, always shown as quiet massing
  const nbM=M(0xD9D3C9,.95,0,{transparent:true,opacity:.55});
  (SITE.neighbours||[]).forEach(([x0,x1,y0,y1,h])=>bx(x0,x1,y0,y1,0,h,nbM,scene));

  // survey pegs at every plot corner, the plot string, and the house setting-out
  const pegAt=(x,y)=>{const[X,Z]=P(x,y);box(.08,1.1,.08,mat.pegWood,X,.55,Z,G.pegs);box(.1,.14,.1,mat.peg,X,1.15,Z,G.pegs);};
  SITE.plot.forEach(p=>pegAt(...p));
  const loop=(pts,h,m)=>G.pegs.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map(([x,y])=>{const[X,Z]=P(x,y);return new THREE.Vector3(X,h,Z);})),m));
  loop(SITE.plot,.6,new THREE.LineBasicMaterial({color:0xD0A070,transparent:true,opacity:.75}));
  vols(0).forEach(v=>{const[x0,x1,y0,y1]=v.r;[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].forEach(p=>pegAt(...p));loop([[x0,y0],[x1,y0],[x1,y1],[x0,y1]],.9,new THREE.LineBasicMaterial({color:0xFFFFFF,transparent:true,opacity:.7}));});

  // foundation
  vols(0).forEach(v=>{const[x0,x1,y0,y1]=v.r;bx(x0-.2,x1+.2,y0-.2,y1+.2,0,base(0),mat.concrete,G.foundation);});

  // structure
  const colSet=new Set();
  const addCols=(r,i)=>{const[x0,x1,y0,y1]=r;const nx=Math.max(1,Math.ceil((x1-x0)/4.5)),ny=Math.max(1,Math.ceil((y1-y0)/4.5));
    for(let a=0;a<=nx;a++)for(let b=0;b<=ny;b++){if(a>0&&a<nx&&b>0&&b<ny)continue;const x=x0+(x1-x0)*a/nx+(a===0?.2:a===nx?-.2:0),y=y0+(y1-y0)*b/ny+(b===0?.2:b===ny?-.2:0);
      const k=i+':'+x.toFixed(1)+':'+y.toFixed(1);if(colSet.has(k))continue;colSet.add(k);const[X,Z]=P(x,y);box(.36,LV.heights[i],.36,mat.concrete,X,base(i)+LV.heights[i]/2,Z,G.structure);
      if(i===0){box(.05,1.3,.05,mat.rebar,X,base(0)+.6,Z,G.starters);box(.05,1.3,.05,mat.rebar,X+.12,base(0)+.6,Z+.12,G.starters);}}};
  SITE.floors.forEach((fl,i)=>fl.forEach(v=>addCols(v.r,i)));
  SITE.floors.forEach((fl,i)=>fl.forEach(v=>{const[x0,x1,y0,y1]=v.r;if(i>0)bx(x0,x1,y0,y1,base(i)-LV.slab,base(i),mat.concrete,G.structure);bx(x0-.05,x1+.05,y0-.05,y1+.05,top(i),top(i)+LV.slab-.015,mat.concrete,G.structure);}));
  (SITE.balconies||[]).forEach(b=>{const[x0,x1,y0,y1]=b.r;bx(x0,x1,y0,y1,base(b.floor)-LV.slab,base(b.floor),mat.concrete,G.structure);});

  // walls: every exposed edge of every volume; openings only where the elevations show them
  const garageM=M(0x4A4A48,.6,.3),slatM=M(0x2F2F2E,.6,.3);
  function facade({len,h,th=.25,ops,pos,rot}){
    const w=new THREE.Group(),f=new THREE.Group();
    [w,f].forEach(g=>{g.position.set(...pos);g.rotation.y=rot;});
    const piece=(x0,x1,y0,y1)=>{if(x1-x0<.02||y1-y0<.02)return;box(x1-x0,y1-y0,th,mat.wall,(x0+x1)/2,(y0+y1)/2,0,w);};
    let x=-len/2;
    ops.slice().sort((a,b)=>a.x-b.x).forEach(o=>{
      const ox=o.x-len/2;if(ox<x-.01)return;piece(x,ox,0,h);piece(ox,ox+o.w,0,o.y);piece(ox,ox+o.w,o.y+o.h,h);x=ox+o.w;
      const cx=ox+o.w/2,cy=o.y+o.h/2;
      if(o.t==='door'){box(o.w,o.h,.08,mat.wood,cx,cy,0,f);box(.05,.7,.05,mat.bronze,cx+o.w*.32,1.1,.1,f);}
      else if(o.t==='garage'){box(o.w,o.h,.06,garageM,cx,cy,0,f);for(let s=o.y+.2;s<o.y+o.h;s+=.24)box(o.w-.1,.04,.08,slatM,cx,s,.03,f);}
      else{box(o.w,o.h,.05,mat.glass,cx,cy,0,f);box(o.w+.1,.08,th+.06,mat.bronze,cx,o.y,0,f);box(o.w+.1,.06,th+.04,mat.bronze,cx,o.y+o.h,0,f);
        if(o.t!=='slot'){const n=Math.max(1,Math.round(o.w/1.3));for(let k=1;k<n;k++)box(.06,o.h,.12,mat.bronze,ox+o.w*k/n,cy,0,f);}}
    });
    piece(x,len/2,0,h);
    G.walls.add(w);G.finish.add(f);
  }
  const sub=(iv,a,b)=>iv.flatMap(([s,e])=>(b<=s||a>=e)?[[s,e]]:[[s,Math.max(s,a)],[Math.min(e,b),e]].filter(([p,q])=>q-p>.05));
  function exposed(v,fl,side){const[x0,x1,y0,y1]=v.r;let iv=side==='top'||side==='bottom'?[[x0,x1]]:[[y0,y1]];
    fl.forEach(o=>{if(o===v)return;const r=o.r;
      if(side==='top'&&Math.abs(r[3]-y0)<.01)iv=sub(iv,r[0],r[1]);if(side==='bottom'&&Math.abs(r[2]-y1)<.01)iv=sub(iv,r[0],r[1]);
      if(side==='left'&&Math.abs(r[1]-x0)<.01)iv=sub(iv,r[2],r[3]);if(side==='right'&&Math.abs(r[0]-x1)<.01)iv=sub(iv,r[2],r[3]);});return iv;}
  const loc=(side,a,b,p0,p1)=>(side==='bottom'||side==='left')?[p0-a,p1-p0]:[b-p1,p1-p0];
  const ROT={bottom:0,top:Math.PI,left:-Math.PI/2,right:Math.PI/2};
  const OPS=SITE.openings||[];
  SITE.floors.forEach((fl,i)=>fl.forEach(v=>{const[x0,x1,y0,y1]=v.r,h=LV.heights[i],y=base(i);
    ['top','bottom','left','right'].forEach(side=>exposed(v,fl,side).forEach(([a,b])=>{
      const len=b-a,cline={top:y0,bottom:y1,left:x0,right:x1}[side];let ops=[];
      if(v[side]==='garage')ops=[{x:.5,w:len-1,y:0,h:Math.min(2.7,h-.3),t:'garage'}];
      OPS.filter(q=>q.f===i&&q.side===side&&Math.abs(q.c-cline)<.06&&q.at[1]>a+.05&&q.at[0]<b-.05).forEach(q=>{
        const p0=Math.max(a+.05,q.at[0]),p1=Math.min(b-.05,q.at[1]);if(p1-p0<.25)return;const[dx,dw]=loc(side,a,b,p0,p1);
        ops.push({x:dx,w:dw,y:q.y[0],h:Math.min(q.y[1],h-.05)-q.y[0],t:q.t});});
      let pos;if(side==='top'||side==='bottom'){const[X,Z]=P((a+b)/2,side==='top'?y0:y1);pos=[X,y,side==='top'?Z+.125:Z-.125];}
      else{const[X,Z]=P(side==='left'?x0:x1,(a+b)/2);pos=[side==='left'?X+.125:X-.125,y,Z];}
      facade({len,h,ops,pos,rot:ROT[side]});
    }));
  }));

  // finish: parapets on open roofs, balcony rail and pergola, louvre screens
  const coveredBy=(x,y,i)=>vols(i+1).some(o=>x>o.r[0]-.05&&x<o.r[1]+.05&&y>o.r[2]-.05&&y<o.r[3]+.05);
  const topIdx=SITE.floors.length-1,parapetH=i=>(i===topIdx&&SITE.floors.length>3)?.6:1.0;
  SITE.floors.forEach((fl,i)=>fl.forEach(v=>{const[x0,x1,y0,y1]=v.r,h0=top(i)+LV.slab,ph=parapetH(i);
    const run=(a,b,fixed,along,inward)=>{const mid=(a+b)/2;const[mx,my]=along==='x'?[mid,fixed+inward]:[fixed+inward,mid];if(coveredBy(mx,my,i))return;
      if(along==='x'){bx(a,b,fixed-.1,fixed+.1,h0,h0+ph,mat.wall,G.finish);bx(a-.05,b+.05,fixed-.14,fixed+.14,h0+ph,h0+ph+.07,mat.leather,G.finish);}
      else{bx(fixed-.1,fixed+.1,a,b,h0,h0+ph,mat.wall,G.finish);bx(fixed-.14,fixed+.14,a-.05,b+.05,h0+ph,h0+ph+.07,mat.leather,G.finish);}};
    exposed(v,fl,'top').forEach(([a,b])=>run(a,b,y0,'x',.3));exposed(v,fl,'bottom').forEach(([a,b])=>run(a,b,y1,'x',-.3));
    exposed(v,fl,'left').forEach(([a,b])=>run(a,b,x0,'y',.3));exposed(v,fl,'right').forEach(([a,b])=>run(a,b,x1,'y',-.3));}));
  const glassRail=new THREE.MeshStandardMaterial({color:0xA9C3D9,roughness:.05,metalness:.3,transparent:true,opacity:.35});
  (SITE.balconies||[]).forEach(b=>{const[x0,x1,y0,y1]=b.r,h=base(b.floor);bx(x0,x1,y0,y0+.05,h,h+1.1,glassRail,G.finish);bx(x0,x0+.05,y0,y1,h,h+1.1,glassRail,G.finish);bx(x1-.05,x1,y0,y1,h,h+1.1,glassRail,G.finish);
    bx(x0,x1,y0,y0+.08,h+1.1,h+1.16,mat.bronze,G.finish);for(let x=x0+.2;x<x1;x+=.45)bx(x,x+.12,y0,y1,top(b.floor)-.2,top(b.floor)-.05,mat.wood,G.finish);});
  const LS=SITE.landscape||{};
  (LS.screens||[]).forEach(s=>{for(let x=s.x0;x<=s.x1;x+=s.step)bx(x,x+.18,s.y-.15,s.y+.15,0,s.h,mat.wall,G.finish);});

  // landscape
  const L=G.landscape;
  const lawn=new THREE.Mesh(plotShape(),mat.grass);lawn.rotation.x=-Math.PI/2;lawn.position.y=.02;lawn.receiveShadow=true;L.add(lawn);
  const pave=(x0,x1,y0,y1,h=.04)=>{const[X0,Z0]=P(x0,y0),[X1,Z1]=P(x1,y1);const p=new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(X1-X0),Math.abs(Z1-Z0)),mat.stone);p.rotation.x=-Math.PI/2;p.position.set((X0+X1)/2,h,(Z0+Z1)/2);p.receiveShadow=true;L.add(p);};
  vols(0).forEach(v=>{const[x0,x1,y0,y1]=v.r;pave(Math.max(bx0+.15,x0-1.2),Math.min(bx1-.15,x1+1.2),Math.max(by0+.15,y0-1.2),Math.min(by1-.15,y1+1.2));});
  (LS.paving||[]).forEach(([a,b,c,d])=>pave(a,b,c,d,.045));
  if(LS.pool){const[x,y,w,d]=LS.pool;bx(x-.25,x+w+.25,y-.25,y+d+.25,0,.34,mat.stone,L);const[X0,Z0]=P(x,y),[X1,Z1]=P(x+w,y+d);const wt=new THREE.Mesh(new THREE.PlaneGeometry(X1-X0,Z1-Z0),mat.water);wt.rotation.x=-Math.PI/2;wt.position.set((X0+X1)/2,.35,(Z0+Z1)/2);L.add(wt);}
  const wallM=M(0xE6DCCB,.95);
  const wallSeg=(a,b,h)=>{const[X0,Z0]=P(...a),[X1,Z1]=P(...b);const len=Math.hypot(X1-X0,Z1-Z0);if(len<.1)return;const ang=-Math.atan2(Z1-Z0,X1-X0);
    const w=box(len,h,.22,wallM,(X0+X1)/2,h/2,(Z0+Z1)/2,L);w.rotation.y=ang;const c=box(len,.07,.3,mat.leather,(X0+X1)/2,h+.035,(Z0+Z1)/2,L);c.rotation.y=ang;};
  const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  SITE.plot.forEach((a,i)=>{const b=SITE.plot[(i+1)%SITE.plot.length],e=SITE.edges[i]||{kind:'neighbour'};if(e.kind==='shared')return;const gaps=(e.gaps||[]).slice().sort((p,q)=>p[0]-q[0]);let t=0;
    gaps.forEach(([g0,g1])=>{if(g0>t)wallSeg(lerp(a,b,t),lerp(a,b,g0),SITE.boundaryH);
      if(e.kind==='road'&&g1-g0<.3){const p0=lerp(a,b,g0),p1=lerp(a,b,g1),[X0,Z0]=P(...p0),[X1,Z1]=P(...p1);const len=Math.hypot(X1-X0,Z1-Z0);const g=box(len,1.9,.06,mat.woodDark,(X0+X1)/2,.95,(Z0+Z1)/2,L);g.rotation.y=-Math.atan2(Z1-Z0,X1-X0);}
      t=g1;});
    if(t<1)wallSeg(lerp(a,b,t),b,SITE.boundaryH);});
  function palm(x,y,h,lean,yaw){const[X,Z]=P(x,y);
    const g=new THREE.Group();g.position.set(X,0,Z);g.rotation.y=yaw;
    const t=new THREE.Mesh(new THREE.CylinderGeometry(.13,.24,h,8),mat.woodDark);t.position.set(-Math.sin(lean)*h/2,Math.cos(lean)*h/2,0);t.rotation.z=lean;t.castShadow=true;g.add(t);
    const tp=new THREE.Vector3(-Math.sin(lean)*h,Math.cos(lean)*h,0);
    const fg=new THREE.BoxGeometry(2.9,.04,.42);fg.translate(1.45,0,0);
    for(let k=0;k<11;k++){const piv=new THREE.Group();piv.position.copy(tp);piv.rotation.y=k/11*Math.PI*2+(k%2)*.2;
      const fr=new THREE.Mesh(fg,mat.palm);fr.rotation.z=-.42-(k%3)*.12;fr.castShadow=true;piv.add(fr);g.add(piv);}
    L.add(g);}
  (LS.palms||[]).forEach(([x,y],i)=>palm(x,y,6.2+(i%3)*1.1,[.1,-.12,.14,-.08,.06][i%5],i));
  (LS.trees||[]).forEach(([x,y])=>{const[X,Z]=P(x,y);box(.22,2.2,.22,mat.woodDark,X,1.1,Z,L);const c=new THREE.Mesh(new THREE.SphereGeometry(1.5,18,14),mat.hedge);c.scale.set(1,.85,1);c.position.set(X,3.0,Z);c.castShadow=true;L.add(c);});
  (LS.lamps||[]).forEach(([x,y],i)=>{const[X,Z]=P(x,y);
    const b=new THREE.Mesh(new THREE.CylinderGeometry(.09,.09,.6,10),mat.lamp);b.position.set(X,.3,Z);L.add(b);
    if(i<3){const pl=new THREE.PointLight(0xFFC27A,0,13,2);pl.position.set(X,.9,Z);L.add(pl);lamps.push(pl);}});

  // blueprint: edges of walls + structure
  scene.updateMatrixWorld(true);
  const bpMat=new THREE.LineBasicMaterial({color:0x86B4EE,transparent:true,opacity:.85,depthWrite:false});
  [G.walls,G.structure].forEach(src=>src.traverse(o=>{if(o.isMesh){const l=new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry),bpMat);l.applyMatrix4(o.matrixWorld);G.blueprint.add(l);}}));
  const grid=new THREE.GridHelper(30,30,0x86B4EE,0x86B4EE);grid.material.transparent=true;grid.material.opacity=.22;grid.position.set(0,.03,0);
  const bpGrid=new THREE.Group();bpGrid.add(grid);scene.add(bpGrid);G.bpGrid=bpGrid;

  /* --- visibility per stage --- */
  const show={
    pegs:s=>s===0, bpGrid:s=>s===1, blueprint:s=>s>=1&&s<=3, starters:s=>s===2,
    foundation:s=>s>=1, structure:s=>s===1||s>=3, walls:s=>s===1||s>=4, finish:s=>s===1||s>=5, landscape:s=>s===1||s>=5, crane:()=>false
  };
  const bpOpacity=s=>s===1?.7:s===2?.45:.22;
  const plotCol=s=>s<=1?0xD6BF98:0xBCAB8F;
  const wallCol=s=>(s>=5||s===1)?0xEFE6D8:0xB6AA96;
  let stage=opts.startStage??1;
  const target={bp:bpOpacity(stage),plot:new THREE.Color(plotCol(stage)),wall:new THREE.Color(wallCol(stage)),g:stage===1?1:0};
  const wallCur=new THREE.Color(wallCol(stage));let ghost=target.g;const PALE=new THREE.Color(0xF4EFE7);
  const ghostMats=new Set();['foundation','structure','walls','finish','landscape'].forEach(k=>G[k].traverse(o=>{if(o.isMesh)ghostMats.add(o.material);}));
  ghostMats.forEach(m=>{m.userData.op=m.opacity;m.userData.base=m.color.clone();m.transparent=true;m.needsUpdate=true;});
  const applyGhost=()=>ghostMats.forEach(m=>{m.color.copy(m===mat.wall?wallCur:m.userData.base).lerp(PALE,ghost*.5);m.opacity=m.userData.op*(1-ghost*.55);});
  function applyStage(s,instant){
    stage=s;
    Object.keys(show).forEach(k=>{const g=G[k],on=show[k](s);if(on&&!g.visible){g.visible=true;g.userData.t=instant||reduce?1:0;}else if(!on){g.visible=false;}});
    target.bp=bpOpacity(s);target.plot.set(plotCol(s));target.wall.set(wallCol(s));target.g=s===1?1:0;
    if(instant||reduce){bpMat.opacity=target.bp;mat.plot.color.copy(target.plot);wallCur.copy(target.wall);ghost=target.g;applyGhost();}
  }
  Object.values(G).forEach(g=>g.visible=false);
  applyStage(stage,true);

  /* --- environments --- */
  const ENV={
    dawn:{sun:[32,9,18],sunC:0xFFB27A,sunI:2.4,sky:0x9DB4D6,gnd:0x8A6E55,hI:.55,fog:0xEFC6A0,glow:.35,lamp:0,exp:1.0},
    noon:{sun:[12,42,22],sunC:0xFFF4E2,sunI:3.0,sky:0xCFE3F7,gnd:0xB59A78,hI:.75,fog:0xE9E1D3,glow:0,lamp:0,exp:.95},
    dusk:{sun:[-30,7,14],sunC:0xFF8A4C,sunI:2.1,sky:0x6C6A9A,gnd:0x5A4033,hI:.5,fog:0xC98361,glow:.9,lamp:.8,exp:1.0},
    night:{sun:[-16,32,10],sunC:0x8FA8D8,sunI:.55,sky:0x23324D,gnd:0x100E0C,hI:.35,fog:0x1C2E47,glow:1.7,lamp:2.2,exp:1.2}
  };
  const cur={sun:new THREE.Vector3(12,42,22),sunC:new THREE.Color(0xFFF4E2),sunI:3,sky:new THREE.Color(0xCFE3F7),gnd:new THREE.Color(0xB59A78),hI:.75,fog:new THREE.Color(0xE9E1D3),glow:0,lamp:0,exp:.95};
  let envT=ENV.noon;
  const tSun=new THREE.Vector3(),tc=new THREE.Color();

  /* --- camera control --- */
  let az=opts.az??-1.95,pol=1.12,targetAz=az,idle=0,dragging=false,px=0,py=0;
  canvas.addEventListener('pointerdown',e=>{dragging=true;px=e.clientX;py=e.clientY;idle=0;canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{if(!dragging)return;az-=(e.clientX-px)*.006;pol=Math.min(1.36,Math.max(.95,pol-(e.clientY-py)*.003));px=e.clientX;py=e.clientY;idle=0;});
  const end=()=>{dragging=false;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);

  let alive=true;
  function resize(){if(!alive)return;const w=hero.clientWidth,h=hero.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  const ro=new ResizeObserver(resize);ro.observe(hero);resize();

  let running=true;const io=new IntersectionObserver(es=>{running=es[0].isIntersecting;if(running)last=performance.now();});io.observe(hero);
  const ease=t=>1-Math.pow(1-t,3);
  let last=performance.now(),clock=0;
  function frame(now){
    if(!alive)return;requestAnimationFrame(frame);
    if(!running)return;
    const dt=Math.min(.05,(now-last)/1000);last=now;clock+=dt;
    if(opts.tick)opts.tick(dt);if(!alive)return;
    // camera
    idle+=dt;if(!dragging&&idle>2.5&&!reduce)az+=dt*.045;
    const R=camR*Math.max(1,1.3/camera.aspect);
    camera.position.set(Math.sin(az)*Math.sin(pol)*R,Math.cos(pol)*R+3,Math.cos(az)*Math.sin(pol)*R);
    camera.lookAt(0,lookY,0);
    // build-up animation
    Object.values(G).forEach(g=>{if(g.visible&&g.userData.t<1){g.userData.t=Math.min(1,g.userData.t+dt*1.1);g.scale.y=Math.max(.001,ease(g.userData.t));}else if(g.visible)g.scale.y=1;});
    // stage material blends
    const k=reduce?1:Math.min(1,dt*2.5);
    bpMat.opacity+=(target.bp-bpMat.opacity)*k;mat.plot.color.lerp(target.plot,k);wallCur.lerp(target.wall,k);ghost+=(target.g-ghost)*k;applyGhost();
    // environment blend
    const e=envT,ke=reduce?1:Math.min(1,dt*1.4);
    cur.sun.lerp(tSun.set(...e.sun),ke);cur.sunC.lerp(tc.set(e.sunC),ke);cur.sunI+=(e.sunI-cur.sunI)*ke;
    cur.sky.lerp(tc.set(e.sky),ke);cur.gnd.lerp(tc.set(e.gnd),ke);cur.hI+=(e.hI-cur.hI)*ke;cur.fog.lerp(tc.set(e.fog),ke);
    cur.glow+=(e.glow-cur.glow)*ke;cur.lamp+=(e.lamp-cur.lamp)*ke;cur.exp+=(e.exp-cur.exp)*ke;
    sun.position.copy(cur.sun);sun.color.copy(cur.sunC);sun.intensity=cur.sunI*LUX;
    hemi.color.copy(cur.sky);hemi.groundColor.copy(cur.gnd);hemi.intensity=cur.hI*LUX;scene.environmentIntensity=cur.hI*.45;scene.fog.color.copy(cur.fog);
    mat.glass.emissiveIntensity=(stage>=5||stage===1)?cur.glow:0;mat.lamp.emissiveIntensity=cur.lamp*1.5;lamps.forEach(l=>l.intensity=cur.lamp*1.6*LUX);
    renderer.toneMappingExposure=cur.exp;
    jib.rotation.y=.35+Math.sin(clock*.12)*.55;
    renderer.render(scene,camera);
  }
  requestAnimationFrame(frame);
  return {stage:s=>applyStage(s,false),env:e=>{envT=ENV[e];},destroy:()=>{alive=false;ro.disconnect();io.disconnect();envRT.dispose();try{renderer.dispose();renderer.forceContextLoss();}catch(e){}}};
}