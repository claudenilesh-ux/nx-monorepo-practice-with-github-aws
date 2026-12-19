// Run in a page (evaluate_script). Focuses each shared-ui control and reports
// the computed outline and primary-button colours from inside its shadow root.
async () => {
  const deep = (root, sel) => root.querySelector(sel) || [...root.querySelectorAll('*')].map(e => e.shadowRoot && deep(e.shadowRoot, sel)).find(Boolean);
  const pick = (el) => { const s = getComputedStyle(el); return { outline: `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}`, offset: s.outlineOffset, bg: s.backgroundColor, color: s.color }; };
  const out = {};
  const host = document.createElement('div'); host.id = 'li1-probe'; document.body.append(host);
  host.innerHTML = '<uic-button variant="primary">P</uic-button><uic-icon-button icon="menu" label="M"></uic-icon-button><uic-input label="I"></uic-input><uic-textarea label="T"></uic-textarea>';
  await new Promise(r => setTimeout(r, 300));
  for (const [tag, inner] of [['uic-button','button'],['uic-icon-button','button'],['uic-input','input'],['uic-textarea','textarea']]) {
    const el = host.querySelector(tag).shadowRoot.querySelector(inner);
    el.focus({ focusVisible: true });
    out[tag] = pick(el);
  }
  host.remove();
  return { href: location.pathname, look: document.body.dataset.look || null, out };
}
