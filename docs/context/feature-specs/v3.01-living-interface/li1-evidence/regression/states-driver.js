// Installs window.li1(state) on the V2 workspace page. Drives one UI-19/UI-20 state with the page's own
// controls (aria labels), leaves the playhead at 5 s, and returns what is open. Used for both looks.
() => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms));
  const deep = (root, f) => { for (const e of root.querySelectorAll('*')) { if (f(e)) return e; if (e.shadowRoot) { const x = deep(e.shadowRoot, f); if (x) return x; } } return null; };
  const btn = (label) => deep(document, (e) => e.tagName === 'BUTTON' && e.getAttribute('aria-label') === label);
  const text = (t) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(t));
  const reset = async () => {
    text('Cancel')?.click(); await w(400);
    for (const l of ['Storyboard', 'AI', 'History']) { const b = document.querySelector(`nav button[aria-label="${l}"]`); if (b?.getAttribute('aria-expanded') === 'true') { b.click(); await w(600); } }
    if (document.body.innerText.includes('My Projects')) { btn('Open projects sidebar')?.click(); await w(800); }
  };
  const seek = async () => { const st = document.querySelector('[aria-label^="Story preview"]'); if (!st) return; st.focus(); st.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); for (let i = 0; i < 5; i++) { st.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await w(120); } st.blur(); };
  const edit = async (say) => { const ta = document.querySelector('textarea[aria-label="Describe the edit"]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(ta, say); ta.dispatchEvent(new Event('input', { bubbles: true })); await w(300); text('Preview edit').click(); for (let i = 0; i < 30; i++) { await w(400); if (/not supported|Cancel/.test(document.querySelector('main').innerText)) break; } };
  window.li1 = async (state) => {
    await reset(); await seek();
    if (state === 'storyboard') document.querySelector('nav button[aria-label="Storyboard"]').click();
    if (state === 'chat') document.querySelector('nav button[aria-label="AI"]').click();
    if (state === 'projects') btn('Open projects sidebar').click();
    if (state === 'ui19-preview') await edit('make the heading red');
    if (state === 'ui19-refused') await edit('make the accent green');
    await w(2500); await document.fonts.ready;
    return { state, look: document.querySelector('[data-ui="v2"]')?.dataset.look, theme: document.querySelector('[data-ui="v2"]')?.dataset.theme, w: innerWidth, h: innerHeight, t: document.querySelector('[role="slider"]')?.getAttribute('aria-valuenow') };
  };
  return 'installed';
}
