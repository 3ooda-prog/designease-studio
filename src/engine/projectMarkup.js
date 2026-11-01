// Project view markup, generated from the DesignEase migration prototype by scripts/port-engine.ps1.
// The engine in project.js drives these elements by id, exactly as the prototype did.
const e = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function projectMarkup(v) {
  return `
<section class="hero" id="hero" aria-label="Live build view">
  <div class="sky" data-env="dawn"></div>
  <div class="sky on" data-env="noon"></div>
  <div class="sky" data-env="dusk"></div>
  <div class="sky" data-env="night"></div>
  <canvas id="scene" aria-label="3D view of ${e(v.name)}. Drag to turn it."></canvas>
  <div class="nogl">The 3D view needs WebGL, which this browser has turned off.</div>
  <div class="scrim"></div>
  <div class="wrap hero-ui">
    <div class="hero-top">
      <div class="stage-title">
        <div class="kicker"><span id="kicker">Your villa as designed</span><span class="badge" id="stageBadge">Approved design</span></div>
        <h1 id="stageName">Design</h1>
        <p id="stageDesc">Your villa as approved: the architecture, finishes and garden, drawn over the plot before anything is built.</p>
      </div>
      <div class="envs" role="group" aria-label="Lighting">
        <button type="button" data-env="dawn" aria-pressed="false">Dawn</button>
        <button type="button" data-env="noon" aria-pressed="true">Noon</button>
        <button type="button" data-env="dusk" aria-pressed="false">Dusk</button>
        <button type="button" data-env="night" aria-pressed="false">Night</button>
        <button type="button" class="auto" id="autoBtn" aria-pressed="true"><i></i>Cycle</button>
      </div>
    </div>
    <div class="gates">
      <div class="gate-meta">
        <span id="gateLine">Each approved and paid gate adds the next layer of the house.</span>
        <button type="button" class="back" id="backBtn" hidden>See today's progress</button>
      </div>
      <div class="track"><ol id="steps"><span class="fill" id="fill"></span></ol></div>
    </div>
  </div>
</section>

${v.statusHTML}

<section class="phases" aria-labelledby="ph-h">
  <div class="wrap">
    <div class="ph-head"><h2 id="ph-h">Project phases</h2><p>Every document stays with the phase it belongs to and is always one click away.</p></div>
    <ol class="rail" id="phaseRail"></ol>
    <div class="ppanel" id="phasePanel"></div>
  </div>
</section>
<section class="finishes" aria-labelledby="fin-h">
  <div class="wrap">
    <div class="f-head">
      <div>
        <h2 id="fin-h">Finishes, room by room</h2>
        <p>Click a room on the plan. Suites list their areas, such as the bath and dress room, and each area its surfaces. Quantities come from the approved drawings.</p>
      </div>
      <div class="seg" role="group" aria-label="Floor" id="floors">
        <button type="button" data-f="G" aria-pressed="true">Ground</button>
        <button type="button" data-f="F" aria-pressed="false">First</button>
        <button type="button" data-f="S" aria-pressed="false">Second</button>
      </div>
    </div>

    <div class="work">
      <div class="board">
        <div class="board-head">
          <div><h3 id="planTitle">Ground floor</h3><p>Rooms traced from signed drawings A-02 to A-04. Drag to turn, double-click a room to stand in it.</p></div>
          <div class="seg" role="group" aria-label="Plan lighting" id="planLight">
            <button type="button" data-m="day" aria-pressed="true">Daylight</button>
            <button type="button" data-m="eve" aria-pressed="false">Evening</button>
          </div>
        </div>
        <div class="pills" id="pills" role="group" aria-label="Rooms on this floor"></div>
        <div class="stagebox" id="stagebox">
          <canvas id="planCanvas" aria-label="Rendered ground floor plan. Select a room to choose its finishes."></canvas>
          <div class="labels" id="labels"></div>
          <div class="nogl">The rendered plan needs WebGL, which this browser has turned off.</div>
          <div class="hint" id="hint">Floors stay bare until you choose a tile</div>
          <div class="rfade" id="rfade" aria-hidden="true"></div>
          <div class="roombar" id="roomBar" hidden>
            <span class="rb-name"><b>Room</b><small>Drag to look around, scroll to zoom</small></span>
            <button type="button" class="rb-btn rb-ic" data-r="left" aria-label="Turn left"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            <button type="button" class="rb-btn rb-ic" data-r="right" aria-label="Turn right"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
            <button type="button" class="rb-btn" data-r="exit">Back to plan</button>
          </div>
        </div>
        <form class="cmd" id="cmd" autocomplete="off">
          <div class="cmd-bar">
            <svg class="cmd-ic" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4h7M2 8h12M2 12h9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="4" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="13.5" cy="12" r="1.6" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>
            <label for="cmdIn" class="sr">Change several rooms at once</label>
            <input id="cmdIn" placeholder="Change several rooms at once…" enterkeyhint="send">
            <button type="submit" class="cmd-go">Apply</button>
          </div>
          <div class="cmd-ex"><span>Try</span><button type="button" data-ex="Paint all lobbies warm white and floors travertine">Lobbies warm white, travertine floors</button><button type="button" data-ex="First floor bedrooms oak natural floors, walls sage">First floor bedrooms oak and sage</button><button type="button" data-ex="Bathrooms wall tiles zellige ivory">Bathrooms in zellige ivory</button><button type="button" data-ex="Feature wall in the master bedroom walnut slats">Master bedroom slat wall</button></div>
          <div class="cmd-out" id="cmdOut" hidden aria-live="polite"></div>
        </form>
      </div>

      <aside class="panel" aria-live="polite">
        <div class="p-head">
          <div class="meta" id="pMeta">Room</div>
          <h3 id="pName">Majlis</h3>
          <button type="button" class="stepin" id="stepIn" aria-pressed="false" hidden><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg><span>Stand in this room</span></button>
          <div class="zones" id="zones" role="group" aria-label="Areas in this room"></div>
        </div>
        <div class="p-body">
          <div class="surfaces" id="surfaces" role="tablist" aria-label="Surface"></div>
          <div id="market"></div>
          <div id="detail"></div>
        </div>
        <div class="roomsum" id="roomsum"></div>
      </aside>
    </div>

    <div class="summary">
      <div class="s-head">
        <div><h3>Your selections</h3><p id="sCount">0 of 14 surfaces chosen</p></div>
        <div class="s-ctl">Allowance for cuts
          <div class="seg" role="group" aria-label="Allowance for cuts and breakage" id="waste">
            <button type="button" data-w="0.05" aria-pressed="false">5%</button>
            <button type="button" data-w="0.10" aria-pressed="true">10%</button>
            <button type="button" data-w="0.15" aria-pressed="false">15%</button>
          </div>
        </div>
      </div>
      <div class="list" id="list"></div>
      <div class="s-foot">
        <p>Estimated from DesignEase catalogue price bands. Confirmed supplier prices replace these before anything is invoiced.</p>
        <div style="display:flex;gap:16px;align-items:center"><span class="tot" id="sTotal">BD 0</span><button type="button" class="btn" id="sendBtn" disabled>Request confirmed prices</button></div>
      </div>
    </div>
  </div>
</section>

<div class="drawer" id="drawer" hidden>
  <div class="dscrim" data-close></div>
  <aside class="dpanel" role="dialog" aria-modal="true" aria-labelledby="dTitle">
    <header><div><h3 id="dTitle">Documents</h3><p>${e(v.name)}, grouped by phase</p></div><button type="button" class="linkb" id="dClose" data-close>Close</button></header>
    <div id="docList"></div>
  </aside>
</div>
<div class="lightbox" id="lb" hidden role="dialog" aria-modal="true" aria-label="Drawing sheets">
  <div class="lb-bar"><span id="lbCap"></span><div><button type="button" class="linkb lt" data-lb="prev">Previous</button><button type="button" class="linkb lt" data-lb="next">Next</button><button type="button" class="linkb lt" id="lbClose" data-lb="close">Close</button></div></div>
  <div class="lb-img"><img id="lbImg" alt=""></div>
</div>
`;
}