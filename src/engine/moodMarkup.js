// Mood board markup, generated from the DesignEase migration prototype by scripts/port-mood.mjs.
export const moodMarkup = `
<main class="mbw wrap">
  <section class="mbflow" id="mbFlow" hidden aria-label="Mood board questions">
    <div class="mbq">
      <div class="mbtop"><span class="mbcount" id="mbCount"></span><button type="button" class="linkb" id="mbCancel">Leave without saving</button></div>
      <ol class="mbprog" id="mbProg"></ol>
      <div class="mbbody" id="mbStep" aria-live="polite"></div>
      <div class="mbfoot"><button type="button" class="btn ghostb" id="mbBack">Back</button><button type="button" class="btn" id="mbNext">Continue</button></div>
    </div>
    <aside class="mbside" aria-label="Live preview of the board"><span class="eyebrow">Live board</span><div id="mbPrev"></div></aside>
  </section>
  <section id="mbOut" hidden></section>
</main>
<div class="toast" id="toast" hidden role="status"></div>
`;
