# Rebuilds src/engine/scene.js and src/engine/project.js from the migration prototype.
# The prototype's code is kept as written; only the listed constants, globals and hooks are swapped.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$L = Get-Content (Join-Path $root 'reference\migration-v1.html') -Encoding UTF8
function Lines($a, $b) { ($L[($a - 1)..($b - 1)]) -join "`n" }
function Swap([string]$text, [string]$old, [string]$new) {
  if (-not $text.Contains($old)) { throw "Port anchor not found: $old" }
  $text.Replace($old, $new)
}
$utf8 = New-Object Text.UTF8Encoding $false
New-Item -ItemType Directory -Force (Join-Path $root 'src\engine') | Out-Null

# ---------- scene.js: the 3D build-stage hero (prototype lines 1142-1380) ----------
$scene = Lines 1142 1380
$scene = Swap $scene 'new ResizeObserver(resize).observe(hero);' 'const ro=new ResizeObserver(resize);ro.observe(hero);'
$scene = Swap $scene 'let running=true;new IntersectionObserver(es=>{running=es[0].isIntersecting;if(running)last=performance.now();}).observe(hero);' 'let running=true;const io=new IntersectionObserver(es=>{running=es[0].isIntersecting;if(running)last=performance.now();});io.observe(hero);'
$scene = Swap $scene 'destroy:()=>{alive=false;' 'destroy:()=>{alive=false;ro.disconnect();io.disconnect();envRT.dispose();'
$scene = Swap $scene 'function buildScene(hero,canvas,SITE,opts={}){' 'export function buildScene(hero,canvas,SITE,opts={}){
  const reduce=matchMedia(''(prefers-reduced-motion: reduce)'').matches;'
# realism upgrade: current three.js colour management and light units, reflections
$scene = Swap $scene 'renderer.shadowMap.type=THREE.PCFSoftShadowMap;' 'renderer.shadowMap.type=THREE.PCFShadowMap;'
$scene = Swap $scene 'renderer.outputEncoding=THREE.sRGBEncoding;' 'renderer.outputColorSpace=THREE.SRGBColorSpace;'
$scene = Swap $scene 'const camera=new THREE.PerspectiveCamera(30,1,0.5,500);' 'const camera=new THREE.PerspectiveCamera(30,1,0.5,500);const envRT=addEnvironment(renderer,scene,.35);'
$scene = Swap $scene 'sun.intensity=cur.sunI;' 'sun.intensity=cur.sunI*LUX;'
$scene = Swap $scene 'hemi.intensity=cur.hI;' 'hemi.intensity=cur.hI*LUX;scene.environmentIntensity=cur.hI*.45;'
$scene = Swap $scene 'lamps.forEach(l=>l.intensity=cur.lamp*1.6);' 'lamps.forEach(l=>l.intensity=cur.lamp*1.6*LUX);'
$sceneOut = @"
// 3D build-stage scene, ported from the DesignEase migration prototype (reference/migration-v1.html)
// with the realism upgrade (current three.js, reflections). Regenerate with scripts/port-engine.ps1.
// A site is described only by data; nothing is guessed.
import * as THREE from 'three';
import { addEnvironment, LUX } from './realism.js';

export const ENVS = ['dawn', 'noon', 'dusk', 'night'];

$scene
"@
[IO.File]::WriteAllText((Join-Path $root 'src\engine\scene.js'), $sceneOut, $utf8)

# ---------- project.js: hero controls, finishes plan, panel, list, command bar, phases (1106-1141, 1381-2099) ----------
$p = (Lines 1035 1036) + "`n" + (Lines 1106 1141) + "`n" + (Lines 1381 1385) + "`n" + (Lines 1448 1448) + "`n" + (Lines 1482 2034) + "`n" + (Lines 2067 2099)
$p = Swap $p 'const CURRENT = 3;' 'const CURRENT = D.site.stageNow;'
# spaces open to the sky, as src/lib/rooms.ts lists them: low edges, no ceiling, outdoor tiles
$p = Swap $p "const OUTDOOR=new Set(['terrace','balcony'])" "const OUTDOOR=new Set(['terrace','balcony','pool','garden','parking'])"
# a pool reads as water over its floor; the chosen pool tile shows through, and clicks pass to the floor beneath
$p = Swap $p "ov.position.y=.02;g.add(ov);z.ov=ov;" "ov.position.y=.02;g.add(ov);z.ov=ov;if(z.type==='pool'){const wt=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x2C8C9C,roughness:.08,metalness:.25,emissive:0x1E7E8C,emissiveIntensity:.15,transparent:true,opacity:.6,depthWrite:false}));wt.rotation.x=-Math.PI/2;wt.position.y=.05;wt.raycast=()=>{};g.add(wt);}"
# a pool, deck, garden or parking on the ground storey sits in the open: no parapet round it (upper terraces keep theirs)
$p = Swap $p "zs.forEach(z=>edgesOf(z).forEach(e=>{const k=key(e.o,e.c);" "zs.forEach(z=>edgesOf(z).forEach(e=>{if(OUTDOOR.has(z.type)&&z.type!=='balcony'&&f===Object.keys(PLAN)[0])return;const k=key(e.o,e.c);"
$p = Swap $p "kick.textContent='Today, week 14 of 52'" 'kick.textContent=D.weekLine'
$p = Swap $p 'const ENVS=[''dawn'',''noon'',''dusk'',''night''];' ''
$p = Swap $p 'if(window.THREE){window.__scene=buildScene(' 'if(THREE){__sc.v=buildScene('
$p = Swap $p '}else{document.getElementById(''hero'').classList.add(''no-gl'');}' '}'
$p = $p.Replace('window.__scene', '__sc.v')
$p = $p.Replace('window.THREE', 'true')
$p = Swap $p 'uses,anti])=>{' 'uses,anti,ps,img,sample,sampleTiles])=>{'
$p = Swap $p 'uses,anti:!!anti,' 'uses,anti:!!anti,ps,img:img&&D.images?D.images[img]||null:null,sampleImg:sample&&sampleTiles&&D.images?D.images[sample]||null:null,sampleTiles:sampleTiles||null,'
$p = Swap $p "const PAINTS=[['Warm white','#F2EDE4'],['Sand dune','#D9C7A7'],['Clay','#B9826A'],['Sage','#A3B19B'],['Stone grey','#B5B2AC'],['Night blue','#2E3A4F'],['Terracotta','#B5654A'],['Olive','#6E6B4A']];" 'const PAINTS=D.paints;'
$p = Swap $p "const choices={};let waste=.10,curFloor='G';" 'const choices=new Proxy(Object.assign({},D.choices),{set(t,k,v){t[k]=v;H.saveChoice(k,v);return true;},deleteProperty(t,k){delete t[k];H.saveChoice(k,null);return true;}});let waste=D.waste,curFloor=Object.keys(PLAN)[0];'
$p = Swap $p "const sel={zone:'G-living',surf:'floor'};" "const sel={zone:ZONES['G-living']?'G-living':Object.keys(ZONES)[0],surf:'floor'};"
$p = Swap $p 'const CX=14.7,CZ=14.25,' 'const CX=D.planCenter[0],CZ=D.planCenter[1],'
$p = Swap $p 'const plotPts=[[2.82,23.30],[28.71,23.30],[30.84,0.09],[0.14,7.39],[1.52,13.79],[2.64,21.19]];' 'const plotPts=SITES[0].plot;'
$p = Swap $p 'return {apply,enterRoom,exitRoom,inRoom:()=>room,setHover:id=>{hover=id;}};' 'return {apply,enterRoom,exitRoom,inRoom:()=>room,setHover:id=>{hover=id;},dispose:()=>{try{if(post)post.dispose();envRT.dispose();R.dispose();R.forceContextLoss();}catch(e){}}};'
# realism upgrade for the finishes plan: colour management, light units, reflections, ambient occlusion, photo tiles
$p = Swap $p 'R.shadowMap.type=THREE.PCFSoftShadowMap;' 'R.shadowMap.type=THREE.PCFShadowMap;'
$p = Swap $p 'R.outputEncoding=THREE.sRGBEncoding;' 'R.outputColorSpace=THREE.SRGBColorSpace;'
$p = Swap $p 'const S=new THREE.Scene();' 'const S=new THREE.Scene();const envRT=addEnvironment(R,S,.4);'
$p = Swap $p 't.encoding=THREE.sRGBEncoding;' 't.colorSpace=THREE.SRGBColorSpace;'
$p = Swap $p 'z.paintMat.color.set(hx).convertSRGBToLinear();' 'z.paintMat.color.set(hx);'
$p = Swap $p 'hemi.intensity=cur.hI;sun.intensity=cur.sI;' 'hemi.intensity=cur.hI*LUX;sun.intensity=cur.sI*LUX;S.environmentIntensity=cur.hI*.45;'
$p = Swap $p 'l.intensity=f===curFloor?cur.pl:0' 'l.intensity=f===curFloor?cur.pl*LUX:0'
$p = Swap $p 'rLight.intensity=room?.55+cur.pl*.9:0;' 'rLight.intensity=room?(.55+cur.pl*.9)*LUX:0;'
$p = Swap $p 'function fit(){const w=box.clientWidth,h=box.clientHeight;R.setSize(w,h,false);' 'function fit(){const w=box.clientWidth,h=box.clientHeight;R.setSize(w,h,false);if(post)post.setSize(w,h);'
$p = Swap $p 'new ResizeObserver(fit).observe(box);fit();place();' 'let post=null;new ResizeObserver(fit).observe(box);fit();place();post=makePost(R,S,cam);fit();'
$p = Swap $p 'R.render(S,room?pc:cam);if(room)return;' 'if(post)post.render(room?pc:cam);else R.render(S,room?pc:cam);if(room)return;'
$p = Swap $p 'let W=512,H=Math.round(512*bh/bw);if(H>1024){H=1024;W=Math.round(1024*bw/bh);}' 'const BASE=T.img||T.sampleImg?1024:512;let W=BASE,H=Math.round(BASE*bh/bw);if(H>BASE*2){H=BASE*2;W=Math.round(BASE*2*bw/bh);}'
# a laid sample (several tiles photographed together) covers its real tile count; a single-tile close-up goes in every tile
$p = Swap $p 'for(let j=0;j<ny;j++){const off=T.kind===''wood''' 'if(T.sampleImg){const sw=pw*T.sampleTiles[0],sh=ph*T.sampleTiles[1];for(let yy=0;yy<H;yy+=sh)for(let xx=0;xx<W;xx+=sw)x.drawImage(T.sampleImg,xx,yy,sw,sh);}else for(let j=0;j<ny;j++){const off=T.kind===''wood'''
$p = Swap $p 'x.fillStyle=shade(T.base,v);x.fillRect(ox,oy,pw,ph);' 'if(T.img){if(r()<.5&&T.kind!==''wood''){x.save();x.translate(ox+pw,oy);x.scale(-1,1);x.drawImage(T.img,0,0,pw,ph);x.restore();}else x.drawImage(T.img,ox,oy,pw,ph);}else{x.fillStyle=shade(T.base,v);x.fillRect(ox,oy,pw,ph);}'
$p = Swap $p 'if(T.kind===''marble''){const vl=' 'if(T.img){}else if(T.kind===''marble''){const vl='
$p = Swap $p '<span class="pr">BD ${T.rate} per m²</span>' '<span class="pr">${T.ps===''tbc''?''Price TBC'':''BD ''+T.rate+'' per m²''}</span>'
$p = Swap $p 'across 3 floors' 'across ${Object.keys(PLAN).length} floor${Object.keys(PLAN).length>1?''s'':''''}'
$p = Swap $p 'waste=+b.dataset.w;' 'waste=+b.dataset.w;H.saveWaste(waste);'
$p = Swap $p "document.getElementById('sendBtn').addEventListener('click',e=>{e.currentTarget.textContent='Sent to DesignEase sourcing';e.currentTarget.disabled=true;});" "document.getElementById('sendBtn').addEventListener('click',e=>{const btn=e.currentTarget;btn.disabled=true;btn.textContent='Sending…';H.requestQuote(quoteItems()).then(ok=>{btn.textContent=ok?'Sent to DesignEase sourcing':'Could not send. Try again';btn.disabled=!!ok;});});"
$p = Swap $p "async function askClaude(text){const sample=window.claude?await window.claude.use('sample'):null;if(!sample)return null;" 'async function askClaude(text){const sample=H.claude;if(!sample)return null;'
$p = Swap $p 'const PROJ=SITES[0];' 'const PROJ=D.site;'
# uploaded documents open from the documents panel and the phase lists
$p = Swap $p 'const open=d.facts||d.sheets||d.action;' 'const open=d.facts||d.sheets||d.action||d.url;'
$p = Swap $p "const b=e.target.closest('[data-doc]');if(!b)return;const d=DOCS[+b.dataset.doc];" "const b=e.target.closest('[data-doc]');if(!b)return;const d=DOCS[+b.dataset.doc];if(d.url){window.open(d.url,'_blank','noopener');return;}"
# unpriced products read Price TBC, and tile counts wait for a size
$p = Swap $p 'const TEX={};' 'const TEX={};const tbc=T=>!!T&&(T.ps===''tbc''||!T.rate),noSize=T=>/to confirm/i.test(String(T.size));'
$p = Swap $p 'det.innerHTML=cur?`<div class="detail"><div class="lead"><span>${c.T.name}</span><b>${bd0(c.tot)}</b></div>' 'det.innerHTML=cur?`<div class="detail"><div class="lead"><span>${c.T.name}</span><b>${tbc(c.T)?''Price TBC'':bd0(c.tot)}</b></div>'
$p = Swap $p '<div><span>About per ${U===''panels''?''panel'':U===''m²''?''m²'':''tile''}</span><b>BD ${bd3(c.pt)}</b></div></div>' '<div><span>About per ${U===''panels''?''panel'':U===''m²''?''m²'':''tile''}</span><b>${tbc(c.T)?''To confirm'':''BD ''+bd3(c.pt)}</b></div></div>'
$p = Swap $p '<div class="v">${bd0(i.c.tot)}</div></div>`' '<div class="v">${tbc(i.c.T)?''Price TBC'':bd0(i.c.tot)}</div></div>`'
$p = Swap $p '<b>${c.n.toLocaleString(''en-US'')}${U===''m²''?'' m²'':''''}</b></div>' '<b>${noSize(c.T)&&U!==''m²''?''Once the size is confirmed'':c.n.toLocaleString(''en-US'')+(U===''m²''?'' m²'':'''')}</b></div>'
$p = Swap $p ', ${i.c.n.toLocaleString(''en-US'')} ${unitOf(i.c.T)===''m²''?''m² to order'':unitOf(i.c.T)}`}' ', ${noSize(i.c.T)&&unitOf(i.c.T)!==''m²''?''size to confirm'':i.c.n.toLocaleString(''en-US'')+'' ''+(unitOf(i.c.T)===''m²''?''m² to order'':unitOf(i.c.T))}`}'
# floors come from the project's plan: a storey of only stairs still opens, and the instruction box knows mezzanines
$p = Swap $p "const first=Object.values(ZONES).find(z=>z.floor===curFloor&&!['stair','lobby','entry'].includes(z.type));" "const first=Object.values(ZONES).find(z=>z.floor===curFloor&&!['stair','lobby','entry'].includes(z.type))??Object.values(ZONES).find(z=>z.floor===curFloor);"
$p = Swap $p "const FLW=[[/\b(ground|downstairs)\b/,'G']," "const FLW=[[/\b(mezz?anine|mezz)\b/,'M'],[/\b(ground|downstairs)\b/,'G'],"
# a large marketplace: the page brings this project's products and a starter set; the picker searches the rest
# through H.searchTiles, and found tiles join the catalogue (their photos load only then)
$p = Swap $p 'const TILES={};CAT.forEach(([id,' 'const TILES={};const addTiles=rows=>rows.forEach(([id,'
$p = Swap $p 'rough:{Polished:.18,Glossy:.15,Honed:.45,Matte:.7,Textured:.9}[finish]};});' 'rough:{Polished:.18,Glossy:.15,Honed:.45,Matte:.7,Textured:.9}[finish]};});addTiles(CAT);'
$p = Swap $p 'function eligible(z,t){return Object.values(TILES).filter(T=>T.uses.includes(t)' @'
let MQ='',MQIDS=null,MQBUSY=false;
function runSearch(){const q=((document.getElementById('mkq')||{}).value||'').trim();if(!q){MQ='';MQIDS=null;renderAll();return;}
  MQ=q;MQBUSY=true;renderAll();const t=sel.surf==='floor'?'floor':sel.surf==='wall'?'wall':'clad';
  Promise.resolve(H.searchTiles(q,t)).then(r=>{if(!alive)return;Object.assign(D.images||(D.images={}),r.images||{});addTiles(r.rows||[]);MQIDS=new Set((r.rows||[]).map(x=>x[0]));MQBUSY=false;FLT.all=false;renderAll();})
    .catch(()=>{if(!alive)return;MQIDS=new Set();MQBUSY=false;renderAll();});}
const searchHTML=()=>H.searchTiles?`<div class="frow"><span class="fl">Search ${D.marketTotal>Object.keys(TILES).length?`all ${D.marketTotal.toLocaleString('en-US')} marketplace products`:'the marketplace'}</span><div class="msearch"><input type="search" id="mkq" value="${esc(MQ)}" placeholder="Name, colour, supplier or code" aria-label="Search the marketplace"><button type="button" class="chip2" data-act="search">${MQBUSY?'Searching…':'Search'}</button>${MQIDS?'<button type="button" class="clear" data-act="unsearch">Clear search</button>':''}</div>${MQIDS&&!MQBUSY?`<span class="fl">${MQIDS.size?`${MQIDS.size} found for “${esc(MQ)}”`:`Nothing found for “${esc(MQ)}”`}</span>`:''}</div>`:'';
function eligible(z,t){return Object.values(TILES).filter(T=>(!MQIDS||MQIDS.has(T.id))&&T.uses.includes(t)
'@
$p = Swap $p 'let h=`<div class="mk"><div class="frow"><span class="fl">Colour</span>' 'let h=`<div class="mk">${searchHTML()}<div class="frow"><span class="fl">Colour</span>'
$p = Swap $p "document.getElementById('market').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;" "document.getElementById('market').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='mkq'){e.preventDefault();runSearch();}});document.getElementById('market').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.act==='search'){runSearch();return;}if(b.dataset.act==='unsearch'){MQ='';MQIDS=null;FLT.all=false;renderAll();return;}"
$p = [regex]::Replace($p, '(?<![.\w])addEventListener\(', 'winOn(')
$p = $p.Replace('document.addEventListener(', 'docOn(')
# the prototype indents nothing; keep its lines as they are inside the mount function

$projectOut = @"
// Project view engine, ported from the DesignEase migration prototype (reference/migration-v1.html)
// with the realism upgrade. Markup comes from ProjectView.tsx, data from Supabase (D), and changes go back through hooks (H).
// Regenerate with scripts/port-engine.ps1 rather than editing the ported block by hand.
import * as THREE from 'three';
import { buildScene, ENVS } from './scene.js';
import { addEnvironment, makePost, LUX } from './realism.js';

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
$p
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
"@
[IO.File]::WriteAllText((Join-Path $root 'src\engine\project.js'), $projectOut, $utf8)
# ---------- projectMarkup.js: the project view's HTML from hero to lightbox (877-1021) ----------
$m = Lines 877 1021
if ($m.Contains('`') -or $m.Contains('${')) { throw 'Markup contains template syntax' }
$m = Swap $m 'aria-label="3D view of Saar Villa. Drag to turn it."' 'aria-label="3D view of ${e(v.name)}. Drag to turn it."'
$m = [regex]::Replace($m, '(?s)<section class="status" aria-label="Project status">.*?</section>', '${v.statusHTML}')
$m = Swap $m '<p>Al Janabiyah villa, grouped by phase</p>' '<p>${e(v.name)}, grouped by phase</p>'
$m = [regex]::Replace($m, '(?s)(<div class="seg" role="group" aria-label="Floor" id="floors">\s*).*?(\s*</div>)', '$1$${v.floorsHTML}$2')
$m = Swap $m '<p>Rooms traced from signed drawings A-02 to A-04. Drag to turn, double-click a room to stand in it.</p>' '<p>${e(v.planNote ?? ''Rooms traced from the drawings.'')} Drag to turn, double-click a room to stand in it.</p>'
$markupOut = @"
// Project view markup, generated from the DesignEase migration prototype by scripts/port-engine.ps1.
// The engine in project.js drives these elements by id, exactly as the prototype did.
const e = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function projectMarkup(v) {
  return ``
$m
``;
}
"@
[IO.File]::WriteAllText((Join-Path $root 'src\engine\projectMarkup.js'), $markupOut, $utf8)

Write-Host "scene.js $((Get-Item (Join-Path $root 'src\engine\scene.js')).Length) bytes, project.js $((Get-Item (Join-Path $root 'src\engine\project.js')).Length) bytes"
