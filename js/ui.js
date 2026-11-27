export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const LEVELS = {
  ok: { label: '양호', cls: 'lv-ok', rank: 1 },
  note: { label: '참고', cls: 'lv-note', rank: 0 },
  warn: { label: '주의', cls: 'lv-warn', rank: 2 },
  risk: { label: '위험·의뢰 검토', cls: 'lv-risk', rank: 3 },
  none: { label: '미평가', cls: 'lv-none', rank: -1 }
};

export const badge = lv => `<span class="badge ${LEVELS[lv]?.cls || 'lv-none'}">${LEVELS[lv]?.label || '-'}</span>`;

export function fmtDate(t, withTime = false) {
  const d = new Date(t);
  const p = n => String(n).padStart(2, '0');
  const s = `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  return withTime ? `${s} ${p(d.getHours())}:${p(d.getMinutes())}` : s;
}

export function ageOf(subject) {
  if (!subject?.birthYear) return null;
  return new Date().getFullYear() - Number(subject.birthYear);
}

export function ageGroupOf(age) {
  if (age == null) return null;
  if (age < 13) return 'child';
  if (age < 19) return 'teen';
  if (age < 65) return 'adult';
  return 'older';
}

export const AGE_LABEL = { child: '영유아·아동', teen: '청소년', adult: '성인', older: '노인' };
export const SEX_LABEL = { M: '남', F: '여' };

let toastTimer;
export function toast(msg) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 1800);
}

export const round = (v, d = 1) => v == null || Number.isNaN(v) ? null : Math.round(v * 10 ** d) / 10 ** d;

export function maxLevel(flags) {
  let best = 'none';
  for (const f of flags || []) if ((LEVELS[f.level]?.rank ?? -1) > (LEVELS[best]?.rank ?? -1)) best = f.level;
  return best;
}

export function sparkline(canvas, values, color = '#0071e3') {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth || 300, h = canvas.clientHeight || 44;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  c.clearRect(0, 0, w, h);
  const v = values.filter(x => x != null && !Number.isNaN(x));
  if (v.length < 2) return;
  const mn = Math.min(...v), mx = Math.max(...v), r = mx - mn || 1;
  c.strokeStyle = color; c.lineWidth = 2; c.lineJoin = 'round';
  c.beginPath();
  v.forEach((y, i) => {
    const x = 6 + i / (v.length - 1) * (w - 12), yy = h - 6 - (y - mn) / r * (h - 12);
    i ? c.lineTo(x, yy) : c.moveTo(x, yy);
  });
  c.stroke();
  c.fillStyle = color;
  v.forEach((y, i) => {
    const x = 6 + i / (v.length - 1) * (w - 12), yy = h - 6 - (y - mn) / r * (h - 12);
    c.beginPath(); c.arc(x, yy, 2.5, 0, Math.PI * 2); c.fill();
  });
}

export function drawLine(canvas, sig, color = '#0071e3') {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth || 300, h = canvas.clientHeight || 70;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const c = canvas.getContext('2d');
  c.scale(dpr, dpr);
  c.clearRect(0, 0, w, h);
  if (!sig || sig.length < 2) return;
  const mx = Math.max(...sig.map(Math.abs)) || 1;
  c.strokeStyle = color; c.lineWidth = 2; c.lineJoin = 'round';
  c.beginPath();
  sig.forEach((v, i) => { const x = i / (sig.length - 1) * w, y = h / 2 - v / mx * (h / 2 - 4); i ? c.lineTo(x, y) : c.moveTo(x, y); });
  c.stroke();
}
