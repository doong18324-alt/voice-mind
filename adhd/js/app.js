import { analyzeSpeech, resampleTo16k, combine } from '../../js/vdsp.js';
import { ITEMS, OPTIONS, OFFICIAL, score, TESTS, READING, FEATURES } from './items.js';

const $ = s => document.querySelector(s);
const view = $('#view');
const KEY = 'onvoice-adhd-records';
const TASKS = [
  { id: 'free', title: '자유롭게 말하기', guide: '오늘 하루 있었던 일이나 요즘 하고 있는 일을 편하게 말해 주세요.', sec: 90 },
  { id: 'read', title: '문장 읽기', guide: READING, sec: 90 }
];
const MIN_SEC = 10;
let st, mic, timer;

const reset = () => { st = { consent: false, ans: Array(ITEMS.length).fill(null), q: 0, task: 0, feats: [], t0: Date.now() }; };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const steps = n => `<div class="steps">${[0, 1, 2, 3].map(i => `<i class="${i <= n ? 'done' : ''}"></i>`).join('')}</div>`;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
const save = r => { try { const a = load(); a.push(r); localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };

async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') await ctx.resume();
  const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
  mic = { stream, ctx, proc, chunks: [], level: 0 };
  proc.onaudioprocess = e => {
    const d = e.inputBuffer.getChannelData(0);
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * d[i];
    mic.level = Math.sqrt(s / (d.length / 4));
    mic.chunks.push(new Float32Array(d));
  };
  src.connect(proc); proc.connect(ctx.destination);
}
function closeMic() {
  if (!mic) return null;
  const n = mic.chunks.reduce((s, c) => s + c.length, 0), x = new Float32Array(n);
  let o = 0; for (const c of mic.chunks) { x.set(c, o); o += c.length; }
  const sr = mic.ctx.sampleRate;
  try { mic.proc.disconnect(); } catch (e) {}
  mic.stream.getTracks().forEach(t => t.stop());
  mic.ctx.close().catch(() => {});
  mic = null;
  return { x, sr };   // 원음은 분석 직후 버린다
}

function home() {
  reset();
  view.innerHTML = `<div class="wrap">
    <h1>성인 ADHD 선별</h1>
    <p class="muted">설문 6문항과 말하기 3분으로 구성됩니다. 선별 결과는 설문 점수로만 판정하고, 목소리는 측정값으로만 기록합니다.</p>
    ${OFFICIAL ? '' : '<div class="card infobox" style="margin-top:14px"><b>문항 문구 확인 필요</b><br>현재 문항은 주제만 적은 임시 표기입니다. 실제 사용 전에 공식 한국어판 문구로 바꿔야 합니다.</div>'}
    <div class="card" style="margin-top:14px">
      <p><b>안내</b></p>
      <p class="muted">이 검사는 진단이 아닙니다. 이름과 연락처는 받지 않습니다. 녹음된 소리는 기기 안에서 수치로 바꾼 뒤 바로 지우며, 어디에도 보내지 않습니다.</p>
      <label class="row" style="margin-top:14px"><input type="checkbox" id="consent" style="width:22px;height:22px"> <span>점수와 음성 측정값을 연구 자료로 활용하는 데 동의합니다(선택)</span></label>
    </div>
    <button class="btn primary block big" id="go">시작</button>
    <p class="muted" style="margin-top:18px;text-align:center"><a href="#/check">채점 확인</a> · <a href="#/records">기록</a></p>
  </div>`;
  $('#go').onclick = () => { st.consent = $('#consent').checked; survey(); };
}

function survey() {
  const k = st.q, it = ITEMS[k];
  view.innerHTML = `<div class="wrap">${steps(0)}
    <div class="card qcard">
      <div class="qno">설문 ${k + 1} / ${ITEMS.length} · 지난 6개월 기준</div>
      <div class="ql">${esc(it.text)}</div>
      <div class="opts" style="flex-direction:column">${OPTIONS.map((o, v) => `<button class="opt ${st.ans[k] === v ? 'on' : ''}" data-v="${v}">${esc(o)}</button>`).join('')}</div>
      <div class="row" style="justify-content:space-between"><button class="btn ghost" id="prev" ${k ? '' : 'disabled'}>이전</button><span class="muted">${st.ans.filter(v => v != null).length}개 응답</span></div>
    </div></div>`;
  view.querySelectorAll('.opt').forEach(b => b.onclick = () => {
    st.ans[k] = Number(b.dataset.v);
    if (k < ITEMS.length - 1) { st.q++; survey(); } else { st.task = 0; speak(); }
  });
  $('#prev').onclick = () => { st.q--; survey(); };
}

function speak() {
  const t = TASKS[st.task];
  view.innerHTML = `<div class="wrap">${steps(1 + st.task)}
    <div class="card pcard"><div class="qno" style="font-weight:700;color:var(--blue)">말하기 ${st.task + 1} / ${TASKS.length} · ${t.title}</div>
      <p class="${t.id === 'read' ? 'infobox prompt' : 'prompt'}" style="${t.id === 'read' ? 'padding:16px;border-radius:14px' : ''}">${esc(t.guide)}</p></div>
    <div class="card center">
      <button class="recbtn" id="rec">녹음</button>
      <div class="meter"><i id="lv"></i></div>
      <p class="muted" id="hint" style="text-align:center">버튼을 누르면 ${t.sec}초 동안 녹음합니다. ${MIN_SEC}초가 지나면 먼저 끝낼 수 있습니다.</p>
    </div>
    <button class="btn ghost block" id="skip">말하기 건너뛰기</button></div>`;
  let on = false, t0 = 0;
  const finish = () => {
    clearInterval(timer); on = false;
    const r = closeMic();
    $('#hint').textContent = '분석 중입니다';
    setTimeout(() => {
      const f = r ? analyzeSpeech(resampleTo16k(r.x, r.sr)) : null;
      if (!f || !f.valid) { $('#hint').textContent = (f && f.reason ? f.reason : '말소리가 충분하지 않습니다') + '. 다시 녹음해 주세요.'; $('#rec').textContent = '녹음'; $('#rec').classList.remove('on'); return; }
      st.feats[st.task] = f; next();
    }, 30);
  };
  const next = () => { if (st.task < TASKS.length - 1) { st.task++; speak(); } else result(); };
  $('#rec').onclick = async () => {
    if (on) { if ((Date.now() - t0) / 1000 >= MIN_SEC) finish(); return; }
    try { await openMic(); } catch (e) { $('#hint').textContent = '마이크를 사용할 수 없습니다. 브라우저의 마이크 권한을 확인해 주세요.'; return; }
    on = true; t0 = Date.now(); $('#rec').classList.add('on');
    timer = setInterval(() => {
      const el = (Date.now() - t0) / 1000, left = Math.max(0, Math.ceil(t.sec - el));
      $('#rec').textContent = el >= MIN_SEC ? '끝내기' : String(left);
      $('#hint').textContent = `남은 시간 ${left}초`;
      $('#lv').style.width = Math.min(100, mic ? mic.level * 600 : 0) + '%';
      if (el >= t.sec) finish();
    }, 100);
  };
  $('#skip').onclick = () => { clearInterval(timer); closeMic(); st.feats[st.task] = null; next(); };
}

const fmt = (v, unit) => v == null ? '측정 안 됨' : (unit === '%' ? (v * 100).toFixed(1) : v.toFixed(2)) + ' ' + unit;

function result() {
  const s = score(st.ans), voice = combine(st.feats.filter(Boolean));
  const rec = { at: new Date().toISOString(), consent: st.consent, ans: st.ans, s6: s.s6, s24: s.s24, pos6: s.pos6, pos24: s.pos24, speechSec: voice ? voice.speechSec : 0 };
  for (const [k] of FEATURES) rec[k] = voice ? voice[k] : null;
  save(rec);
  const both = s.pos6 && s.pos24, none = !s.pos6 && !s.pos24;
  const head = both ? '선별 검사에서 기준 이상으로 나타났습니다' : none ? '선별 검사에서 기준 미만으로 나타났습니다' : '두 채점 방식의 결과가 다릅니다';
  const sub = none ? '이 결과는 진단이 아닙니다. 일상에서 불편이 계속되면 전문가와 상담해 보시기 바랍니다.' : '이 결과는 진단이 아닙니다. 정확한 평가는 전문가 상담이 필요합니다.';
  view.innerHTML = `<div class="wrap">${steps(3)}
    <h1>결과</h1>
    <div class="card"><p style="font-size:22px;font-weight:700;line-height:1.4">${head}</p><p class="muted" style="margin-top:8px">${sub}</p></div>
    <div class="card"><p><b>설문 점수</b></p>
      <table class="ft" style="margin-top:8px">
        <tr><td>0~6점 방식 (4점 이상 양성)</td><td>${s.s6}점 · ${s.pos6 ? '양성' : '음성'}</td></tr>
        <tr><td>0~24점 방식 (14점 이상 양성)</td><td>${s.s24}점 · ${s.pos24 ? '양성' : '음성'}</td></tr>
        <tr><td>0~24점 구간</td><td>${s.band}</td></tr>
      </table></div>
    <div class="card"><p><b>음성 측정값</b></p><p class="muted">참고용이며 판정에 쓰이지 않습니다.</p>
      <table class="ft" style="margin-top:8px">${voice ? FEATURES.map(([k, label, unit]) => `<tr><td>${label}</td><td>${fmt(voice[k], unit)}</td></tr>`).join('') + `<tr><td>분석한 말소리 길이</td><td>${voice.speechSec.toFixed(0)} 초</td></tr>` : '<tr><td>말하기를 건너뛰어 측정값이 없습니다</td><td></td></tr>'}</table></div>
    <button class="btn primary block" id="again">처음으로</button></div>`;
  $('#again').onclick = home;
}

function check() {
  const rows = TESTS.map(t => { const s = score(t.ans); const ok = s.s6 === t.s6 && s.s24 === t.s24 && s.pos6 === t.pos6 && s.pos24 === t.pos24; return `<tr><td>${esc(t.name)}<br><span class="muted">기대 ${t.s6}점 / ${t.s24}점 · 계산 ${s.s6}점 / ${s.s24}점</span></td><td>${ok ? '일치' : '불일치'}</td></tr>`; }).join('');
  view.innerHTML = `<div class="wrap"><h1>채점 확인</h1>
    <p class="muted">시험 응답 세 세트를 채점해 기대 점수와 비교합니다.</p>
    <div class="card" style="margin-top:14px"><table class="ft">${rows}</table></div>
    <div class="card"><p><b>문항 문구</b></p><p class="muted">${OFFICIAL ? '공식 한국어판 문구로 표시되어 있습니다.' : '임시 표기 상태입니다. 공식 한국어판과 대조가 필요합니다.'}</p></div>
    <a class="btn ghost block" href="#/">돌아가기</a></div>`;
}

function records() {
  const a = load();
  view.innerHTML = `<div class="wrap"><h1>기록</h1>
    <p class="muted">이 기기에만 저장됩니다. 전체 ${a.length}건, 연구 활용 동의 ${a.filter(r => r.consent).length}건.</p>
    <div class="card" style="margin-top:14px"><table class="ft">${a.slice(-20).reverse().map(r => `<tr><td>${esc(r.at.slice(0, 16).replace('T', ' '))}${r.consent ? ' · 동의' : ''}</td><td>${r.s6} / ${r.s24}</td></tr>`).join('') || '<tr><td>기록이 없습니다</td><td></td></tr>'}</table></div>
    <button class="btn primary block" id="csv" ${a.length ? '' : 'disabled'}>동의한 기록 CSV로 내려받기</button>
    <button class="btn danger block" id="clr" style="margin-top:10px" ${a.length ? '' : 'disabled'}>기록 모두 지우기</button>
    <a class="btn ghost block" href="#/" style="margin-top:10px">돌아가기</a></div>`;
  $('#csv').onclick = () => {
    const cols = ['at', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 's6', 's24', 'pos6', 'pos24', 'speechSec', ...FEATURES.map(f => f[0])];
    const lines = [cols.join(',')].concat(a.filter(r => r.consent).map(r => cols.map(c => /^q\d$/.test(c) ? r.ans[Number(c[1]) - 1] : (r[c] ?? '')).join(',')));
    const u = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' }));
    const l = document.createElement('a'); l.href = u; l.download = 'adhd-screening.csv'; l.click(); URL.revokeObjectURL(u);
  };
  let armed = false;
  $('#clr').onclick = e => { if (!armed) { armed = true; e.target.textContent = '한 번 더 누르면 지워집니다'; return; } localStorage.removeItem(KEY); records(); };
}

function route() {
  clearInterval(timer); closeMic();
  const h = location.hash;
  if (h === '#/check') check(); else if (h === '#/records') records(); else home();
}
addEventListener('hashchange', route);
route();
