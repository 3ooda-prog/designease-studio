// Rebuilds src/engine/mood.js and src/engine/moodMarkup.js from the migration prototype's mood board.
// The prototype's code is kept as written; only storage, Claude, material photos and view switching are swapped,
// and the inspiration step gains Pinterest import and Claude's reading of the pictures.
import { readFileSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const L = readFileSync(join(root, "reference/migration-v1.html"), "utf8").split(/\r?\n/);
const lines = (a, b) => L.slice(a - 1, b).join("\n");
let src = lines(2276, 2605);
const swap = (a, b) => { if (!src.includes(a)) throw new Error(`Port anchor not found: ${a.slice(0, 80)}`); src = src.replace(a, b); };
const swapRe = (re, b) => { if (!re.test(src)) throw new Error(`Port anchor not found: ${re}`); src = src.replace(re, b); };

// storage: versions come from the database and are saved through the page
swap(`try{MOODS=JSON.parse(localStorage.getItem(MBK)||'null')||{};}catch(e){MOODS={};}`, "");
swap(`const mbSave=()=>{try{localStorage.setItem(MBK,JSON.stringify(MOODS));}catch(e){}};`, `const mbSave=()=>H.save(MOODS[mbKey]);`);
swapRe(/\/\/ the real project starts with two versions[\s\S]*?Object\.values\(MOODS\)\.forEach\(l=>l\.forEach\(mbNorm\)\);/, `MOODS[D.key]=(D.versions||[]).map(mbNorm);`);
// material swatches: a marketplace photo of the material when the catalogue has one
swap(`if(m&&m[2]&&typeof TEX!=='undefined'&&TEX[m[2]])return MBT[id]=TEX[m[2]].url;`, `if(m&&H.matImage){const u=H.matImage(id);if(u)return MBT[id]=u;}`);
// Claude drafts the brief through the server
swap("${window.claude?'':' hidden'}", "${H.claude?'':' hidden'}");
swap(`sample=window.claude?await window.claude.use('sample'):null;`, `sample=H.claude;`);
// photos are saved with the board, and there can be more of them now pins come in
swap(`[...files].slice(0,6-mbA.photos.length)`, `[...files].slice(0,12-mbA.photos.length)`);
swap(`<span>Up to 6. They stay on this device in this preview.</span>`, `<span>Up to 12. They're saved with the board.</span>`);
// inspiration: Pinterest pins and boards come in as pictures; Claude reads the pictures and suggests, never overwrites
swap(`<div class="mfield"><label class="mlab" for="mbLinks">Links <span class="opt">optional</span></label><input id="mbLinks" data-text="links" value="\${esc(a.links)}" placeholder="Pinterest boards, Instagram posts"></div>\`;`,
`<div class="mfield"><label class="mlab" for="mbLinks">Pinterest pins or boards <span class="opt">optional</span></label><input id="mbLinks" data-text="links" value="\${esc(a.links)}" placeholder="Paste pin or board links, one or more">
      <div class="mpins"><button type="button" class="btn sm ghostb" data-pins\${a.links.trim()&&a.photos.length<12?'':' disabled'}>Bring in the pictures</button>\${mbPinMsg?\`<span class="mph">\${esc(mbPinMsg)}</span>\`:''}</div></div>
    \${a.photos.length?\`<div class="mfield mai"><span class="mlab">What the pictures say</span>
      \${mbAi?\`<p>\${esc(mbAiText(mbAi))}</p><div class="mpins"><button type="button" class="btn sm" data-aiuse>Use these suggestions</button><button type="button" class="linkb" data-aino>Keep our answers</button></div>\`
        :\`<div class="mpins"><button type="button" class="btn sm ghostb" data-inspire\${mbAiBusy?' disabled':''}>\${mbAiBusy?'Claude is looking…':'Ask Claude to read the pictures'}</button>\${mbAiNote?\`<span class="mph">\${esc(mbAiNote)}</span>\`:''}</div>\`}</div>\`:''}\`;`);
swap(`let mbKey=null,mbProj=null,`, `let mbPinMsg='',mbAi=null,mbAiBusy=false,mbAiNote='';
const mbAiText=r=>[r.styles?.length?\`Style: \${r.styles.map(id=>(mbStyle(id)||{n:id}).n).join(' with ')}.\`:'',r.feel?.length?\`Feels \${r.feel.join(', ').toLowerCase()}.\`:'',r.mats?.length?\`Materials: \${r.mats.map(mbMatName).join(', ')}.\`:'',r.palette?.length?'A palette drawn from the pictures.':'',r.note||''].filter(Boolean).join(' ');
let mbKey=null,mbProj=null,`);
swap(`  if(b.id==='mbBack'){mbGo(mbStep-1);return;}`, `  if(b.dataset.pins!==undefined){mbPinMsg='Bringing in the pictures…';renderFlow();
    H.importPins(a.links,12-a.photos.length).then(r=>{(r.images||[]).forEach(u=>{if(a.photos.length<12)a.photos.push(u);});mbPinMsg=r.message||'';mbPhotoPalette(a.photos,p=>{mbPhotoPal=p;renderFlow();});}).catch(e=>{mbPinMsg=String(e&&e.message||e);renderFlow();});return;}
  if(b.dataset.inspire!==undefined){mbAiBusy=true;mbAiNote='';renderFlow();
    H.readInspiration(a.photos,{styles:MB_STYLES.map(s=>[s.id,s.n]),mats:MB_MATS.map(m=>[m[0],m[1]]),feel:MB_FEEL}).then(r=>{mbAi=r;mbAiBusy=false;renderFlow();}).catch(e=>{mbAiBusy=false;mbAiNote=String(e&&e.message||e);renderFlow();});return;}
  if(b.dataset.aiuse!==undefined&&mbAi){const r=mbAi;if(r.styles?.length)a.styles=r.styles.filter(id=>mbStyle(id)).slice(0,2);if(r.feel?.length)a.feel=r.feel.filter(w=>MB_FEEL.includes(w)).slice(0,3);
    (r.mats||[]).forEach(id=>{if(MB_MATS.some(m=>m[0]===id))a.mats[id]=1;});if(r.palette?.length===5){a.pal='custom';a.palette=r.palette.slice();}mbAi=null;mbAiNote='Suggestions added. Look back over Style, Feel, Palette and Materials to adjust.';renderFlow();return;}
  if(b.dataset.aino!==undefined){mbAi=null;mbAiNote='';renderFlow();return;}
  if(b.id==='mbBack'){mbGo(mbStep-1);return;}`);
// the page shows one project's board; leaving goes back through the page's own link
swapRe(/views\.mood=document\.getElementById\('v-mood'\);[\s\S]*$/, `mbKey=D.key;mbProj=D.project;mbShowOut();`);
// each new version tells the page, so the marketplace matches follow the board
swap(`list.push(v);mbSave();`, `list.push(v);mbSave();H.onVersion&&H.onVersion(v);`);

const out = `// Mood board, generated from the DesignEase migration prototype by scripts/port-mood.mjs.
// D: { key, project: { name, client, phase }, phases, versions }
// H: { save(list), claude(prompt) -> { text }, matImage(id) -> url, importPins(text, max), readInspiration(photos, options), onVersion(v) }
/* eslint-disable */
export function mountMood(D, H) {
  const PHASES = D.phases;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hexRGB=h=>{const n=parseInt(h.slice(1),16);return[n>>16,n>>8&255,n&255];};
  function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
${src}
  return { destroy() {} };
}
`;
writeFileSync(join(root, "src/engine/mood.js"), out);

// markup: the questions, live board and output (the page draws its own top bar)
const m = lines(836, 847);
if (!m.includes('id="mbFlow"') || !m.includes('id="mbOut"')) throw new Error("Mood markup moved");
writeFileSync(join(root, "src/engine/moodMarkup.js"), `// Mood board markup, generated from the DesignEase migration prototype by scripts/port-mood.mjs.
export const moodMarkup = \`
${m}
<div class="toast" id="toast" hidden role="status"></div>
\`;
`);
console.log("mood.js", out.length, "bytes");
