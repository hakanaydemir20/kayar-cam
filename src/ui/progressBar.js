// Ekranda hesap ilerleme çubuğu: "Hesaplanıyor… %NN · ne hesaplanıyor" + İptal.
// Birden çok iş: en son başlayan gösterilir; bitince bir öncekine döner.
import { h } from './forms.js';

const tasks = [];
let el = null, bar, txt, btn;

function ensure() {
  if (el) return;
  bar = h('div', { class: 'cprog-fill' });
  txt = h('span', { class: 'cprog-txt' });
  btn = h('button', { class: 'btn mini', onclick: () => tasks[tasks.length - 1]?.onCancel?.() }, 'İptal');
  el = h('div', { class: 'cprog', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'cprog-row' }, txt, btn), h('div', { class: 'cprog-track' }, bar));
  document.body.append(el);
}

function paint() {
  const t = tasks[tasks.length - 1];
  if (!t) { el?.classList.remove('on'); return; }
  ensure();
  const pct = Math.max(0, Math.min(100, Math.floor(t.frac * 100)));
  txt.textContent = `Hesaplanıyor… %${pct}${t.label ? ' · ' + t.label : ''}`;
  bar.style.width = pct + '%';
  btn.hidden = !t.onCancel;
  el.classList.add('on');
}

/** Yeni ilerleme göstergesi. Dönüş: { update(frac, label), done() } */
export function startProgress(label, onCancel) {
  if (typeof document === 'undefined') return { update() {}, done() {} };
  const t = { frac: 0, label, base: label, onCancel };
  tasks.push(t); paint();
  return {
    update(frac, sub) { t.frac = frac; t.label = sub && sub !== t.base ? `${t.base} — ${sub}` : t.base; if (tasks[tasks.length - 1] === t) paint(); },
    done() { const i = tasks.indexOf(t); if (i >= 0) tasks.splice(i, 1); paint(); },
  };
}
