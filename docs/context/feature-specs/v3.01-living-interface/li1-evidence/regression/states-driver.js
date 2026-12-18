// Installs window.li1(state) on the V2 workspace page. Drives one UI-19/UI-20 state with the page's own
// controls (aria labels), leaves the playhead at 5 s, and returns what is open. Used for both looks.
() => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms));
  const deep = (root, f) => { for (const e of root.querySelectorAll('*')) { if (f(e)) return e; if (e.shadowRoot) { const x = deep(e.shadowRoot, f); if (x) return x; } } return null; };
  const btn = (label) => deep(document, (e) => e.tagName === 'BUTTON' && (e.getAttribute('aria-label') ?? e.textContent.trim()) === label);
  const text = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
  const reset = async () => {
    const ta = document.querySelector('textarea[aria-label="Describe the edit"]'); if (ta) { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, ''); ta.dispatchEvent(new Event('input', { bubbles: true })); await w(300); }
    for (const b of [...document.querySelectorAll('main button')].filter((x) => /^(Cancel|Close)\b/.test(x.textContent.trim()))) { b.click(); await w(400); }
    for (const l of ['Storyboard', 'AI', 'History']) { const b = btn(l); if (b?.getAttribute('aria-expanded') === 'true') { b.click(); await w(600); } }
    if (btn('Close projects sidebar')) { btn('Close projects sidebar').click(); await w(1500); }
  };
  // the playhead is a range input: put it at 5 s the way a drag would, so every capture shows the same frame
  const seek = async () => { const p = document.querySelector('input[aria-label="Playhead"]'); if (!p) return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(p, '5'); p.dispatchEvent(new Event('input', { bubbles: true })); p.dispatchEvent(new Event('change', { bubbles: true })); await w(600); };
  const edit = async (say) => { const ta = document.querySelector('textarea[aria-label="Describe the edit"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, say); ta.dispatchEvent(new Event('input', { bubbles: true })); await w(300); text('Preview edit').click(); for (let i = 0; i < 30; i++) { await w(400); if (/not supported|hard to read|Cancel/.test(document.querySelector('main').innerText)) break; } };
  window.li1 = async (state) => {
    await reset(); await seek();
    if (state === 'storyboard') btn('Storyboard').click();
    if (state === 'chat') btn('AI').click();
    if (state === 'projects') btn('Open projects sidebar').click();
    if (state === 'ui19-preview') await edit('make the heading red');
    if (state === 'ui19-refused') await edit('make the accent green');
    if (state === 'ui19-note') await edit('make the background light yellow');
    if (state === 'ui19-contrast') await edit('make the heading yellow');
    // follow-up states (read-only: no edit is previewed or applied, nothing is saved)
    if (state === 'ui19-story') { text('Whole story').click(); await w(800); }
    if (state === 'ui19-scenemenu') { btn('Storyboard').click(); await w(1500); document.querySelector('button[aria-label="Scene 01 actions"]').click(); await w(800); }
    if (state === 'ui20-inspector') { text('Canvas').click(); await w(3000); const el = document.elementFromPoint(innerWidth * 0.66, innerHeight * 0.33); const o = { bubbles: true, composed: true, clientX: innerWidth * 0.66, clientY: innerHeight * 0.33, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, view: window }; el.dispatchEvent(new PointerEvent('pointerdown', o)); await w(60); el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })); await w(1500); }
    if (state === 'ui19-applied') { await edit('make the heading red'); text('Apply')?.click(); for (let i = 0; i < 30; i++) { await w(400); if (/Saved|saved/.test(document.querySelector('main').innerText) && !text('Apply')) break; } }
    await w(2500); await document.fonts.ready;
    return { state, look: document.querySelector('[data-ui="v2"]')?.dataset.look, theme: document.querySelector('[data-ui="v2"]')?.dataset.theme, w: innerWidth, h: innerHeight, t: document.querySelector('input[aria-label="Playhead"]')?.value, sidebar: !!document.querySelector('main aside h2')?.textContent.includes('Projects'), banner: (document.querySelector('main').innerText.match(/(PREVIEW|APPLIED[^\n]*|UNDONE)\n([^\n]*)/) || []).slice(1).join(' '), error: (document.querySelector('main').innerText.match(/[^\n]*(hard to read|not supported)[^\n]*/) || [''])[0].slice(0, 50), notice: [...document.querySelectorAll('main [role="alert"], main [role="status"]')].map((e) => e.textContent.trim().slice(0, 40)).filter(Boolean) };
  };
  // a single click (no movement) selects; the page is reloaded between follow-up states so selection never carries over
  return 'installed';
}
