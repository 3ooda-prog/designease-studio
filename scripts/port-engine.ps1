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
$scene = Swap $scene 'destroy:()=>{alive=false;' 'destroy:()=>{alive=false;ro.disconnect();io.disconnect();'
$scene = Swap $scene 'function buildScene(hero,canvas,SITE,opts={}){' 'export function buildScene(hero,canvas,SITE,opts={}){
  const reduce=matchMedia(''(prefers-reduced-motion: reduce)'').matches;'
$sceneOut = @"
// 3D build-stage scene, ported unchanged from the DesignEase migration prototype (reference/migration-v1.html).
// Regenerate with scripts/port-engine.ps1. A site is described only by data; nothing is guessed.
import * as THREE from 'three128';

export const ENVS = ['dawn', 'noon', 'dusk', 'night'];

$scene
"@
[IO.File]::WriteAllText((Join-Path $root 'src\engine\scene.js'), $sceneOut, $utf8)

# ---------- project.js: hero controls, finishes plan, panel, list, command bar, phases (1106-1141, 1381-2099) ----------
$p = (Lines 1035 1036) + "`n" + (Lines 1106 1141) + "`n" + (Lines 1381 1385) + "`n" + (Lines 1448 1448) + "`n" + (Lines 1482 2034) + "`n" + (Lines 2067 2099)
$p = Swap $p 'const CURRENT = 3;' 'const CURRENT = D.site.stageNow;'
$p = Swap $p "kick.textContent='Today, week 14 of 52'" 'kick.textContent=D.weekLine'
$p = Swap $p 'const ENVS=[''dawn'',''noon'',''dusk'',''night''];' ''
$p = Swap $p 'if(window.THREE){window.__scene=buildScene(' 'if(THREE){__sc.v=buildScene('
$p = Swap $p '}else{document.getElementById(''hero'').classList.add(''no-gl'');}' '}'
$p = $p.Replace('window.__scene', '__sc.v')
$p = $p.Replace('window.THREE', 'true')
$p = Swap $p 'uses,anti])=>{' 'uses,anti,ps])=>{'
$p = Swap $p 'uses,anti:!!anti,' 'uses,anti:!!anti,ps,'
$p = Swap $p "const PAINTS=[['Warm white','#F2EDE4'],['Sand dune','#D9C7A7'],['Clay','#B9826A'],['Sage','#A3B19B'],['Stone grey','#B5B2AC'],['Night blue','#2E3A4F'],['Terracotta','#B5654A'],['Olive','#6E6B4A']];" 'const PAINTS=D.paints;'
$p = Swap $p "const choices={};let waste=.10,curFloor='G';" 'const choices=new Proxy(Object.assign({},D.choices),{set(t,k,v){t[k]=v;H.saveChoice(k,v);return true;},deleteProperty(t,k){delete t[k];H.saveChoice(k,null);return true;}});let waste=D.waste,curFloor=Object.keys(PLAN)[0];'
$p = Swap $p "const sel={zone:'G-living',surf:'floor'};" "const sel={zone:ZONES['G-living']?'G-living':Object.keys(ZONES)[0],surf:'floor'};"
$p = Swap $p 'const CX=14.7,CZ=14.25,' 'const CX=D.planCenter[0],CZ=D.planCenter[1],'
$p = Swap $p 'const plotPts=[[2.82,23.30],[28.71,23.30],[30.84,0.09],[0.14,7.39],[1.52,13.79],[2.64,21.19]];' 'const plotPts=SITES[0].plot;'
$p = Swap $p 'return {apply,enterRoom,exitRoom,inRoom:()=>room,setHover:id=>{hover=id;}};' 'return {apply,enterRoom,exitRoom,inRoom:()=>room,setHover:id=>{hover=id;},dispose:()=>{try{R.dispose();R.forceContextLoss();}catch(e){}}};'
$p = Swap $p '<span class="pr">BD ${T.rate} per m²</span>' '<span class="pr">${T.ps===''tbc''?''Price TBC'':''BD ''+T.rate+'' per m²''}</span>'
$p = Swap $p 'across 3 floors' 'across ${Object.keys(PLAN).length} floor${Object.keys(PLAN).length>1?''s'':''''}'
$p = Swap $p 'waste=+b.dataset.w;' 'waste=+b.dataset.w;H.saveWaste(waste);'
$p = Swap $p "document.getElementById('sendBtn').addEventListener('click',e=>{e.currentTarget.textContent='Sent to DesignEase sourcing';e.currentTarget.disabled=true;});" "document.getElementById('sendBtn').addEventListener('click',e=>{const btn=e.currentTarget;btn.disabled=true;btn.textContent='Sending…';H.requestQuote(quoteItems()).then(ok=>{btn.textContent=ok?'Sent to DesignEase sourcing':'Could not send. Try again';btn.disabled=!!ok;});});"
$p = Swap $p "async function askClaude(text){const sample=window.claude?await window.claude.use('sample'):null;if(!sample)return null;" 'async function askClaude(text){const sample=H.claude;if(!sample)return null;'
$p = Swap $p 'const PROJ=SITES[0];' 'const PROJ=D.site;'
$p = [regex]::Replace($p, '(?<![.\w])addEventListener\(', 'winOn(')
$p = $p.Replace('document.addEventListener(', 'docOn(')
# the prototype indents nothing; keep its lines as they are inside the mount function

$projectOut = @"
// Project view engine, ported from the DesignEase migration prototype (reference/migration-v1.html).
// Markup comes from ProjectView.tsx, data from Supabase (D), and changes go back through hooks (H).
// Regenerate with scripts/port-engine.ps1 rather than editing the ported block by hand.
import * as THREE from 'three128';
import { buildScene, ENVS } from './scene.js';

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
