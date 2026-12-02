// 노트북 현장 모드: 음성 안내(TTS), 말끝 자동 판정, 끼어들기, 기기 안 음성인식(Whisper), 응답 채점
// 원칙: 음성·글자 변환·채점은 모두 이 브라우저 안에서 끝난다. 들은 말(글자)과 응답 음성은 저장하지 않는다.
import { settings } from './store.js';

/* ---------- 현장 모드 판별 ---------- */
export const fieldCapable = () => !!navigator.gpu && !matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) >= 700;
export const fieldOn = () => { const m = settings.get().fieldMode || 'auto'; return m === 'on' || (m === 'auto' && fieldCapable()); };
export const fieldOpts = () => { const s = settings.get(); return { model: s.sttModel || 'base', endSil: s.endSil || 1.0, barge: s.barge !== false, autoNext: !!s.autoNext }; };

/* ---------- 음성 안내(TTS) ---------- */
let voice = null;
function pickVoice() {
  return new Promise(res => {
    if (!('speechSynthesis' in window)) return res(null);
    const go = () => {
      const vs = speechSynthesis.getVoices().filter(v => /^ko/i.test(v.lang));
      res(vs.find(v => v.localService && /yuna|유나|sora|female|여/i.test(v.name)) || vs.find(v => v.localService) || vs[0] || null);
    };
    if (speechSynthesis.getVoices().length) return go();
    speechSynthesis.onvoiceschanged = go; setTimeout(go, 1200);
  });
}
// 말하는 동안 onTick(진행) 호출. stop()으로 중간에 끊을 수 있다(끼어들기).
export function speak(text, { avatar, onDone } = {}) {
  let ended = false, timer = 0;
  const finish = why => { if (ended) return; ended = true; clearInterval(timer); avatar?.setState('idle'); onDone?.(why); };
  const handle = { stop: () => { try { speechSynthesis.cancel(); } catch (e) {} finish('stopped'); }, get ended() { return ended; } };
  avatar?.setState('speaking');
  timer = setInterval(() => avatar?.pulse(0.5 + Math.random() * 0.5), 140);
  (async () => {
    if (voice === null) voice = (await pickVoice()) || false;
    if (!voice || !('speechSynthesis' in window)) { setTimeout(() => finish('done'), Math.min(9000, 600 + text.length * 110)); return; }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang || 'ko-KR'; u.rate = 0.96; u.pitch = 1.02;
    u.onboundary = () => avatar?.pulse(1);
    u.onend = () => finish('done'); u.onerror = () => finish('done');
    speechSynthesis.cancel(); speechSynthesis.speak(u);
    setTimeout(() => finish('done'), 2500 + text.length * 160);    // 브라우저가 onend를 놓치는 경우 대비
  })();
  return handle;
}
export const ttsName = async () => { if (voice === null) voice = (await pickVoice()) || false; return voice ? voice.name : ''; };

/* ---------- 마이크·말끝 판정 ---------- */
// 대화용 마이크는 반향 제거를 켠다(과제 녹음용 마이크와 별개).
export async function openEar() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') await ctx.resume();
  const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(1024, 1, 1);
  const ear = { stream, ctx, level: 0, noise: 0.004, listeners: new Set(), sr: ctx.sampleRate };
  const hist = [];
  proc.onaudioprocess = e => {
    const d = e.inputBuffer.getChannelData(0);
    let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const lv = Math.sqrt(s / d.length); ear.level = lv;
    hist.push(lv); if (hist.length > 140) hist.shift();
    // 잡음 바닥: 최근 3초의 하위 20% 값
    if (hist.length > 20) { const so = [...hist].sort((a, b) => a - b); ear.noise = Math.max(0.0015, so[Math.floor(so.length * 0.2)]); }
    ear.listeners.forEach(f => f(d, lv, d.length / ear.sr));
  };
  src.connect(proc); proc.connect(ctx.destination);
  ear.close = () => { try { proc.disconnect(); } catch (e) {} stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}); };
  return ear;
}

// 말이 시작될 때까지 기다렸다가, 무음이 endSil초 이어지면 끝난 것으로 본다.
export function listen(ear, { endSil = 1.0, maxWait = 10, maxLen = 20, avatar, onStart, ctl } = {}) {
  return new Promise(res => {
    const pre = [], buf = []; let preLen = 0, started = false, above = 0, below = 0, waited = 0, len = 0, peak = 0, speechT = 0, fin = false;
    const thr = () => Math.max(ear.noise * 3, 0.006);
    const done = r => { if (fin) return; fin = true; ear.listeners.delete(fn); avatar?.level(0); res(r); };
    if (ctl) ctl.cancel = () => done({ cancel: true });
    const fn = (d, lv, dt) => {
      avatar?.level(started ? lv : lv * 0.4);
      const c = new Float32Array(d);
      if (!started) {
        pre.push(c); preLen += dt; while (preLen > 0.35 && pre.length > 1) { preLen -= pre.shift().length / ear.sr; }
        waited += dt;
        above = lv > thr() ? above + dt : 0;
        if (above >= 0.12) { started = true; buf.push(...pre); onStart?.(); }
        else if (waited > maxWait) done({ timeout: true });
        return;
      }
      buf.push(c); len += dt; peak = Math.max(peak, lv);
      if (lv > thr() * 0.8) { below = 0; speechT += dt; } else below += dt;
      if (below >= endSil || len >= maxLen) {
        let n = 0; buf.forEach(b => n += b.length);
        const x = new Float32Array(n); let o = 0; buf.forEach(b => { x.set(b, o); o += b.length; });
        done({ audio: x, sr: ear.sr, speechSec: speechT, dur: len });
      }
    };
    ear.listeners.add(fn);
  });
}

// 안내 음성이 나오는 동안 사용자가 말을 시작하면 cb 호출. 스피커 소리 새어 들어옴(leak)보다 충분히 커야 한다.
export function watchBarge(ear, cb, leak = 0) {
  let t = 0, t0 = performance.now();
  const fn = (d, lv, dt) => {
    if (performance.now() - t0 < 500) return;
    const thr = Math.max(ear.noise * 6, leak * 2.2, 0.02);
    t = lv > thr ? t + dt : Math.max(0, t - dt);
    if (t >= 0.3) { ear.listeners.delete(fn); cb(); }
  };
  ear.listeners.add(fn);
  return () => ear.listeners.delete(fn);
}
// 안내 음성이 스피커에서 마이크로 얼마나 새어 들어오는지 잰다(첫 인사 동안).
export function measureLeak(ear) {
  const vals = []; const fn = (d, lv) => vals.push(lv); ear.listeners.add(fn);
  return () => { ear.listeners.delete(fn); if (!vals.length) return 0; vals.sort((a, b) => a - b); return vals[Math.floor(vals.length * 0.95)]; };
}

/* ---------- 기기 안 음성인식(Whisper) ---------- */
const STT_CFG = {
  base: [{ model: 'Xenova/whisper-base', device: 'webgpu', dtype: 'fp32' }, { model: 'Xenova/whisper-base', device: 'wasm', dtype: 'q8' }],
  small: [{ model: 'Xenova/whisper-small', device: 'wasm', dtype: 'q8' }, { model: 'Xenova/whisper-base', device: 'wasm', dtype: 'q8' }]
};
const stt = { p: null, asr: null, err: null, pct: 0, label: '', key: '', subs: new Set() };
export const sttState = () => ({ ready: !!stt.asr, err: stt.err, pct: stt.pct, label: stt.label, loading: !!stt.p && !stt.asr && !stt.err });
export const onStt = f => { stt.subs.add(f); return () => stt.subs.delete(f); };
const emit = () => stt.subs.forEach(f => { try { f(sttState()); } catch (e) {} });
export function loadSTT(which = fieldOpts().model) {
  if (stt.p && stt.key === which) return stt.p;
  stt.key = which; stt.err = null; stt.asr = null; stt.pct = 0;
  stt.p = (async () => {
    let mod = null;
    for (const u of ['https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm', 'https://esm.sh/@huggingface/transformers@4.3.2']) {
      try { mod = await import(u); if (mod?.pipeline) break; } catch (e) { console.warn('transformers.js 불러오기 실패', u, e); }
    }
    if (!mod?.pipeline) throw new Error('음성 인식 라이브러리를 불러오지 못했습니다(인터넷 연결 확인)');
    const { pipeline, env } = mod;
    env.allowLocalModels = false;
    const files = {};
    for (const c of STT_CFG[which] || STT_CFG.base) {
      if (c.device === 'webgpu' && !navigator.gpu) continue;
      try {
        stt.label = `${c.model.split('/')[1]} · ${c.device === 'webgpu' ? 'GPU' : 'CPU'}`; emit();
        stt.asr = await pipeline('automatic-speech-recognition', c.model, {
          device: c.device, dtype: c.dtype,
          progress_callback: p => {
            if (p.status === 'progress' && p.total) { files[p.file] = [p.loaded, p.total]; const v = Object.values(files); stt.pct = Math.round(100 * v.reduce((a, b) => a + b[0], 0) / v.reduce((a, b) => a + b[1], 0)); emit(); }
          }
        });
        // 첫 실행 준비(셰이더 컴파일 등)를 미리 해 둔다
        await stt.asr(new Float32Array(16000), { language: 'korean', task: 'transcribe' });
        stt.pct = 100; emit();
        return stt.asr;
      } catch (e) { console.warn('STT 설정 실패', c, e); stt.asr = null; }
    }
    throw new Error('음성 인식 모델을 불러오지 못했습니다');
  })().catch(e => { stt.err = e.message || String(e); emit(); throw e; });
  return stt.p;
}
const to16k = (x, sr) => {
  if (sr === 16000) return x;
  const r = sr / 16000, n = Math.floor(x.length / r), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.floor(i * r), b = Math.min(x.length, Math.floor((i + 1) * r)); let s = 0; for (let j = a; j < b; j++) s += x[j]; y[i] = s / Math.max(1, b - a); }
  return y;
};
const HALLU = /시청해\s*주셔서|구독|좋아요|알림\s*설정|자막|MBC|KBS|SBS|뉴스였습니다|다음\s*영상/;
export async function transcribe(audio, sr) {
  if (!stt.asr) return null;
  const x = to16k(audio, sr);
  const out = await stt.asr(x, { language: 'korean', task: 'transcribe' });
  x.fill(0);
  const t = (out?.text || '').trim();
  return HALLU.test(t) ? '' : t;
}

/* ---------- 응답 채점(규칙 기반, 최종 확정은 평가자) ---------- */
const kw = s => new RegExp((s.length === 1 ? '(?<![가-힣])' : '') + s.split('').map(ch => ch === ' ' ? '\\s*' : ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*').join(''), 'g');
const PHQ_KW = [
  [3, ['거의 매일', '매일', '맨날', '날마다', '하루도 빠짐', '하루 종일', '항상', '늘', '내내', '매번', '계속']],
  [2, ['일주일 이상', '일주일', '절반', '반 이상', '자주', '꽤', '많이', '종종', '열흘', '며칠 이상']],
  [1, ['며칠', '가끔', '조금', '약간', '이틀', '사흘', '하루 이틀', '한두 번', '두세 번', '몇 번', '간혹', '한 번', '드물게', '어쩌다', '좀']],
  [0, ['전혀', '없었', '없어', '없습', '없음', '없다', '없던', '아니요', '아뇨', '안 그', '괜찮', '그런 적 없']]
];
const FUNC_KW = [
  [3, ['매우', '아주', '너무', '엄청', '정말 힘', '굉장히', '심하게']],
  [2, ['많이', '꽤', '상당히']],
  [1, ['약간', '조금', '좀', '살짝']],
  [0, ['전혀', '어렵지 않', '어렵진 않', '안 어려', '괜찮', '문제없', '문제 없', '없었', '아니요']]
];
const NEG = /^\s*(?:은|는|까지는|까지|도)?\s*(?:그런\s*)?(?:건|것은|거는|게)?\s*(?:아니|아녜|아닌|않)/;
function scoreBy(table, text) {
  if (!text) return null;
  const hits = [];
  table.forEach(([v, words]) => words.forEach(w => { const re = kw(w); let m; while ((m = re.exec(text))) hits.push({ v, s: m.index, e: m.index + m[0].length, w }); }));
  if (!hits.length) return null;
  // "매일은 아니고"처럼 바로 뒤에 부정이 붙은 표현은 빼고, 부정 표현(0점)이 그 부정 자체면 함께 뺀다
  const negated = new Set();
  hits.forEach(h => { if (h.v > 0 && NEG.test(text.slice(h.e, h.e + 12))) { negated.add(h); hits.forEach(z => { if (z.v === 0 && z.s >= h.e && z.s <= h.e + 12) negated.add(z); }); } });
  const ok = hits.filter(h => !negated.has(h));
  if (!ok.length) return null;
  // 겹치는 짧은 표현은 긴 표현에 흡수, 가장 나중에 말한 표현을 답으로 본다
  const keep = ok.filter(h => !ok.some(o => o !== h && o.s <= h.s && o.e >= h.e && (o.e - o.s) > (h.e - h.s)));
  keep.sort((a, b) => a.e - b.e || (a.e - a.s) - (b.e - b.s));
  const last = keep[keep.length - 1];
  return { v: last.v, cue: last.w };
}
// 숫자로 답해도 알아듣는다: "0", "1번", "2점이요", "삼", "셋이요" 등 (0 전혀, 1 며칠·약간, 2 일주일 이상·많이, 3 거의 매일·매우)
const NUM = { '0': 0, '영': 0, '공': 0, '빵': 0, 'zero': 0, '1': 1, '일': 1, '하나': 1, '한': 1, '2': 2, '이': 2, '둘': 2, '두': 2, '3': 3, '삼': 3, '셋': 3, '세': 3 };
const NUM_ONLY = /^\s*(?:음+|어+|그+|저+|답은?|정답은?|제\s*답은?)?[\s,.]*(0|1|2|3|영|공|빵|일|하나|이|둘|삼|셋)\s*(?:번|점)?\s*(?:이요|요|이에요|예요|입니다|이라고요|이요\?)?[\s.!?~]*$/;
const NUM_IN = /(?<![0-9])([0-3])\s*(?:번|점)?(?![0-9]|\s*(?:주|일|시|분|개월|달|년|살|회|번째|명))|(?<![가-힣])(영|공|빵|하나|둘|셋|삼)\s*(?:번|점)(?![가-힣])|(?<![가-힣])(일|이)\s*(?:번|점)(?![가-힣])/g;
function scoreNum(text) {
  if (!text) return null;
  const m = text.match(NUM_ONLY);
  if (m) return { v: NUM[m[1]], cue: m[1] + '번' };
  return null;
}
function scoreNumLoose(text) {
  let last = null, m; NUM_IN.lastIndex = 0;
  while ((m = NUM_IN.exec(text))) last = m[1] || m[2] || m[3];
  return last != null && NUM[last] != null ? { v: NUM[last], cue: last + '번' } : null;
}
const withNum = table => t => scoreNum(t) || scoreBy(table, t) || (t ? scoreNumLoose(t) : null);
export const scorePhq = withNum(PHQ_KW);
export const scoreFunc = withNum(FUNC_KW);
