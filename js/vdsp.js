// 음성 특징 계산 (16 kHz 모노 Float32 입력). 모두 기기 안에서 계산하고 원음은 보관하지 않는다.
export const SR = 16000;
const FRAME = 400, HOP = 160, PWIN = 640;

const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.round(p / 100 * (s.length - 1))))]; };
const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
const sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
const median = a => pct(a, 50);

export function resampleTo16k(x, sr) {
  if (sr === SR) return Float32Array.from(x);
  const ratio = sr / SR, n = Math.floor(x.length / ratio), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * ratio), b = Math.min(x.length, Math.floor((i + 1) * ratio));
    let s = 0; for (let k = a; k < b; k++) s += x[k];
    out[i] = b > a ? s / (b - a) : x[a] || 0;
  }
  return out;
}

function yin(x, start) {
  const minLag = Math.floor(SR / 450), maxLag = Math.floor(SR / 60), W = PWIN - maxLag;
  if (start + PWIN > x.length) return null;
  const d = new Float32Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const v = x[start + i] - x[start + i + tau]; s += v * v; }
    d[tau] = s;
  }
  let run = 0; const c = new Float32Array(maxLag + 1); c[0] = 1;
  for (let tau = 1; tau <= maxLag; tau++) { run += d[tau]; c[tau] = run ? d[tau] * tau / run : 1; }
  let tau = -1;
  for (let t = minLag; t <= maxLag; t++) if (c[t] < 0.15) { while (t + 1 <= maxLag && c[t + 1] < c[t]) t++; tau = t; break; }
  if (tau < 0) { let best = minLag; for (let t = minLag; t <= maxLag; t++) if (c[t] < c[best]) best = t; if (c[best] > 0.35) return null; tau = best; }
  const a = c[tau - 1] ?? c[tau], b = c[tau], cc = c[tau + 1] ?? c[tau], den = a - 2 * b + cc;
  const t2 = tau + (den ? 0.5 * (a - cc) / den : 0);
  return { f0: SR / t2, ap: Math.max(1e-4, Math.min(0.999, b)) };
}

export function analyzeSpeech(x) {
  const n = Math.floor((x.length - FRAME) / HOP);
  if (n < 50) return null;
  const db = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0; const o = i * HOP;
    for (let k = 0; k < FRAME; k++) s += x[o + k] * x[o + k];
    db[i] = 10 * Math.log10(s / FRAME + 1e-12);
  }
  const all = Array.from(db), floor = pct(all, 10), top = pct(all, 97);
  const thr = Math.max(floor + 8, floor + 0.35 * (top - floor));
  let sp = all.map(v => v > thr);
  // 짧은 끊김 메우기(150 ms 미만), 짧은 잡음 제거(80 ms 미만)
  const fill = (arr, val, maxLen) => { let i = 0; while (i < arr.length) { if (arr[i] === val) { let j = i; while (j < arr.length && arr[j] === val) j++; if (i > 0 && j < arr.length && j - i < maxLen) for (let k = i; k < j; k++) arr[k] = !val; i = j; } else i++; } };
  fill(sp, false, 15); fill(sp, true, 8);
  const segs = []; for (let i = 0; i < n;) { if (sp[i]) { let j = i; while (j < n && sp[j]) j++; segs.push([i, j]); i = j; } else i++; }
  if (!segs.length) return { speechSec: 0, totalSec: x.length / SR, valid: false, reason: '말소리가 거의 감지되지 않았습니다' };

  const first = segs[0][0], last = segs[segs.length - 1][1];
  const speechFrames = segs.reduce((s, [a, b]) => s + b - a, 0), spanFrames = last - first;
  const pauses = []; for (let k = 1; k < segs.length; k++) { const g = (segs[k][0] - segs[k - 1][1]) * HOP / SR; if (g >= 0.25) pauses.push(g); }

  // 음높이
  const f0 = new Array(n).fill(null), ap = new Array(n).fill(null);
  for (const [a, b] of segs) for (let i = a; i < b; i++) { const r = yin(x, i * HOP); if (r) { f0[i] = r.f0; ap[i] = r.ap; } }
  // 옥타브 튐 제거: 5프레임 중앙값과 0.6~1.6배 밖이면 버림
  const f0c = f0.map((v, i) => { if (v == null) return null; const w = f0.slice(Math.max(0, i - 2), i + 3).filter(Boolean); const m = median(w); return m && v > 0.6 * m && v < 1.6 * m ? v : null; });
  // 발화 전체 중앙값 기준으로 0.6~1.7배 밖은 옥타브 오류로 보고 제외
  const gm = median(f0c.filter(Boolean));
  for (let i = 0; i < n; i++) if (f0c[i] && gm && (f0c[i] < 0.6 * gm || f0c[i] > 1.7 * gm)) f0c[i] = null;
  const voiced = f0c.map((v, i) => v ? i : -1).filter(i => i >= 0);
  const st = voiced.map(i => 12 * Math.log2(f0c[i] / 100));
  const rsd = a => a.length > 10 ? (pct(a, 75) - pct(a, 25)) / 1.349 : sd(a);
  const hnr = voiced.map(i => { const c = 1 - ap[i]; return 10 * Math.log10(c / (1 - c)); });
  const per = [], amp = [];
  for (let k = 1; k < voiced.length; k++) if (voiced[k] === voiced[k - 1] + 1) {
    const a = voiced[k - 1], b = voiced[k];
    per.push(Math.abs(1 / f0c[b] - 1 / f0c[a]) / (0.5 * (1 / f0c[a] + 1 / f0c[b])));
    amp.push(Math.abs(db[b] - db[a]));
  }

  // 음절 핵 수(강도 봉우리 + 유성음) → 말 속도
  const sm = all.map((_, i) => { let s = 0, c = 0; for (let k = i - 2; k <= i + 2; k++) if (k >= 0 && k < n) { s += db[k]; c++; } return s / c; });
  let syl = 0, lastPk = -99;
  for (const [a, b] of segs) for (let i = Math.max(a, 1); i < b - 1; i++) {
    if (sm[i] >= sm[i - 1] && sm[i] > sm[i + 1] && f0c[i] && i - lastPk >= 10) {
      let lo = sm[i], loR = sm[i];
      for (let k = i - 1; k >= Math.max(a, i - 25); k--) lo = Math.min(lo, sm[k]);
      for (let k = i + 1; k < Math.min(b, i + 25); k++) loR = Math.min(loR, sm[k]);
      if (sm[i] - Math.max(lo, loR) >= 2 || (sm[i] - Math.min(lo, loR) >= 4)) { syl++; lastPk = i; }
    }
  }
  const spDb = []; for (const [a, b] of segs) for (let i = a; i < b; i++) spDb.push(db[i]);
  const speechSec = speechFrames * HOP / SR, spanSec = spanFrames * HOP / SR;
  return {
    valid: speechSec >= 3,
    reason: speechSec < 3 ? '말한 시간이 3초보다 짧습니다' : '',
    totalSec: x.length / SR, speechSec, spanSec,
    snrDb: top - floor,
    speechRate: spanSec ? syl / spanSec : null,          // 음절/초 (쉼 포함)
    articRate: speechSec ? syl / speechSec : null,       // 음절/초 (쉼 제외)
    pauseCount: pauses.length,
    pausePerMin: spanSec ? pauses.length / spanSec * 60 : null,
    pauseMean: mean(pauses), pauseMax: pauses.length ? Math.max(...pauses) : 0,
    pauseRatio: spanSec ? 1 - speechSec / spanSec : null,
    f0Mean: voiced.length ? 100 * 2 ** (mean(st) / 12) : null,
    f0SdSt: rsd(st), f0RangeSt: st.length > 10 ? pct(st, 95) - pct(st, 5) : null,
    intSd: rsd(spDb), intRange: spDb.length > 10 ? pct(spDb, 95) - pct(spDb, 5) : null,
    hnr: mean(hnr), jitterApprox: per.length ? mean(per) * 100 : null, shimmerApprox: mean(amp),
    voicedRatio: speechFrames ? voiced.length / speechFrames : null
  };
}

// 여러 과제를 합친 대표값(시간 가중 평균)
export function combine(list) {
  const ok = list.filter(f => f && f.valid);
  if (!ok.length) return null;
  const keys = ['speechRate', 'articRate', 'pausePerMin', 'pauseMean', 'pauseRatio', 'f0Mean', 'f0SdSt', 'f0RangeSt', 'intSd', 'intRange', 'hnr', 'jitterApprox', 'shimmerApprox'];
  const out = { speechSec: ok.reduce((s, f) => s + f.speechSec, 0) };
  for (const k of keys) {
    const v = ok.filter(f => f[k] != null);
    const w = v.reduce((s, f) => s + f.speechSec, 0);
    out[k] = w ? v.reduce((s, f) => s + f[k] * f.speechSec, 0) / w : null;
  }
  return out;
}
