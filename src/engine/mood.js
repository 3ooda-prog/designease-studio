// Mood board, generated from the DesignEase migration prototype by scripts/port-mood.mjs.
// D: { key, project: { name, client, phase }, phases, versions }
// H: { save(list), claude(prompt) -> { text }, matImage(id) -> url, importPins(text, max), readInspiration(photos, options), onVersion(v) }
/* eslint-disable */
export function mountMood(D, H) {
  const PHASES = D.phases;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hexRGB=h=>{const n=parseInt(h.slice(1),16);return[n>>16,n>>8&255,n&255];};
  function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const MB_MATS=[['marble','Carrara marble','C03'],['travertine','Travertine','C07'],['oak','Light oak','C13'],['walnut','Walnut','C14'],['zellige','Zellige','W02'],['terrazzo','Terrazzo','C11'],
  ['micro','Microcement','K04'],['limewash','Limewash plaster',null],['brass','Brushed brass',null],['linen','Linen',null],['rattan','Rattan cane',null],['terracotta','Terracotta','W03']];
const MB_STYLES=[
  {id:'warm',n:'Warm minimal',d:'Soft plaster, pale oak, quiet lines.',pal:['#F2EDE4','#D9C7A7','#B9A58A','#8A7A66','#3B3631'],mats:['limewash','oak','linen']},
  {id:'arab',n:'Contemporary Arabian',d:'Arches, carved screens, brass and stone.',pal:['#EFE6D8','#C9A57A','#8C5A3E','#2F3B3A','#B99659'],mats:['travertine','zellige','brass']},
  {id:'japandi',n:'Japandi',d:'Low, calm, natural and uncluttered.',pal:['#EDE9E2','#C8BFAE','#8C8577','#4A4741','#2B2A28'],mats:['oak','rattan','micro']},
  {id:'classic',n:'Modern classic',d:'Marble, panelling and tailored detail.',pal:['#F4F2EE','#E0DCD5','#9A9A96','#262626','#B99659'],mats:['marble','walnut','brass']},
  {id:'med',n:'Mediterranean',d:'Sunlit whites, clay and woven texture.',pal:['#F6F1E8','#E3C9A8','#B5654A','#6E7F8F','#6E6B4A'],mats:['terracotta','limewash','rattan']},
  {id:'bold',n:'Bold contemporary',d:'Deep colour, strong contrast, graphic stone.',pal:['#EDEBE7','#22406A','#B86A47','#1F1F21','#C9CDD1'],mats:['terrazzo','micro','brass']}];
const MB_PALS=[['desert','Desert dune',['#F3EEE6','#E2D3BC','#C7A982','#9C7A57','#4A3B2E']],['court','Courtyard',['#F1EBE1','#D7C3A3','#8FA08A','#5E6E5B','#2F3A33']],
  ['stone','Stone and ink',['#F2F1EE','#D6D3CD','#A29E96','#4D4C49','#1E1F22']],['olive','Olive grove',['#F2EEE3','#D8D0B5','#A3A57E','#6E6B4A','#3D3A2A']],
  ['coast','Gulf coast',['#F5F3EE','#DCE3E3','#9DB4B8','#4F7280','#22406A']],['night','Night majlis',['#E9E2D6','#B99659','#7A3E2E','#2E3A4F','#17191D']]];
const MB_FEEL=['Calm','Warm','Airy','Grounded','Refined','Cosy','Fresh','Earthy','Formal','Playful','Bold','Dramatic'];
const MB_NEVER=['Cold','Busy','Flashy','Dark','Sterile','Cramped'];
const MB_SPACES=['Majlis','Living','Dining','Kitchen','Dirty kitchen','Master suite','Bedrooms','Guest suite','Bathrooms','Maid’s room','Laundry','Prayer room','Office','Gym','Kids’ play','Outdoor and garden','Pool'];
const MB_SPACE_GROUPS=[['Reception',['Majlis','Living','Dining','Guest suite']],['Family',['Kitchen','Dirty kitchen','Kids’ play','Gym','Office','Prayer room']],['Private',['Master suite','Bedrooms','Bathrooms']],['Service',['Maid’s room','Laundry']],['Outside',['Outdoor and garden','Pool']]];
const MB_EXTRAS=['Lots of storage','Lift or step-free access','Cinema room','Outdoor kitchen','Wudu area','Driver’s room'];
const MB_NOGO=['Open kitchen','Dark walls','Carpet','High-maintenance stone','Glossy finishes','Busy patterns','Cold white light','Exposed shelving','Visible clutter','Guests passing bedrooms'];
const MB_LIFE=['Young children','Teenagers','Grown children who visit','Grandparents nearby','Works from home','Travels often'];
const MB_FUTURE=[['more','More children likely','Plan one flexible room.'],['parents','Parents may move in','A ground-floor suite, step-free.'],['leaving','Children leave within ten years','Rooms that convert later.'],['same','Staying as it is','Plan for today’s family.']];
const MB_GATHER=[['Friday family lunch','The whole family, every week','#D9B98C'],['Ramadan ghabga','Late nights, food until suhoor','#7A3E2E'],['Eid open house','Hundreds of short visits in a day','#B99659'],['Daily diwaniya','Friends drop in most evenings','#5E6E5B'],['Women’s gatherings','Separate, often at the same time','#B5654A'],['Formal visits','Guests who should see only the majlis','#2F3B3A'],['Children’s parties','Noise, garden, cake','#A3B19B'],['Quiet dinners for six','Close friends at the table','#9C7A57']];
const MB_PAIRS=[['open','Arched openings','Straight, clean openings'],['wood','Warm wood','Pale stone'],['pattern','Pattern and craft','Plain and quiet'],['layer','Layered and collected','Pared back'],['metal','Brass','Black metal']];
const MB_LIGHT={airy:['Bright and airy','Sheer curtains, white light, open views','linear-gradient(160deg,#FBF8F2 0%,#EDF0F0 55%,#DCE3E6 100%)',20],golden:['Warm and golden','Low sun, lamps on early, honeyed walls','linear-gradient(160deg,#F6E4C2 0%,#E2B57A 55%,#B97D4B 100%)',50],moody:['Soft and moody','Deep colour, pools of light, evening feel','linear-gradient(160deg,#5B4A3C 0%,#3A3029 55%,#1F1B18 100%)',80]};
const MB_SPEND=['Majlis','Kitchen','Master suite','Living','Bedrooms','Bathrooms','Outdoor','Lighting'];
const MB_START={land:['Bare land','Nothing built yet. We shape the whole home.'],build:['New build','Drawings or structure exist; interiors are open.'],reno:['Renovation','A lived-in home that needs to change.'],rooms:['A few rooms','A focused refresh of selected spaces.']};
const MB_FRESH=['begin','people','gather','day','style','instincts','feel','palette','materials','inspiration','practical'];
const SEC={begin:'Starting point',people:'Household',gather:'Gathering',day:'Everyday',style:'Style',instincts:'Instincts',feel:'Feel',palette:'Palette',materials:'Materials',inspiration:'Inspiration',practical:'Practical',why:'Why now',review:'Review',confirm:'Compare'};
const MB_REASONS=[['visit','A showroom or site visit','Seeing things in person changed something.',['materials','palette','instincts']],['budget','The budget moved','Up or down, it changes where we spend.',['practical']],
  ['family','The family changed','A new child, parents moving in, more staff.',['people','gather','day']],['drawings','The drawings raised questions','Room sizes or the layout need rethinking.',['begin','day','gather']],
  ['taste','Their taste has shifted','Something new caught their eye.',['style','instincts','feel','palette']],['gate','A phase gate check','Confirm the board still holds before the next gate.',[]]];
// small line drawings for the option cards
const svgW=(b,w=72,h=48)=>`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">${b}</svg>`;
const MB_ART={land:svgW('<path d="M8 40 14 8 62 12 66 38Z" stroke-dasharray="3 3"/><circle cx="8" cy="40" r="2" fill="currentColor"/><circle cx="14" cy="8" r="2" fill="currentColor"/><circle cx="62" cy="12" r="2" fill="currentColor"/><circle cx="66" cy="38" r="2" fill="currentColor"/>'),
  build:svgW('<path d="M8 40 14 8 62 12 66 38Z" stroke-dasharray="3 3"/><path d="M24 34V20h26v14Z"/><path d="M24 20l13-7 13 7" stroke-dasharray="2 2"/>'),
  reno:svgW('<path d="M18 40V20L36 8l18 12v20Z"/><path d="M30 40V30h12v10"/><path d="M58 10l4-4M60 16h5M54 6V2" stroke="var(--leather)"/>'),
  rooms:svgW('<path d="M8 8h56v32H8Z"/><path d="M30 8v32M8 24h22M48 8v32"/><rect x="31" y="9" width="16" height="30" fill="var(--leather)" fill-opacity=".22" stroke="none"/>'),
  sep:svgW('<path d="M6 10h26v28H6Z"/><path d="M40 10h26v28H40Z"/><path d="M14 38v6M56 10V4" stroke="var(--leather)" stroke-width="2"/>'),
  one:svgW('<path d="M8 10h56v28H8Z"/><path d="M34 38v6" stroke="var(--leather)" stroke-width="2"/>'),
  open:svgW('<path d="M8 8h56v18H36v16H8Z"/><path d="M20 42v4" stroke="var(--leather)" stroke-width="2"/>')};
function pairArt(id,side){const T=k=>`url(${mbTex(k)})`;
  if(id==='open')return`<span class="pa" style="background-image:${T('limewash')}"><i class="${side==='a'?'arch':'rect'}"></i></span>`;
  if(id==='wood')return`<span class="pa" style="background-image:${T(side==='a'?'walnut':'travertine')}"></span>`;
  if(id==='pattern')return`<span class="pa" style="background-image:${T(side==='a'?'zellige':'limewash')}"></span>`;
  if(id==='layer')return side==='a'?`<span class="pa lay" style="background-image:${T('linen')}"><i style="background-image:${T('walnut')}"></i><i style="background-image:${T('rattan')}"></i><i style="background-image:${T('brass')}"></i></span>`:`<span class="pa" style="background-image:${T('linen')}"></span>`;
  return side==='a'?`<span class="pa" style="background-image:${T('brass')}"></span>`:`<span class="pa" style="background:linear-gradient(135deg,#3A3A3A,#1B1B1B 60%,#2C2C2C)"></span>`;}

/* ---- textures: catalogue tiles where we stock them, generated surfaces for the rest ---- */
const MBT={};
function mbTex(id){if(MBT[id])return MBT[id];const m=MB_MATS.find(x=>x[0]===id);if(m&&H.matImage){const u=H.matImage(id);if(u)return MBT[id]=u;}
  const c=document.createElement('canvas');c.width=c.height=320;const x=c.getContext('2d'),r=rng(id.length*131+id.charCodeAt(0));
  const blobs=(n,cols,a)=>{for(let k=0;k<n;k++){const gx=r()*320,gy=r()*320,rr=40+r()*120,g=x.createRadialGradient(gx,gy,0,gx,gy,rr);g.addColorStop(0,`rgba(${cols[k%cols.length]},${a})`);g.addColorStop(1,`rgba(${cols[k%cols.length]},0)`);x.fillStyle=g;x.fillRect(0,0,320,320);}};
  if(id==='limewash'){x.fillStyle='#E7DECF';x.fillRect(0,0,320,320);blobs(40,['255,255,255','170,150,125','230,215,195'],.16);for(let k=0;k<1400;k++){x.fillStyle=r()<.5?'rgba(0,0,0,.025)':'rgba(255,255,255,.05)';x.fillRect(r()*320,r()*320,2,2);}}
  else if(id==='brass'){const g=x.createLinearGradient(0,0,320,320);g.addColorStop(0,'#8E6A33');g.addColorStop(.35,'#D7B46E');g.addColorStop(.55,'#B8924F');g.addColorStop(.8,'#E3C584');g.addColorStop(1,'#9A763A');x.fillStyle=g;x.fillRect(0,0,320,320);
    for(let k=0;k<420;k++){x.strokeStyle=r()<.5?'rgba(255,240,200,.10)':'rgba(70,45,10,.10)';x.lineWidth=.6;const y=r()*320;x.beginPath();x.moveTo(0,y);x.lineTo(320,y+(r()-.5)*4);x.stroke();}}
  else if(id==='linen'){x.fillStyle='#D9CFBF';x.fillRect(0,0,320,320);for(let k=0;k<320;k+=2){x.fillStyle=`rgba(${r()<.5?'120,105,85':'250,245,235'},${.08+r()*.12})`;x.fillRect(0,k,320,1);x.fillStyle=`rgba(${r()<.5?'120,105,85':'250,245,235'},${.06+r()*.1})`;x.fillRect(k,0,1,320);}blobs(10,['255,255,255','140,120,95'],.08);}
  else if(id==='rattan'){x.fillStyle='#3A2A1A';x.fillRect(0,0,320,320);x.lineCap='round';const s=20;
    for(let i=-1;i<18;i++)for(let j=-1;j<18;j++){const cx=i*s,cy=j*s;x.strokeStyle=`rgb(${200+r()*25|0},${160+r()*20|0},${100+r()*20|0})`;x.lineWidth=5;
      x.beginPath();x.moveTo(cx,cy+s/2);x.lineTo(cx+s,cy+s/2);x.stroke();x.beginPath();x.moveTo(cx+s/2,cy);x.lineTo(cx+s/2,cy+s);x.stroke();
      x.lineWidth=3.5;x.strokeStyle=`rgba(${215+r()*20|0},${175+r()*20|0},${115},.95)`;x.beginPath();x.moveTo(cx,cy);x.lineTo(cx+s,cy+s);x.stroke();x.beginPath();x.moveTo(cx+s,cy);x.lineTo(cx,cy+s);x.stroke();}}
  else{x.fillStyle='#ccc';x.fillRect(0,0,320,320);}
  return MBT[id]=c.toDataURL('image/jpeg',.86);}
const mbMatName=id=>(MB_MATS.find(m=>m[0]===id)||[,id])[1];

/* ---- state ---- */
const MBK='de-moodboards-v2';let MOODS={};
const mbBlank=()=>({start:'build',spaces:['Majlis','Living','Dining','Kitchen','Master suite','Bedrooms','Bathrooms'],adults:2,kids:0,elders:0,staff:0,beds:3,pets:false,lifeStage:[],future:'same',
  guests:'monthly',majlis:'one',gather:20,gatherings:[],morning:'',evening:'',cook:'every',cookWho:'family',privacy:50,extras:[],
  styles:[],blend:60,inst:{},feel:[],never:'',lightMood:'golden',light:50,pal:'',palette:MB_PALS[0][2].slice(),mats:{},photos:[],links:'',words:'',budget:'',spend:{},timeline:'',nogos:[],nogoText:'',note:'',brief:''});
const mbNorm=v=>{v.a=Object.assign(mbBlank(),v.a);return v;};

const mbSave=()=>H.save(MOODS[mbKey]);
let mbPinMsg='',mbAi=null,mbAiBusy=false,mbAiNote='';
const mbAiText=r=>[r.styles?.length?`Style: ${r.styles.map(id=>(mbStyle(id)||{n:id}).n).join(' with ')}.`:'',r.feel?.length?`Feels ${r.feel.join(', ').toLowerCase()}.`:'',r.mats?.length?`Materials: ${r.mats.map(mbMatName).join(', ')}.`:'',r.palette?.length?'A palette drawn from the pictures.':'',r.note||''].filter(Boolean).join(' ');
let mbKey=null,mbProj=null,mbA=null,mbStep=0,mbVer=0,mbFrom='project',mbSteps=MB_FRESH.slice(),mbRev=false,mbBase=null,mbWhy=[],mbPick=new Set();
MOODS[D.key]=(D.versions||[]).map(mbNorm);

/* ---- derived ---- */
const mbStyle=id=>MB_STYLES.find(s=>s.id===id);
function mbTitle(a){if(!a.feel.length)return'Still taking shape.';const f=a.feel.map((w,i)=>i?w.toLowerCase():w);return f.length>1?f.slice(0,-1).join(', ')+' and '+f[f.length-1]+'.':f[0]+'.';}
function mbProgramme(a){const P=[];const sp=new Set(a.spaces),ex=new Set(a.extras),g=new Set(a.gatherings),big=g.has('Ramadan ghabga')||g.has('Eid open house');
  if(sp.has('Majlis')){const priv=a.privacy>=65?'; no view into family areas':'';
    if(a.majlis==='sep'){P.push(['Majlis, men’s','1',`Seats about ${a.gather}; own entrance and guest WC${priv}${big?'; opens to the garden for Eid and Ramadan':''}`]);P.push(['Majlis, women’s','1','Close to the kitchen for serving'+(g.has('Women’s gatherings')?'; used at the same time as the men’s':'')]);}
    else if(a.majlis==='one')P.push(['Majlis','1',`Seats about ${a.gather}; guest WC nearby${priv}${g.has('Women’s gatherings')?'; can be divided for women’s gatherings':''}`]);}
  if(sp.has('Living')||a.majlis==='open')P.push(['Family living','1',a.majlis==='open'?`Hosts guests too; seats about ${a.gather}`:a.evening==='together'?'Where the family spends evenings; the largest family room':'The everyday room']);
  if(sp.has('Dining'))P.push(['Dining','1',g.has('Friday family lunch')||a.guests==='weekly'||a.guests==='often'?`Table for ${Math.min(24,Math.max(8,Math.round(a.gather/6)*2))}, extendable for Fridays`:'Table for 8']);
  if(sp.has('Kitchen'))P.push(['Kitchen','1',a.cook==='heavy'?'Closed, with a dirty kitchen behind':a.cook==='light'?'Can be open to the living':'With a walk-in pantry']);
  if(sp.has('Dirty kitchen')||a.cook==='heavy')P.push(['Dirty kitchen','1','Ventilated, next to the service entry'+(a.cookWho!=='family'?'; staff work here daily':'')]);
  if(sp.has('Master suite'))P.push(['Master suite','1','Bedroom, bath and dressing']);
  const other=Math.max(0,a.beds-(sp.has('Master suite')?1:0));if(other)P.push(['Bedrooms',String(other),(a.kids?`${a.kids} for children, each with a bath where possible`:'Each with a bath where possible')+(a.future==='more'?'; one flexible for a future child':a.future==='leaving'?'; easy to convert later':'')]);
  if(a.elders||a.future==='parents')P.push(['Ground-floor suite','1',a.elders?'Step-free, with an accessible bath':'For parents later; step-free, with an accessible bath']);
  if(sp.has('Guest suite'))P.push(['Guest suite','1','Away from family bedrooms']);
  if(a.staff)P.push(['Maid’s room',String(a.staff),'With bath, near laundry and service entry']);
  if(sp.has('Laundry'))P.push(['Laundry','1','Drying yard if possible']);
  const lf=new Set(a.lifeStage);
  [['Prayer room','Prayer room','Qibla-aligned, quiet'],['Office','Office','Natural light, a door that closes'],['Gym','Gym','Rubber floor, good ventilation'],['Kids’ play','Play room','Visible from the kitchen or living']].forEach(([k,n,d])=>{if(sp.has(k)||(k==='Office'&&lf.has('Works from home')))P.push([n,'1',d]);});
  [['Cinema room','Cinema','No windows, acoustic finish'],['Lift or step-free access','Lift','Serves every floor'],['Outdoor kitchen','Outdoor kitchen','Shaded, near the garden'],['Lots of storage','Storage','Store rooms on each floor'],['Wudu area','Wudu area','By the prayer room or majlis'],['Driver’s room','Driver’s room','By the service entry']].forEach(([k,n,d])=>{if(ex.has(k))P.push([n,'1',d]);});
  if(sp.has('Outdoor and garden'))P.push(['Garden and terraces','—',(g.has('Children’s parties')?'Lawn for children; ':'')+'shade for summer evenings']);if(sp.has('Pool'))P.push(['Pool','1','Visible from the family living']);
  return P;}
const mbGuests={rarely:'Rarely hosts',monthly:'Hosts about monthly',weekly:'Hosts every week',often:'Hosts most nights'};
const mbCook={light:'Light cooking',every:'Everyday family cooking',heavy:'Heavy cooking'};
const mbLeans=a=>MB_PAIRS.filter(([id])=>a.inst[id]).map(([id,x,y])=>a.inst[id]==='a'?x:y);
const mbMaj={sep:'Separate men’s and women’s majlis',one:'One family majlis',open:'No majlis, open living'};
function mbBrief(a,p){const st=a.styles.map(mbStyle).filter(Boolean);
  return `${p.client&&p.client!=='Client to add'&&p.client!=='Sample project'?p.client.split(' ')[0]+'’s household':'The household'} is ${a.adults} adult${a.adults===1?'':'s'}${a.kids?`, ${a.kids} child${a.kids>1?'ren':''}`:''}${a.elders?`, ${a.elders} elder${a.elders>1?'s':''}`:''}${a.staff?` and ${a.staff} live-in staff`:''}. ${mbGuests[a.guests]}, ${a.gather?`up to ${a.gather} guests`:''}, with ${mbMaj[a.majlis].charAt(0).toLowerCase()+mbMaj[a.majlis].slice(1)}. ${st.length?`The look leads with ${st[0].n}${st[1]?`, ${a.blend}/${100-a.blend} with ${st[1].n}`:''}`:'The look is still open'}${a.feel.length?`, and should feel ${a.feel.map(w=>w.toLowerCase()).join(', ')}`:''}.`;}

/* ---- the board ---- */
function boardHTML(a,p,meta,mini){
  const st=a.styles.map(mbStyle).filter(Boolean),pal=a.palette,loved=Object.keys(a.mats).filter(k=>a.mats[k]===1),avoid=Object.keys(a.mats).filter(k=>a.mats[k]===-1);
  const heroMat=loved[0]||(st[0]&&st[0].mats[0])||'limewash';
  const hero=a.photos[0]?`<img src="${a.photos[0]}" alt="Client inspiration photo">`:`<img src="${mbTex(heroMat)}" alt="${mbMatName(heroMat)}">`;
  const swatches=loved.length?loved:(st[0]?st[0].mats:[]);
  const photos=a.photos.slice(1,5);
  const prog=mbProgramme(a);
  return `<article class="board2${mini?' mini':''}" style="--p0:${pal[0]};--p3:${pal[3]};--p4:${pal[4]}">
    <header class="bh"><div class="bh-l"><span class="eyebrow">${esc(p.name)} · Mood board${meta?` · v${meta.v} · ${PHASES[meta.phase].n}`:''}</span><h2 class="btitle">${esc(mbTitle(a))}</h2>
      <p class="bsub">${st.length?st.map((s,i)=>`<span>${s.n}${st.length>1?` <em>${i?100-a.blend:a.blend}%</em>`:''}</span>`).join('<i>+</i>'):'<span>Style still open</span>'}</p>
      ${mbLeans(a).length?`<p class="bleans">${mbLeans(a).map(l=>`<span>${l}</span>`).join('')}</p>`:''}</div>
      ${st.length>1?`<div class="blend" aria-label="Style blend"><b style="width:${a.blend}%"></b></div>`:''}</header>
    <div class="bgrid">
      <figure class="bhero">${hero}<figcaption>${a.photos[0]?'From the client':mbMatName(heroMat)}</figcaption></figure>
      <div class="bpal">${pal.map(h=>{const c=hexRGB(h),l=.3*c[0]+.59*c[1]+.11*c[2];return`<div class="sw" style="background:${h};color:${l>150?'#1A1A1A':'#FFFFFF'}"><span>${h}</span></div>`;}).join('')}</div>
      <div class="bmats">${swatches.slice(0,4).map(m=>`<figure><img src="${mbTex(m)}" alt=""><figcaption>${mbMatName(m)}</figcaption></figure>`).join('')}${photos.map(u=>`<figure><img src="${u}" alt="Client inspiration photo"><figcaption>Inspiration</figcaption></figure>`).join('')}</div>
      <blockquote class="bquote">${a.words?`“${esc(a.words)}”<cite>In ${p.client&&!/to add|Sample/.test(p.client)?esc(p.client.split(' ')[0])+'’s':'the client’s'} words</cite>`:'<span class="mph">The client’s own words appear here.</span>'}</blockquote>
      <div class="blive"><h4>How they live</h4><ul>
        <li><b>${a.adults+a.kids+a.elders}</b> at home${a.kids?`, ${a.kids} child${a.kids>1?'ren':''}`:''}${a.elders?`, ${a.elders} elder${a.elders>1?'s':''}`:''}${a.staff?`, ${a.staff} staff`:''}${a.pets?', pets':''}</li>
        <li>${mbGuests[a.guests]}, up to <b>${a.gather}</b>${a.gatherings.length?`: ${esc(a.gatherings.slice(0,3).join(', '))}`:''}</li><li>${mbMaj[a.majlis]}</li><li>${mbCook[a.cook]}${a.cookWho==='staff'?', by staff':a.cookWho==='both'?', family and staff':''}</li>
        ${a.future&&a.future!=='same'?`<li>Next ten years: ${MB_FUTURE.find(f=>f[0]===a.future)[1].toLowerCase()}</li>`:''}
        <li>${MB_LIGHT[a.lightMood][0]}${a.never?`, never ${a.never.toLowerCase()}`:''}</li></ul></div>
      <div class="bavoid"><h4>Avoid</h4>${(a.nogos.length||avoid.length||a.nogoText)?`<ul>${a.nogos.map(n=>`<li>${esc(n)}</li>`).join('')}${avoid.map(m=>`<li>${mbMatName(m)}</li>`).join('')}${a.nogoText?`<li>${esc(a.nogoText)}</li>`:''}</ul>`:'<p class="mph">Nothing ruled out yet.</p>'}</div>
    </div>
    ${mini?'':`<section class="bprog"><div class="bprog-h"><h4>What this hands to the drawings</h4><p>The room programme the architect draws from. Once plans are uploaded, each line is checked against them.</p></div>
      <table><thead><tr><th>Space</th><th>Count</th><th>Notes</th></tr></thead><tbody>${prog.map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table>
      <dl class="bfoot"><div><dt>Starting point</dt><dd>${MB_START[a.start][0]}</dd></div><div><dt>Budget for interiors</dt><dd>${esc(a.budget||'To discuss')}</dd></div><div><dt>Timeline</dt><dd>${esc(a.timeline||'To discuss')}</dd></div><div><dt>Spend on</dt><dd>${Object.keys(a.spend).filter(k=>a.spend[k]===1).join(', ')||'Evenly'}</dd></div></dl></section>`}
  </article>`;}

/* ---- comparing versions ---- */
function mbDiff(o,n){const L=[],nm=a=>a.styles.map(s=>mbStyle(s).n).join(' + ')||'none';
  if(nm(o)!==nm(n)||o.blend!==n.blend)L.push(`Style: ${nm(o)} → ${nm(n)}${n.styles.length>1?` (${n.blend}/${100-n.blend})`:''}`);
  const pn=a=>(MB_PALS.find(p=>p[0]===a.pal)||[,'custom'])[1];if(o.palette.join()!==n.palette.join())L.push(`Palette: ${pn(o)} → ${pn(n)}`);
  const add=(x,y)=>y.filter(v=>!x.includes(v)),fo=o.feel,fn=n.feel;if(add(fo,fn).length||add(fn,fo).length)L.push(`Feel: ${fo.join(', ')||'none'} → ${fn.join(', ')||'none'}`);
  const lv=a=>Object.keys(a.mats).filter(k=>a.mats[k]===1),av=a=>Object.keys(a.mats).filter(k=>a.mats[k]===-1);
  const ml=add(lv(o),lv(n)),mr=add(lv(n),lv(o));if(ml.length||mr.length)L.push(`Materials: ${ml.length?'added '+ml.map(mbMatName).join(', ').toLowerCase():''}${ml.length&&mr.length?'; ':''}${mr.length?'dropped '+mr.map(mbMatName).join(', ').toLowerCase():''}`);
  const ng=add(o.nogos.concat(av(o).map(mbMatName)),n.nogos.concat(av(n).map(mbMatName)));if(ng.length)L.push(`Now avoiding: ${ng.join(', ').toLowerCase()}`);
  [['beds','Bedrooms'],['staff','Staff'],['gather','Guests at once'],['kids','Children']].forEach(([k,l])=>{if(o[k]!==n[k])L.push(`${l}: ${o[k]} → ${n[k]}`);});
  if(o.majlis!==n.majlis)L.push(`Majlis: ${mbMaj[o.majlis]} → ${mbMaj[n.majlis].toLowerCase()}`);if(o.cook!==n.cook)L.push(`Kitchen: ${mbCook[o.cook].toLowerCase()} → ${mbCook[n.cook].toLowerCase()}`);
  const ex=add(o.extras,n.extras);if(ex.length)L.push(`New needs: ${ex.join(', ').toLowerCase()}`);
  if(o.budget!==n.budget)L.push(`Budget: ${o.budget||'open'} → ${n.budget||'open'}`);
  if(n.photos.length!==o.photos.length)L.push(`Inspiration photos: ${o.photos.length} → ${n.photos.length}`);
  const ga=add(o.gatherings,n.gatherings),gr=add(n.gatherings,o.gatherings);if(ga.length||gr.length)L.push(`Gatherings: ${ga.length?'added '+ga.join(', '):''}${ga.length&&gr.length?'; ':''}${gr.length?'dropped '+gr.join(', '):''}`);
  if(o.never!==n.never)L.push(`Must never feel: ${o.never||'not set'} → ${(n.never||'not set').toLowerCase()}`);
  if(o.future!==n.future){const f=k=>(MB_FUTURE.find(x=>x[0]===k)||[,'not asked'])[1].toLowerCase();L.push(`Next ten years: ${f(o.future)} → ${f(n.future)}`);}
  MB_PAIRS.forEach(([id,x,y])=>{if(o.inst[id]&&n.inst[id]&&o.inst[id]!==n.inst[id])L.push(`Instinct: ${o.inst[id]==='a'?x:y} → ${(n.inst[id]==='a'?x:y).toLowerCase()}`);});
  if(o.lightMood!==n.lightMood)L.push(`Light: ${MB_LIGHT[o.lightMood][0]} → ${MB_LIGHT[n.lightMood][0].toLowerCase()}`);
  if(o.cookWho!==n.cookWho)L.push(`Who cooks: ${o.cookWho} → ${n.cookWho}`);
  const sp=a=>Object.keys(a.spend).filter(k=>a.spend[k]===1);const sa=add(sp(o),sp(n));if(sa.length)L.push(`Now spending on: ${sa.join(', ').toLowerCase()}`);
  return L;}

/* ---- the guided flow ---- */
const chipsM=(name,list,sel)=>`<div class="mchips">${list.map(v=>`<button type="button" class="mchip" data-tog="${name}" data-v="${esc(v)}" aria-pressed="${sel.includes(v)}">${esc(v)}</button>`).join('')}</div>`;
const stepper=(k,l,min,max)=>`<div class="mstep"><span>${l}</span><div><button type="button" data-inc="${k}" data-d="-1" aria-label="Fewer ${l.toLowerCase()}"${mbA[k]<=min?' disabled':''}>−</button><b>${mbA[k]}</b><button type="button" data-inc="${k}" data-d="1" aria-label="More ${l.toLowerCase()}"${mbA[k]>=max?' disabled':''}>+</button></div></div>`;
const choice=(k,opts,cls='')=>`<div class="mopts ${cls}" role="radiogroup">${opts.map(([v,t,d,art])=>`<button type="button" class="mopt${art?' hasart':''}" role="radio" data-set="${k}" data-v="${v}" aria-checked="${mbA[k]===v}">${art?`<span class="mart">${art}</span>`:''}<span class="mtx"><b>${t}</b>${d?`<small>${d}</small>`:''}</span></button>`).join('')}</div>`;
const mHead=(q,lead)=>`<h3 class="mq" tabindex="-1">${q}</h3><p class="mlead">${lead}</p>`;
function mbSum(id,a){const L=a=>a.join(', ');switch(id){
  case'begin':return`${MB_START[a.start][0]} · ${a.spaces.length} spaces in scope`;
  case'people':return`${a.adults+a.kids+a.elders} at home${a.staff?`, ${a.staff} staff`:''} · ${a.beds} bedrooms · ${(MB_FUTURE.find(f=>f[0]===a.future)||[,''])[1]}`;
  case'gather':return`${mbMaj[a.majlis]} · up to ${a.gather}${a.gatherings.length?' · '+L(a.gatherings.slice(0,2)):''}`;
  case'day':return`${mbCook[a.cook]}${a.cookWho!=='family'?`, ${a.cookWho==='staff'?'by staff':'family and staff'}`:''} · privacy ${a.privacy>=65?'strict':a.privacy<=35?'relaxed':'balanced'}`;
  case'style':return a.styles.map(mbStyle).map((s,i)=>`${s.n}${a.styles.length>1?` ${i?100-a.blend:a.blend}%`:''}`).join(' + ')||'Not chosen';
  case'instincts':return L(mbLeans(a))||'Not asked yet';
  case'feel':return`${L(a.feel)||'No words yet'} · ${MB_LIGHT[a.lightMood][0].toLowerCase()}`;
  case'palette':return`<span class="rdots">${a.palette.map(h=>`<i style="background:${h}"></i>`).join('')}</span>`;
  case'materials':{const l=Object.keys(a.mats).filter(k=>a.mats[k]===1).map(mbMatName);return l.length?'Loves '+L(l).toLowerCase():'Nothing chosen';}
  case'inspiration':return`${a.photos.length} photo${a.photos.length===1?'':'s'}${a.words?' · their own words':''}`;
  case'practical':return`${a.budget||'Budget open'} · ${a.timeline||'no date'} · ${a.nogos.length} ruled out`;}return'';}
function stepHTML(){const a=mbA,p=mbProj,id=mbSteps[mbStep];const cn=p.client&&!/to add|Sample/.test(p.client)?p.client.split(' ')[0]:'the client';
  switch(id){
  case'why':return mHead('What brings us back to the board?',`The last version is v${mbVer}, from ${new Date(mbBase.date+'T12:00').toLocaleDateString('en-GB',{month:'long',year:'numeric'})}. Pick what’s happened since; we’ll suggest what to revisit.`)+
    `<div class="mreasons">${MB_REASONS.map(([k,t,d])=>`<button type="button" class="mopt" data-reason="${k}" aria-pressed="${mbWhy.includes(k)}"><span class="mtx"><b>${t}</b><small>${d}</small></span></button>`).join('')}</div>
    <div class="mfield"><label class="mlab" for="mbNote">In a sentence, what happened?</label><input id="mbNote" data-text="note" value="${esc(a.note)}" placeholder="e.g. Saw travertine at the showroom and want it warmer than the samples"></div>`;
  case'review':return mHead('Here’s what we know. What’s changed?','Everything marked “Revisit” gets its questions again. The rest carries over as it is.')+
    `<ul class="mreview">${MB_FRESH.map(s=>{const on=mbPick.has(s);return`<li class="${on?'on':''}"><div><span class="rs">${SEC[s]}</span><span class="rv">${mbSum(s,a)}</span></div>
      <div class="seg mini" role="group" aria-label="${SEC[s]}"><button type="button" data-sec="${s}" data-v="0" aria-pressed="${!on}">Still right</button><button type="button" data-sec="${s}" data-v="1" aria-pressed="${on}">Revisit</button></div></li>`;}).join('')}</ul>`;
  case'confirm':{const d=mbDiff(mbBase.a,a);return mHead('Before and after.',d.length?`${d.length} change${d.length>1?'s':''} from v${mbVer}. Check them with ${esc(cn)} before saving.`:`Nothing has changed since v${mbVer}. Saving records that the board still holds at this phase.`)+
    `${d.length?`<div class="mdiff"><h4>What changed</h4><ul>${d.map(x=>{const i=x.indexOf(': ');return`<li><b>${esc(x.slice(0,i))}</b><span>${esc(x.slice(i+2))}</span></li>`;}).join('')}</ul></div>`:''}
    <div class="mcompare"><figure><figcaption>v${mbVer}, before</figcaption>${boardHTML(mbBase.a,p,null,true)}</figure><figure class="now"><figcaption>v${mbVer+1}, after</figcaption>${boardHTML(a,p,null,true)}</figure></div>`;}
  case'begin':return mHead('Where does this home begin?','Bare land and a lived-in house need very different conversations.')+
    choice('start',Object.entries(MB_START).map(([k,[t,d]])=>[k,t,d,MB_ART[k]]),'two')+
    `<div class="mfield"><span class="mlab">Which spaces are we designing?</span><div class="mgroups">${MB_SPACE_GROUPS.map(([g,l])=>`<div><span class="mgl">${g}</span>${chipsM('spaces',l,a.spaces)}</div>`).join('')}</div></div>`;
  case'people':return mHead(`Who will this home hold, now and in ten years?`,'Homes here are built for decades. We plan for who’s coming, not only who’s here.')+
    `<div class="msteps">${stepper('adults','Adults',1,12)}${stepper('kids','Children',0,12)}${stepper('elders','Elders',0,6)}${stepper('staff','Live-in staff',0,6)}${stepper('beds','Bedrooms needed',1,12)}<label class="mstep mpet"><span>Pets</span><input type="checkbox" data-bool="pets"${a.pets?' checked':''}></label></div>
    <div class="mfield"><span class="mlab">Life right now</span>${chipsM('lifeStage',MB_LIFE,a.lifeStage)}</div>
    <div class="mfield"><span class="mlab">In ten years</span>${choice('future',MB_FUTURE,'two')}</div>`;
  case'gather':return mHead('How does the family gather?','Hosting shapes the front of the house: the entrances, the majlis, and how food reaches guests.')+
    `<div class="mgather">${MB_GATHER.map(([n,d,c])=>`<button type="button" class="mgcard" data-tog="gatherings" data-v="${esc(n)}" aria-pressed="${a.gatherings.includes(n)}"><i style="background:${c}"></i><b>${n}</b><small>${d}</small></button>`).join('')}</div>
    <div class="mfield"><span class="mlab">How the majlis works</span>${choice('majlis',[['sep','Separate men’s and women’s','Two rooms, two entrances',MB_ART.sep],['one','One family majlis','Shared, can be divided',MB_ART.one],['open','No majlis','Guests join the family living',MB_ART.open]],'three')}</div>
    <div class="mfield"><span class="mlab">How often</span>${choice('guests',[['rarely','Rarely'],['monthly','Monthly'],['weekly','Every week'],['often','Most nights']],'row')}</div>
    <div class="mfield"><label class="mlab" for="mbGather">The biggest regular gathering: <b id="mbGatherV">${a.gather}</b> people</label><input type="range" id="mbGather" min="5" max="120" step="5" value="${a.gather}" data-range="gather"></div>`;
  case'day':return mHead('Walk us through an ordinary weekday.','The everyday decides the plan more than the occasions do.')+
    `<div class="mday"><div class="mdrow"><span class="mdt">Morning</span>${choice('morning',[['out','Everyone out by seven'],['slow','Slow breakfast together'],['home','Someone works from home']],'row')}</div>
      <div class="mdrow"><span class="mdt">Evening</span>${choice('evening',[['together','Together in the living'],['apart','Each in their own room'],['guests','Guests most evenings'],['out','Out visiting family']],'row')}</div></div>
    <div class="mfield"><span class="mlab">The kitchen</span>${choice('cook',[['light','Light','Coffee, breakfast, the odd dinner'],['every','Everyday family cooking','Fresh meals daily'],['heavy','Heavy cooking','Machboos for thirty, spices, frying']],'three')}${choice('cookWho',[['family','The family cooks'],['staff','Staff cook'],['both','Both']],'row')}</div>
    <div class="mfield"><label class="mlab" for="mbPriv">How private should family areas be from guests?</label><div class="mrange"><span>Relaxed</span><input type="range" id="mbPriv" min="0" max="100" step="5" value="${a.privacy}" data-range="privacy"><span>Never seen</span></div></div>
    <div class="mfield"><span class="mlab">Also needed</span>${chipsM('extras',MB_EXTRAS,a.extras)}</div>`;
  case'style':return mHead(`Which of these feels like ${esc(cn)}?`,'Pick one or two. With two, set how much of each.')+
    `<div class="mstyles">${MB_STYLES.map(s=>{const on=a.styles.indexOf(s.id);return`<button type="button" class="mstyle" data-style="${s.id}" aria-pressed="${on>=0}">
      <span class="ms-art"><img src="${mbTex(s.mats[0])}" alt=""><span class="ms-pal">${s.pal.map(h=>`<i style="background:${h}"></i>`).join('')}</span><img src="${mbTex(s.mats[1])}" alt=""><img src="${mbTex(s.mats[2])}" alt=""></span>
      <span class="ms-t"><b>${s.n}</b><small>${s.d}</small></span>${on>=0?`<span class="ms-n">${on+1}</span>`:''}</button>`;}).join('')}</div>
    ${a.styles.length===2?`<div class="mfield"><label class="mlab" for="mbBlend">${mbStyle(a.styles[0]).n} <b id="mbBlendV">${a.blend}%</b>, ${mbStyle(a.styles[1]).n} <b id="mbBlendV2">${100-a.blend}%</b></label><input type="range" id="mbBlend" min="50" max="90" step="5" value="${a.blend}" data-range="blend"></div>`:''}`;
  case'instincts':return mHead('Quick instincts. Don’t think, just tap.','Five pairs. First reactions tell us more than long answers.')+
    `<div class="mpairs">${MB_PAIRS.map(([id,x,y],i)=>`<div class="mpair" role="radiogroup" aria-label="Pair ${i+1}">${[['a',x],['b',y]].map(([sd,l])=>`<button type="button" class="mpb" role="radio" data-inst="${id}" data-v="${sd}" aria-checked="${a.inst[id]===sd}">${pairArt(id,sd)}<span>${l}</span></button>`).join('<em>or</em>')}</div>`).join('')}</div>`;
  case'feel':return mHead('How should it feel walking in?','Three words become the title of the board. Then one it must never be.')+
    `<div class="mwords">${MB_FEEL.map(w=>`<button type="button" class="mword" data-feel="${w}" aria-pressed="${a.feel.includes(w)}">${w}</button>`).join('')}</div>
    <div class="mfield"><span class="mlab">Never</span><div class="mnever">${MB_NEVER.map(w=>`<button type="button" class="mword nv" data-set="never" data-v="${w}" aria-pressed="${a.never===w}">${w}</button>`).join('')}</div></div>
    <div class="mfield"><span class="mlab">The light</span><div class="mlight">${Object.entries(MB_LIGHT).map(([k,[t,d,g]])=>`<button type="button" class="mlc${k==='moody'?' dk':''}" data-set="lightMood" data-v="${k}" aria-checked="${a.lightMood===k}" role="radio" style="background:${g}"><b>${t}</b><small>${d}</small></button>`).join('')}</div></div>`;
  case'palette':{const sty=a.styles.map(mbStyle).filter(Boolean);
    return mHead('The colours of the home.','Start from a palette, then tune any colour. Their photos can set it too.')+
    `<div class="mpals">${(sty.length?[['style',sty[0].n,sty[0].pal]]:[]).concat(MB_PALS).map(([id,n,c])=>`<button type="button" class="mpal" data-pal="${id}" aria-pressed="${a.pal===id}"><span>${c.map(h=>`<i style="background:${h}"></i>`).join('')}</span><b>${id==='style'?'From the style: ':''}${n}</b></button>`).join('')}
      ${a.photos.length&&mbPhotoPal?`<button type="button" class="mpal" data-pal="photos" aria-pressed="${a.pal==='photos'}"><span>${mbPhotoPal.map(h=>`<i style="background:${h}"></i>`).join('')}</span><b>From their photos</b></button>`:''}</div>
    <div class="mfield"><span class="mlab">Tune</span><div class="mtune">${a.palette.map((h,i)=>`<label><input type="color" value="${h.toLowerCase()}" data-tune="${i}" aria-label="Colour ${i+1}"><span>${h}</span></label>`).join('')}</div></div>`;}
  case'materials':return mHead('What should they be able to touch?','Tap once to love, twice to rule out, again to clear.')+
    `<div class="mmats">${MB_MATS.map(([mid,n])=>{const st=a.mats[mid]||0;return`<button type="button" class="mmat s${st+1}" data-mat="${mid}" aria-label="${n}: ${st===1?'loved':st===-1?'ruled out':'no preference'}"><img src="${mbTex(mid)}" alt=""><span>${n}</span>${st?`<em>${st===1?'Love':'No'}</em>`:''}</button>`;}).join('')}</div>`;
  case'inspiration':return mHead('What have they been saving?','Screenshots, photos from trips, a hotel they loved. We pull a palette from them.')+
    `<label class="mdrop"><input type="file" id="mbPhotos" accept="image/*" multiple><b>${a.photos.length?'Add more photos':'Add inspiration photos'}</b><span>Up to 12. They're saved with the board.</span></label>
    ${a.photos.length?`<div class="mthumbs">${a.photos.map((u,i)=>`<figure><img src="${u}" alt="Inspiration ${i+1}"><button type="button" data-rmphoto="${i}" aria-label="Remove photo ${i+1}">×</button></figure>`).join('')}</div>`:''}
    <div class="mfield"><label class="mlab" for="mbWords">In ${esc(cn==='the client'?'their':cn+'’s')} own words</label><textarea id="mbWords" rows="3" data-text="words" placeholder="When you walk in at the end of the day, what should this home feel like?">${esc(a.words)}</textarea></div>
    <div class="mfield"><label class="mlab" for="mbLinks">Pinterest pins or boards <span class="opt">optional</span></label><input id="mbLinks" data-text="links" value="${esc(a.links)}" placeholder="Paste pin or board links, one or more">
      <div class="mpins"><button type="button" class="btn sm ghostb" data-pins${a.links.trim()&&a.photos.length<12?'':' disabled'}>Bring in the pictures</button>${mbPinMsg?`<span class="mph">${esc(mbPinMsg)}</span>`:''}</div></div>
    ${a.photos.length?`<div class="mfield mai"><span class="mlab">What the pictures say</span>
      ${mbAi?`<p>${esc(mbAiText(mbAi))}</p><div class="mpins"><button type="button" class="btn sm" data-aiuse>Use these suggestions</button><button type="button" class="linkb" data-aino>Keep our answers</button></div>`
        :`<div class="mpins"><button type="button" class="btn sm ghostb" data-inspire${mbAiBusy?' disabled':''}>${mbAiBusy?'Claude is looking…':'Ask Claude to read the pictures'}</button>${mbAiNote?`<span class="mph">${esc(mbAiNote)}</span>`:''}</div>`}</div>`:''}`;
  case'practical':return mHead('Where does the money matter?','Not just a number: where to spend, where to save, and what’s ruled out for good.')+
    `<div class="mfield"><span class="mlab">Budget for interiors</span>${choice('budget',[['Under BD 30k','Under BD 30k'],['BD 30–60k','BD 30–60k'],['BD 60–90k','BD 60–90k'],['BD 90–130k','BD 90–130k'],['Over BD 130k','Over BD 130k']],'row')}</div>
    <div class="mfield"><span class="mlab">Spend or save</span><ul class="mspend">${MB_SPEND.map(k=>{const v=a.spend[k]||0;return`<li><span>${k}</span><div class="seg mini" role="group" aria-label="${k}">${[[-1,'Save'],[0,'Standard'],[1,'Spend']].map(([n,l])=>`<button type="button" data-spend="${k}" data-v="${n}" aria-pressed="${v===n}">${l}</button>`).join('')}</div></li>`;}).join('')}</ul></div>
    <div class="mfield"><span class="mlab">Timeline</span>${choice('timeline',[['Within 6 months','Within 6 months'],['Move in within 1 year','Within a year'],['Move in within 2 years','Within 2 years'],['No fixed date','No fixed date']],'row')}</div>
    <div class="mfield"><span class="mlab">Never again</span>${chipsM('nogos',MB_NOGO,a.nogos)}<input data-text="nogoText" value="${esc(a.nogoText)}" placeholder="Anything else to avoid" aria-label="Anything else to avoid"></div>`;}}
let mbPhotoPal=null;
function renderFlow(){const id=mbSteps[mbStep],last=mbStep===mbSteps.length-1;
  document.getElementById('mbProg').innerHTML=mbSteps.map((s,i)=>`<li class="${i<mbStep?'done':i===mbStep?'now':''}"><button type="button" data-goto="${i}" aria-label="${SEC[s]}"${i===mbStep?' aria-current="step"':''}${mbRev&&i>mbStep&&mbStep<2?' disabled':''}><span>${SEC[s]}</span></button></li>`).join('');
  document.getElementById('mbCount').innerHTML=`<b>${SEC[id]}</b> · ${mbStep+1} of ${mbSteps.length}${mbRev?` · revisiting v${mbVer}`:''}`;
  document.getElementById('mbStep').innerHTML=stepHTML();
  document.getElementById('mbBack').hidden=mbStep===0;
  document.getElementById('mbNext').textContent=last?(mbRev?`Save version ${mbVer+1}`:'Create the board'):id==='review'?(mbPick.size?`Revisit ${mbPick.size} section${mbPick.size>1?'s':''}`:'Nothing changed, compare'):'Continue';
  document.getElementById('mbFlow').classList.toggle('wide',id==='confirm');
  renderPrev();}
function renderPrev(){document.getElementById('mbPrev').innerHTML=boardHTML(mbA,mbProj,null,true);}
function mbPhotoPalette(urls,done){const px=[];let left=urls.length;if(!left){done(null);return;}
  urls.forEach(u=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=c.height=40;const x=c.getContext('2d');x.drawImage(im,0,0,40,40);const d=x.getImageData(0,0,40,40).data;for(let i=0;i<d.length;i+=16)px.push([d[i],d[i+1],d[i+2]]);if(!--left)fin();};im.onerror=()=>{if(!--left)fin();};im.src=u;});
  function fin(){if(!px.length){done(null);return;}const lum=c=>.3*c[0]+.59*c[1]+.11*c[2];px.sort((a,b)=>lum(a)-lum(b));let C=[0,1,2,3,4].map(i=>px[Math.floor((i+.5)/5*px.length)].slice());
    for(let it=0;it<8;it++){const S=C.map(()=>[0,0,0,0]);px.forEach(p=>{let bi=0,bd=1e9;C.forEach((c,i)=>{const d=(c[0]-p[0])**2+(c[1]-p[1])**2+(c[2]-p[2])**2;if(d<bd){bd=d;bi=i;}});const s=S[bi];s[0]+=p[0];s[1]+=p[1];s[2]+=p[2];s[3]++;});C=C.map((c,i)=>S[i][3]?[S[i][0]/S[i][3],S[i][1]/S[i][3],S[i][2]/S[i][3]]:c);}
    C.sort((a,b)=>lum(b)-lum(a));done(C.map(c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('').toUpperCase()));}}
function mbAddPhotos(files){[...files].slice(0,12-mbA.photos.length).forEach(f=>{const rd=new FileReader();rd.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,520/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);
    mbA.photos.push(c.toDataURL('image/jpeg',.82));mbPhotoPalette(mbA.photos,p=>{mbPhotoPal=p;renderFlow();});};im.src=rd.result;};rd.readAsDataURL(f);});}
const flow=document.getElementById('mbFlow');
function mbGo(i){mbStep=Math.max(0,Math.min(mbSteps.length-1,i));renderFlow();window.scrollTo({top:0});const q=flow.querySelector('.mq');if(q)q.focus({preventScroll:true});}
flow.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const a=mbA;
  if(b.dataset.goto!==undefined){mbGo(+b.dataset.goto);return;}
  if(b.dataset.tog){const L=a[b.dataset.tog],v=b.dataset.v,i=L.indexOf(v);i>=0?L.splice(i,1):L.push(v);b.setAttribute('aria-pressed',String(i<0));renderPrev();return;}
  if(b.dataset.set){const k=b.dataset.set;a[k]=k==='never'&&a[k]===b.dataset.v?'':b.dataset.v;if(k==='lightMood')a.light=MB_LIGHT[a.lightMood][3];renderFlow();return;}
  if(b.dataset.inc){const k=b.dataset.inc;a[k]=Math.max(0,a[k]+ +b.dataset.d);if(k==='kids'&&+b.dataset.d>0&&a.beds<a.kids+1)a.beds=a.kids+1;renderFlow();return;}
  if(b.dataset.style){const i=a.styles.indexOf(b.dataset.style);if(i>=0)a.styles.splice(i,1);else{if(a.styles.length===2)a.styles.shift();a.styles.push(b.dataset.style);}
    if(!a.pal||a.pal==='style'){const s=mbStyle(a.styles[0]);if(s){a.pal='style';a.palette=s.pal.slice();}}renderFlow();return;}
  if(b.dataset.inst){a.inst[b.dataset.inst]=b.dataset.v;renderFlow();return;}
  if(b.dataset.feel){const w=b.dataset.feel,i=a.feel.indexOf(w);if(i>=0)a.feel.splice(i,1);else{if(a.feel.length===3)a.feel.shift();a.feel.push(w);}renderFlow();return;}
  if(b.dataset.pal){const id=b.dataset.pal;a.pal=id;a.palette=(id==='style'?mbStyle(a.styles[0]).pal:id==='photos'?mbPhotoPal:MB_PALS.find(p=>p[0]===id)[2]).slice();renderFlow();return;}
  if(b.dataset.mat){const id=b.dataset.mat,s=a.mats[id]||0,n=s===0?1:s===1?-1:0;if(n)a.mats[id]=n;else delete a.mats[id];renderFlow();const f=flow.querySelector(`[data-mat="${id}"]`);if(f)f.focus();return;}
  if(b.dataset.spend){const v=+b.dataset.v;if(v)a.spend[b.dataset.spend]=v;else delete a.spend[b.dataset.spend];renderFlow();return;}
  if(b.dataset.reason){const k=b.dataset.reason,i=mbWhy.indexOf(k);i>=0?mbWhy.splice(i,1):mbWhy.push(k);mbPick=new Set(mbWhy.flatMap(r=>MB_REASONS.find(x=>x[0]===r)[3]));renderFlow();return;}
  if(b.dataset.sec){b.dataset.v==='1'?mbPick.add(b.dataset.sec):mbPick.delete(b.dataset.sec);renderFlow();return;}
  if(b.dataset.rmphoto!==undefined){a.photos.splice(+b.dataset.rmphoto,1);mbPhotoPalette(a.photos,p=>{mbPhotoPal=p;if(!p&&a.pal==='photos')a.pal='';renderFlow();});return;}
  if(b.dataset.pins!==undefined){mbPinMsg='Bringing in the pictures…';renderFlow();
    H.importPins(a.links,12-a.photos.length).then(r=>{(r.images||[]).forEach(u=>{if(a.photos.length<12)a.photos.push(u);});mbPinMsg=r.message||'';mbPhotoPalette(a.photos,p=>{mbPhotoPal=p;renderFlow();});}).catch(e=>{mbPinMsg=String(e&&e.message||e);renderFlow();});return;}
  if(b.dataset.inspire!==undefined){mbAiBusy=true;mbAiNote='';renderFlow();
    H.readInspiration(a.photos,{styles:MB_STYLES.map(s=>[s.id,s.n]),mats:MB_MATS.map(m=>[m[0],m[1]]),feel:MB_FEEL}).then(r=>{mbAi=r;mbAiBusy=false;renderFlow();}).catch(e=>{mbAiBusy=false;mbAiNote=String(e&&e.message||e);renderFlow();});return;}
  if(b.dataset.aiuse!==undefined&&mbAi){const r=mbAi;if(r.styles?.length)a.styles=r.styles.filter(id=>mbStyle(id)).slice(0,2);if(r.feel?.length)a.feel=r.feel.filter(w=>MB_FEEL.includes(w)).slice(0,3);
    (r.mats||[]).forEach(id=>{if(MB_MATS.some(m=>m[0]===id))a.mats[id]=1;});if(r.palette?.length===5){a.pal='custom';a.palette=r.palette.slice();}mbAi=null;mbAiNote='Suggestions added. Look back over Style, Feel, Palette and Materials to adjust.';renderFlow();return;}
  if(b.dataset.aino!==undefined){mbAi=null;mbAiNote='';renderFlow();return;}
  if(b.id==='mbBack'){mbGo(mbStep-1);return;}
  if(b.id==='mbNext'){const id=mbSteps[mbStep];
    if(id==='review')mbSteps=['why','review'].concat(MB_FRESH.filter(s=>mbPick.has(s)),['confirm']);
    if(mbStep<mbSteps.length-1)mbGo(mbStep+1);else mbFinish();return;}
  if(b.id==='mbCancel'){mbShowOut();}});
flow.addEventListener('input',e=>{const t=e.target,a=mbA;
  if(t.dataset.range){a[t.dataset.range]=+t.value;if(t.dataset.range==='gather')document.getElementById('mbGatherV').textContent=t.value;if(t.dataset.range==='blend'){document.getElementById('mbBlendV').textContent=t.value+'%';document.getElementById('mbBlendV2').textContent=(100-t.value)+'%';}renderPrev();}
  if(t.dataset.text){a[t.dataset.text]=t.value;renderPrev();}
  if(t.dataset.tune!==undefined){a.palette[+t.dataset.tune]=t.value.toUpperCase();a.pal='custom';t.nextElementSibling.textContent=t.value.toUpperCase();renderPrev();}
  if(t.dataset.bool){a[t.dataset.bool]=t.checked;renderPrev();}});
flow.addEventListener('change',e=>{if(e.target.id==='mbPhotos'&&e.target.files.length)mbAddPhotos(e.target.files);});
flow.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target.type!=='file'&&e.target.type!=='checkbox'){e.preventDefault();document.getElementById('mbNext').click();}});
function mbFinish(){const list=MOODS[mbKey]=MOODS[mbKey]||[];const a=JSON.parse(JSON.stringify(mbA));a.brief='';
  const v={v:list.length+1,date:new Date().toLocaleDateString('en-CA'),phase:mbProj.phase,a,note:a.note||'',why:mbRev?mbWhy.slice():[]};a.note='';list.push(v);mbSave();H.onVersion&&H.onVersion(v);mbVer=list.length;mbShowOut();
  const t=document.getElementById('toast');t.textContent=`Saved version ${v.v} of the mood board.`;t.hidden=false;setTimeout(()=>{t.hidden=true;},3600);}

/* ---- output: board, versions and the change log ---- */
function mbShowOut(){const list=MOODS[mbKey]||[];document.getElementById('mbFlow').hidden=true;const out=document.getElementById('mbOut');
  if(!list.length){out.hidden=false;out.innerHTML=`<div class="mintro"><span class="eyebrow">${esc(mbProj.name)} · Phase ${mbProj.phase}, ${PHASES[mbProj.phase].n.toLowerCase()}</span>
    <h2>Let’s get to know ${esc(mbProj.client&&!/to add|Sample/.test(mbProj.client)?mbProj.client.split(' ')[0]:'the client')}.</h2>
    <p>Eleven short sections, about ten minutes with the client. The answers become the mood board, and the board becomes the room programme the drawings are made from. Revisit it at any phase; every revisit saves a new version.</p>
    <button type="button" class="btn" data-mb="start">Start the mood board</button></div>`;return;}
  if(!mbVer||mbVer>list.length)mbVer=list.length;const cur=list[mbVer-1],prev=list[mbVer-2];
  out.hidden=false;
  out.innerHTML=`<div class="mohead"><div><span class="eyebrow">Mood board</span><h2>${esc(mbProj.name)}</h2></div>
    <div class="moact"><div class="mvers" role="group" aria-label="Versions">${list.map(v=>`<button type="button" data-ver="${v.v}" aria-pressed="${v.v===mbVer}">v${v.v}<small>${new Date(v.date+'T12:00').toLocaleDateString('en-GB',{month:'short',year:'numeric'})}</small></button>`).join('')}</div>
    <button type="button" class="btn" data-mb="revisit">Revisit with the client</button></div></div>
    ${boardHTML(cur.a,mbProj,cur,false)}
    <section class="mlog"><div class="mlog-c"><h4>Version ${cur.v}${prev?` compared with v${prev.v}`:''}</h4>
      <p class="mlog-m">${new Date(cur.date+'T12:00').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})} · Phase ${cur.phase}, ${PHASES[cur.phase].n.toLowerCase()}${cur.note?` · ${esc(cur.note)}`:''}</p>${(cur.why||[]).length?`<p class="mlog-why">${cur.why.map(k=>`<span>${MB_REASONS.find(r=>r[0]===k)[1]}</span>`).join('')}</p>`:''}
      ${prev?(()=>{const d=mbDiff(prev.a,cur.a);return d.length?`<ul>${d.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:'<p class="mph">No changes from the previous version.</p>';})():'<p class="mph">The first version. Revisits are compared against it.</p>'}</div>
      <div class="mlog-c"><h4>The brief in a paragraph</h4><p class="mbrief" id="mbBriefTxt">${esc(cur.a.brief||mbBrief(cur.a,mbProj))}</p>
      <button type="button" class="clear" data-mb="brief" id="mbBriefBtn"${H.claude?'':' hidden'}>${cur.a.brief?'Redraft':'Draft it in the studio’s voice'}</button></div></section>`;}
async function mbDraftBrief(){const list=MOODS[mbKey],cur=list[mbVer-1],btn=document.getElementById('mbBriefBtn'),out=document.getElementById('mbBriefTxt');
  let sample=null;try{sample=H.claude;}catch(e){}if(!sample){btn.hidden=true;return;}
  const a=cur.a,prog=mbProgramme(a).map(r=>`${r[0]} x${r[1]}: ${r[2]}`).join('; ');
  btn.disabled=true;out.classList.add('busy');const keep=out.textContent;out.textContent='Drafting…';
  try{const {text}=await sample(`Write a design brief paragraph (90 to 120 words) for an interior design studio in Bahrain, in a warm, precise, professional voice. Plain prose, no headings, no bullet points, no flattery. Mention the household, how they host, the style direction and feel, palette mood, loved and avoided materials, and the key programme needs. Do not invent facts.
Facts: project ${mbProj.name}; starting point ${MB_START[a.start][0]}; ${a.adults} adults, ${a.kids} children, ${a.elders} elders, ${a.staff} live-in staff; ${mbGuests[a.guests]}, up to ${a.gather} guests; ${mbMaj[a.majlis]}; gatherings ${a.gatherings.join(', ')}; ${mbCook[a.cook]} (${a.cookWho} cooks); next ten years ${a.future}; instincts ${mbLeans(a).join(', ')}; must never feel ${a.never}; styles ${a.styles.map(s=>mbStyle(s).n).join(' and ')} (${a.blend}/${100-a.blend}); feel ${a.feel.join(', ')}; light ${MB_LIGHT[a.lightMood][0]}; palette ${a.palette.join(' ')}; loves ${Object.keys(a.mats).filter(k=>a.mats[k]===1).map(mbMatName).join(', ')}; avoids ${Object.keys(a.mats).filter(k=>a.mats[k]===-1).map(mbMatName).concat(a.nogos).join(', ')}; programme ${prog}; client's words: "${a.words}"; budget ${a.budget}; timeline ${a.timeline}.`,{onText:({text})=>{out.textContent=text;}});
    a.brief=text.trim();mbSave();out.textContent=a.brief;btn.textContent='Redraft';}
  catch(e){out.textContent=keep;if(e&&e.code==='not_granted')btn.hidden=true;}
  btn.disabled=false;out.classList.remove('busy');}
document.getElementById('mbOut').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
  if(b.dataset.ver){mbVer=+b.dataset.ver;mbShowOut();return;}
  const m=b.dataset.mb;if(m==='start'||m==='revisit'){const list=MOODS[mbKey]||[];mbA=list.length?JSON.parse(JSON.stringify(list[list.length-1].a)):mbBlank();mbA.note='';mbA.brief='';mbVer=list.length;mbStep=0;mbPhotoPal=null;
    mbRev=m==='revisit'&&list.length>0;mbBase=mbRev?list[list.length-1]:null;mbWhy=[];mbPick=new Set();mbSteps=mbRev?['why','review','confirm']:MB_FRESH.slice();
    if(mbA.photos.length)mbPhotoPalette(mbA.photos,p=>{mbPhotoPal=p;});document.getElementById('mbOut').hidden=true;document.getElementById('mbFlow').hidden=false;renderFlow();window.scrollTo(0,0);return;}
  if(m==='brief')mbDraftBrief();});
mbKey=D.key;mbProj=D.project;mbShowOut();
  return { destroy() {} };
}
