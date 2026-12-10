import { $, $$, esc, uid, toast, fmtDate, round } from './ui.js';
import { analyzeSpeech, resampleTo16k, combine } from './vdsp.js';
import { TASKS, SCENE, PHQ, PHQ_OPT, FEATURES, GDS, gdsScore } from './content.js';
import { settings, sessions, enqueue, flush, pending, lastSync } from './store.js';
import { predict, MODEL } from './model.js';
import { fieldOn, fieldCapable, fieldOpts, speak, openEar, listen, watchBarge, measureLeak, loadSTT, sttState, onStt, transcribe, scorePhq, scoreFunc, ttsName } from './field.js';
import { createAvatar } from './avatar.js';
import { createGuide, warmGuide } from './guide.js';

const view = $('#view');
let S = null;            // 진행 중 세션
let mic = null;          // { stream, ctx, proc, level }
let cleanup = null;

/* ---------- 마이크 ---------- */
async function openMic() {
  if (mic) { if (mic.ctx.state === 'suspended') await mic.ctx.resume(); return mic; }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') await ctx.resume();
  const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
  mic = { stream, ctx, proc, chunks: null, level: 0 };
  proc.onaudioprocess = e => {
    const d = e.inputBuffer.getChannelData(0);
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * d[i];
    mic.level = Math.sqrt(s / (d.length / 4));
    if (mic.chunks) mic.chunks.push(new Float32Array(d));
  };
  src.connect(proc); proc.connect(ctx.destination);
  return mic;
}
function closeMic() {
  if (!mic) return;
  try { mic.proc.disconnect(); } catch (e) {}
  mic.stream.getTracks().forEach(t => t.stop());
  mic.ctx.close().catch(() => {});
  mic = null;
}
const wake = on => { try { if (on && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => (wake.l = l)).catch(() => {}); else if (wake.l) { wake.l.release(); wake.l = null; } } catch (e) {} };

/* ---------- 화면 ---------- */
const steps = i => `<div class="steps">${TASKS.map((_, k) => `<i class="${k < i ? 'done' : ''}"></i>`).join('')}<i class="${i > TASKS.length ? 'done' : ''}"></i></div>`;

function home() {
  const all = sessions.all().sort((a, b) => b.time - a.time), st = settings.get();
  view.innerHTML = `<div class="wrap">
    <section class="hero">
      <img class="wordmark" src="icons/logo-wordmark.png" alt="OnVoice 온보이스">
      <h1>목소리로<br><span class="grad">마음을 살핍니다.</span></h1>
    </section>
    <a class="btn primary block" href="#/new">새 측정 시작</a>
    <div class="grid g3" style="margin-top:14px"><div class="kpi"><div class="k">측정</div><div class="v">${all.length}<small>회</small></div></div><div class="kpi"><div class="k">참여자</div><div class="v">${new Set(all.map(s => s.subject.code)).size}<small>명</small></div></div><div class="kpi"><div class="k">전송 대기</div><div class="v">${pending()}<small>건</small></div></div></div>
    <div class="sechead"><h3>최근 측정</h3><a href="#/settings">설정</a></div>
    <div class="card list">${all.slice(0, 30).map(s => `<a class="it" href="#/result/${s.id}" style="color:inherit"><div class="grow"><div class="ttl">${esc(s.subject.code)}${s.subject.name ? ' · ' + esc(s.subject.name) : ''} <span class="badge ${lvCls(s.level)}">${lvLabel(s.level)}</span></div><div class="sub">${fmtDate(s.time, true)} · ${esc(s.summary)}</div></div></a>`).join('') || '<p class="muted">아직 측정 기록이 없습니다.</p>'}</div>
  </div>`;
}
const lvCls = l => ({ ok: 'lv-ok', note: 'lv-note', warn: 'lv-warn', risk: 'lv-risk' }[l] || 'lv-none');
const lvLabel = l => ({ ok: '양호', note: '관찰', warn: '주의', risk: '위험' }[l] || '-');

function newSession() {
  const st = settings.get();
  view.innerHTML = `<div class="wrap"><div class="eyebrow">새 측정</div><h1>참여자 정보</h1>
    <div class="card" style="margin-top:14px">
      <label class="field"><span>참여자 코드 (필수, 실명 대신 사용)</span><input class="input" id="code" placeholder="예: SCV-001"></label>
      <label class="field"><span>이름 (선택)</span><input class="input" id="name"></label>
      <div class="grid g2"><label class="field"><span>출생연도</span><input class="input" id="by" inputmode="numeric" placeholder="1955"></label>
      <label class="field"><span>성별</span><select class="input" id="sex"><option value="">선택</option><option value="F">여</option><option value="M">남</option></select></label></div>
      <label class="field"><span>평가자</span><input class="input" id="as" value="${esc(st.assessor)}"></label>
    </div>
    <div class="infobox">녹음은 약 5분 걸립니다. 조용한 곳에서 휴대폰을 입에서 20~30cm 떨어진 탁자 위에 두세요. 원음은 저장하지 않으며, 음성 지표와 설문 응답만 기록됩니다. 결과를 연구(판정 모델 개발)에 쓰려면 아래 연구 활용 동의를 따로 받아 주세요.</div>
    <label class="row" style="margin:12px 0"><input type="checkbox" id="ok"> <span><b>측정 동의(필수)</b> 측정 목적과 기록 항목을 설명했고 참여자가 동의했습니다.</span></label>
    <label class="row" style="margin:12px 0"><input type="checkbox" id="rc"> <span><b>연구 활용 동의(선택)</b> 음성 지표와 설문 점수를 코드화된 상태로 판정 모델 개발 연구에 쓰는 데 참여자가 서면으로 동의했습니다.</span></label>
    <div id="err"></div>
    <button class="btn primary block" id="go">녹음 시작 준비</button></div>`;
  $('#go').onclick = async () => {
    const code = $('#code').value.trim(), by = +$('#by').value || null;
    const errs = [];
    if (!code) errs.push('참여자 코드');
    if (by && (by < 1900 || by > new Date().getFullYear())) errs.push('출생연도');
    if (!$('#ok').checked) errs.push('동의 확인');
    if (errs.length) { $('#err').innerHTML = `<div class="riskbox">확인해 주세요: ${errs.join(', ')}</div>`; return; }
    settings.set({ assessor: $('#as').value.trim() });
    try { await openMic(); } catch (e) { $('#err').innerHTML = '<div class="riskbox">마이크 권한이 필요합니다. 브라우저 설정에서 마이크를 허용해 주세요.</div>'; return; }
    S = { id: uid(), time: Date.now(), subject: { code, name: $('#name').value.trim(), birthYear: by, sex: $('#sex').value, research: $('#rc').checked }, tasks: {}, quality: {}, mode: fieldOn() ? 'field' : 'mobile' };
    if (S.mode === 'field') { loadSTT().catch(() => {}); warmGuide(); }
    location.hash = '#/task/0';
  };
}

function taskView(i) {
  if (!S) { location.hash = '#/'; return; }
  const t = TASKS[i];
  if (!t) { location.hash = '#/phq'; return; }
  const fld = S.mode === 'field';
  view.innerHTML = `<div class="wrap"><div class="eyebrow">녹음 ${i + 1} / ${TASKS.length}</div>${steps(i)}<h1>${esc(t.title)}</h1>

    <div class="card pcard"><p class="prompt">${esc(t.prompt)}</p>${t.text ? `<div class="infobox prompt">${esc(t.text)}</div>` : ''}${t.scene ? SCENE : ''}</div>
    <div class="card center">
      <button class="recbtn" id="rec">녹음</button>
      <div class="meter"><i id="lv"></i></div>
      <div class="grid g2"><div class="kpi"><div class="k">녹음 시간</div><div class="v" id="tm">0<small>초</small></div></div><div class="kpi"><div class="k">최대</div><div class="v">${t.max}<small>초</small></div></div></div>
      <p class="muted" id="hint" style="margin-top:8px">버튼을 누르고 말씀하세요. 다 말했으면 다시 누릅니다.</p>
      <div id="qa"></div>
    </div>
    ${t.skippable ? '<button class="btn ghost block" id="skip">이 과제 건너뛰기</button>' : ''}
  </div>`;
  let recording = false, t0 = 0, timer = null, raf = 0, av = null, tts = null;
  // AI 안내자는 PHQ 대화형 문진에서만 보여 준다
  const meter = () => { if (mic) $('#lv') && ($('#lv').style.width = Math.min(100, mic.level * 400) + '%'); raf = requestAnimationFrame(meter); };
  meter();
  const stop = async () => {
    recording = false; clearInterval(timer); wake(false);
    const btn = $('#rec'); btn.classList.remove('on'); btn.textContent = '분석 중'; btn.disabled = true;
    const chunks = mic.chunks; mic.chunks = null;
    const dur = (performance.now() - t0) / 1000;
    if (dur < t.min) { btn.textContent = '다시'; btn.disabled = false; $('#hint').textContent = `${t.min}초 이상 말씀해 주세요.`; return; }
    await new Promise(r => setTimeout(r, 30));
    let len = 0; chunks.forEach(c => len += c.length);
    const x = new Float32Array(len); let o = 0; chunks.forEach(c => { x.set(c, o); o += c.length; });
    const f = analyzeSpeech(resampleTo16k(x, mic.ctx.sampleRate));
    x.fill(0);
    const bad = !f || !f.valid || f.snrDb < 15;
    S.tasks[t.k] = f ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'number' ? round(v, 3) : v])) : null;
    btn.textContent = '다시'; btn.disabled = false; $('#hint').textContent = '다시 녹음하려면 버튼을 누르세요.';
    $('#qa').innerHTML = bad
      ? `<div class="warnbox">${esc(f?.reason || '')}${f && f.snrDb < 15 ? ' 주변 소음이 큽니다(신호대잡음 ' + Math.round(f.snrDb) + 'dB).' : ''} 다시 녹음하거나 그대로 진행할 수 있습니다.</div><button class="btn primary block" id="next">그대로 다음</button>`
      : `<div class="infobox">말한 시간 ${round(f.speechSec, 0)}초 · 말 속도 ${round(f.speechRate, 1)}음절/초 · 음높이 ${round(f.f0Mean, 0)}Hz</div><button class="btn primary block" id="next">다음</button>`;
    $('#next').onclick = () => { location.hash = '#/task/' + (i + 1); };
  };
  $('#rec').onclick = async () => {
    if (recording) return stop();
    tts?.stop();
    try { await openMic(); } catch (e) { toast('마이크 권한이 필요합니다'); return; }
    $('#qa').innerHTML = '';
    mic.chunks = []; recording = true; t0 = performance.now(); wake(true);
    const btn = $('#rec'); btn.classList.add('on'); btn.textContent = '정지';
    $('#hint').textContent = '말씀하세요. 끝나면 정지를 누릅니다.';
    timer = setInterval(() => { const s = (performance.now() - t0) / 1000; $('#tm').innerHTML = Math.floor(s) + '<small>초</small>'; if (s >= t.max) stop(); }, 250);
  };
  if ($('#skip')) $('#skip').onclick = () => { S.tasks[t.k] = { skipped: true }; location.hash = '#/task/' + (i + 1); };
  cleanup = () => { cancelAnimationFrame(raf); clearInterval(timer); if (mic) mic.chunks = null; wake(false); tts?.stop(); av?.dispose(); };
}

function phqView() {
  if (!S) { location.hash = '#/'; return; }
  closeMic();
  if (S.mode === 'field' && !S.manual) return interviewView();
  const ans = {};
  view.innerHTML = `<div class="wrap"><div class="eyebrow">마지막 단계</div>${steps(TASKS.length + 1)}<h1>마음 상태 설문 (PHQ-9)</h1>
    <div class="infobox">지난 2주 동안 다음 문제들로 얼마나 자주 불편했는지 골라 주세요.</div>
    <div class="card">${PHQ.map((q, k) => `<div class="q"><div class="ql">${k + 1}. ${esc(q)}</div><div class="opts">${PHQ_OPT.map(([l, v]) => `<button class="opt" data-q="q${k + 1}" data-v="${v}">${l}</button>`).join('')}</div></div>`).join('')}
    <div class="q"><div class="ql">이 문제들 때문에 일, 집안일, 대인관계가 얼마나 어려웠습니까?</div><div class="opts">${[['전혀 어렵지 않음', 0], ['약간 어려움', 1], ['많이 어려움', 2], ['매우 어려움', 3]].map(([l, v]) => `<button class="opt" data-q="func" data-v="${v}">${l}</button>`).join('')}</div></div></div>
    <div id="err"></div><button class="btn primary block" id="done">결과 보기</button>
    ${S.mode === 'field' ? '<button class="btn ghost block" id="talk" style="margin-top:8px">대화형 문진으로 돌아가기</button>' : ''}
    <p class="muted" style="font-size:13px;margin-top:8px">PHQ-9는 Pfizer가 무상 사용을 허용한 선별 도구입니다.</p></div>`;
  $$('.opt').forEach(b => b.onclick = () => { ans[b.dataset.q] = +b.dataset.v; $$(`.opt[data-q="${b.dataset.q}"]`).forEach(x => x.classList.toggle('on', x === b)); });
  if ($('#talk')) $('#talk').onclick = () => { S.manual = false; phqView(); };
  $('#done').onclick = () => {
    const miss = PHQ.map((_, k) => 'q' + (k + 1)).filter(k => ans[k] == null);
    if (miss.length) { $('#err').innerHTML = `<div class="riskbox">응답하지 않은 문항: ${miss.map(m => m.slice(1)).join(', ')}번</div>`; return; }
    finish(ans);
  };
}

/* ---------- 노트북 현장 모드: 대화형 PHQ-9 ---------- */
const FUNC_OPT = [['전혀 어렵지 않음', 0], ['약간 어려움', 1], ['많이 어려움', 2], ['매우 어려움', 3]];
const ACK = ['네, 알겠습니다.', '네, 말씀 감사합니다.', '네.', '네, 알겠어요.'];
function interviewView() {
  const ITEMS = [
    ...PHQ.map((q, k) => ({ key: 'q' + (k + 1), no: k + 1, text: q, say: `지난 2주 동안, ${q}. 이런 일이 얼마나 자주 있으셨어요?`, opts: PHQ_OPT, score: scorePhq, rk: 're_phq', re: '전혀 없음, 며칠, 일주일 이상, 거의 매일 중에서 다시 한 번 말씀해 주시겠어요?' })),
    { key: 'func', no: 10, text: '이 문제들 때문에 일, 집안일, 대인관계가 얼마나 어려웠습니까?', say: '마지막으로, 이런 문제들 때문에 일이나 집안일, 다른 사람과 지내는 게 얼마나 어려우셨어요? 전혀 어렵지 않음, 약간, 많이, 매우 중에서 말씀해 주세요.', opts: FUNC_OPT, score: scoreFunc, rk: 're_func', re: '전혀 어렵지 않음, 약간, 많이, 매우 중에서 다시 한 번 말씀해 주시겠어요?' }
  ];
  const O = fieldOpts(), ans = {};
  let i = 0, leakDone = false, ear = null, av = null, tts = null, ctl = {}, tok = 0, leak = 0, barge = O.barge, safetyOk = false, offStt = null;
  view.innerHTML = `<div class="wrap"><div class="eyebrow">마지막 단계 · 대화형 문진</div>${steps(TASKS.length + 1)}
    <div class="stage"><div class="av" id="av"></div><div class="chip" id="chip">준비</div><div class="cap" id="cap">대화 시작을 누르면 안내 캐릭터가 PHQ-9 문항을 하나씩 읽어 드립니다.</div></div>
    <div class="sttbar" id="sttbar"></div>
    <div id="qwrap"></div>
    <div id="safety"></div>
    <div class="row" id="ctrl"><button class="btn primary" id="start">대화 시작</button></div>
    <button class="btn ghost block" id="manual" style="margin-top:8px">버튼 설문으로 바꾸기</button>
    <p class="muted" style="font-size:13px;margin-top:10px">음성 인식은 이 노트북 안에서만 처리합니다. 들은 말과 응답 음성은 저장하지 않고, 확정한 점수만 남깁니다. 제안된 응답은 평가자가 확인한 뒤 확정합니다.</p></div>`;
  av = createGuide($('#av')) || createAvatar($('#av'));
  const chip = (t, c = '') => { $('#chip').textContent = t; $('#chip').className = 'chip ' + c; };
  const cap = t => { $('#cap').textContent = t; };
  const sttBar = st => {
    const el = $('#sttbar'); if (!el) return;
    el.innerHTML = st.ready ? `<span class="ok">●</span> 음성 인식 준비됨 · ${esc(st.label)}`
      : st.err ? `<span class="bad">●</span> 음성 인식을 쓸 수 없습니다. 평가자가 응답을 직접 선택합니다.`
      : `<span class="wait">●</span> 음성 인식 모델 받는 중 ${st.pct || 0}% · ${esc(st.label || '')} <small>(처음 한 번만, 이후에는 저장된 모델 사용)</small><div class="pbar"><i style="width:${st.pct || 0}%"></i></div>`;
  };
  sttBar(sttState()); offStt = onStt(sttBar); loadSTT().catch(() => {});
  // 키에 해당하는 립싱크 영상이 있으면 영상으로, 없으면 일러스트+브라우저 음성으로 말한다
  const say = (text, mine, k) => new Promise(res => {
    if (k && av.has?.(k)) { cap(av.text(k)); tts = av.say(k, why => { if (why === 'error') { tts = speak(text, { onDone: w => res(w) }); } else res(why); }); }
    else { cap(text); tts = speak(text, { avatar: av, onDone: why => res(why) }); }
    if (mine) mine({ stop: () => tts?.stop() });
  });

  function render() {
    const it = ITEMS[i];
    $('#qwrap').innerHTML = `<div class="card qcard"><div class="qno">${it.no <= 9 ? `${it.no} / 9` : '생활 영향'}</div><div class="ql">${esc(it.text)}</div>
      <div class="opts">${it.opts.map(([l, v]) => `<button class="opt ${ans[it.key] === v ? 'on' : ''}" data-v="${v}">${l}<small>${v}</small></button>`).join('')}</div>
      <div class="heard" id="heard"></div>
      <div class="row" style="margin-top:10px"><button class="btn ghost" id="prev" ${i === 0 ? 'disabled' : ''}>◀ 이전 문항</button><button class="btn ghost" id="reask">다시 묻기</button></div>
      <div class="muted" style="font-size:12px;margin-top:6px">답을 누르면 바로 다음 문항으로 넘어갑니다. 키보드: 0~3</div></div>`;
    $$('#qwrap .opt').forEach(b => b.onclick = () => { pick(+b.dataset.v); confirm1(); });
    $('#reask').onclick = () => ask();
    $('#prev').onclick = () => back();
  }
  function pick(v, sugg) {
    const it = ITEMS[i]; ans[it.key] = v;
    $$('#qwrap .opt').forEach(b => { b.classList.toggle('on', +b.dataset.v === v); b.classList.toggle('sugg', !!sugg && +b.dataset.v === v); });
  }
  function back() {
    if (i === 0) return;
    tok++; ctl.cancel?.(); tts?.stop(); $('#safety').innerHTML = '';
    i--; render(); ask();
  }
  async function ask(retry) {
    const my = ++tok; const it = ITEMS[i];
    ctl.cancel?.(); tts?.stop();
    let barged = false, unWatch = null;
    chip('말하는 중', 'speak');
    const stopLeak = leakDone ? null : measureLeak(ear);
    await say(retry ? it.re : it.say, h => { if (barge && ear && leakDone) unWatch = watchBarge(ear, () => { barged = true; h.stop(); }, leak); }, retry ? it.rk : it.key);
    unWatch?.();
    if (stopLeak) { leak = stopLeak(); leakDone = true; if (barge && leak > 0.08) { barge = false; toast('스피커 소리가 마이크로 크게 들어와 끼어들기를 껐습니다. 헤드셋을 쓰면 켤 수 있습니다.'); } }
    if (my !== tok) return;
    await hear(my, it, retry, barged);
  }
  async function hear(my, it, retry, barged) {
    chip('듣는 중', 'listen'); av.setState('listening'); if (!barged) cap('편하게 말씀해 주세요.');
    ctl = {};
    let r = await listen(ear, { endSil: O.endSil, maxWait: 12, avatar: av, ctl, onStart: () => cap('듣고 있어요…') });
    if (my !== tok || r.cancel) return;
    if (r.timeout) {
      av.setState('idle');
      if (!retry) { await say('천천히 생각하셔도 괜찮아요. 준비되시면 말씀해 주세요.', null, 'wait'); if (my !== tok) return; return hear(my, it, true); }
      chip('응답 대기', ''); cap('평가자가 응답을 선택하거나 다시 묻기를 누릅니다.'); return;
    }
    av.setState('thinking'); chip('생각 중', 'think');
    let text = null;
    try { text = sttState().ready ? await transcribe(r.audio, r.sr) : null; } catch (e) { text = null; }
    r.audio.fill(0); r = null;
    if (my !== tok) return;
    const sg = text ? it.score(text) : null;
    $('#heard').innerHTML = text != null ? `들은 말: <q>${esc(text || '(알아듣지 못함)')}</q>${sg ? ` → <b>${esc(it.opts.find(o => o[1] === sg.v)[0])}</b> 제안` : ''}` : '<span class="muted">음성 인식이 준비되지 않아 응답을 직접 선택해 주세요.</span>';
    av.setState('idle');
    if (sg) {
      pick(sg.v, true); av.nod();
      { const a = (i + sg.v) % ACK.length; await say(ACK[a], null, 'ack' + a); } if (my !== tok) return;
      chip('확인 대기', ''); cap('맞으면 표시된 답을 눌러 주세요. 다른 답을 누르셔도 됩니다.');
      if (O.autoNext && it.key !== 'q9') return confirm1();
    } else if (text != null && !retry) {
      await say('죄송해요, 잘 못 알아들었어요. ' + it.re, null, it.rk); if (my !== tok) return;
      return hear(my, it, true);
    } else { chip('응답 대기', ''); cap('평가자가 응답을 선택해 주세요.'); }
  }
  async function confirm1() {
    const it = ITEMS[i];
    if (ans[it.key] == null) return;
    tok++; ctl.cancel?.(); tts?.stop();
    if (it.key === 'q9' && ans.q9 > 0 && !safetyOk) {
      $('#safety').innerHTML = `<div class="riskbox"><b>안전 확인이 먼저입니다.</b> 9번 문항에 응답했습니다. 참여자를 혼자 두지 말고 지도교수에게 바로 알리세요. 자살예방상담전화 <a href="tel:109">109</a>(24시간), 정신건강위기상담 <a href="tel:15770199">1577-0199</a>를 안내하고, 위급하면 <a href="tel:119">119</a>에 연락합니다.
        <label class="row" style="margin-top:10px"><input type="checkbox" id="sok"> <span>참여자 곁에서 안전 안내를 했습니다.</span></label><button class="btn primary block" id="sgo" style="margin-top:8px">확인하고 계속</button></div>`;
      $('#sgo').onclick = () => { if (!$('#sok').checked) return toast('안전 안내 확인에 체크해 주세요'); safetyOk = true; $('#safety').innerHTML = ''; confirm1(); };
      await say('솔직하게 말씀해 주셔서 고맙습니다. 이 부분은 옆에 계신 선생님과 꼭 함께 이야기 나누셨으면 좋겠어요.', null, 'safety');
      chip('평가자 확인', 'warn');
      return;
    }
    i++;
    if (i >= ITEMS.length) {
      const my = ++tok; chip('마무리', ''); $('#qwrap').innerHTML = '';
      await say('답해 주셔서 감사합니다. 결과를 정리할게요.', null, 'outro'); if (my !== tok) return;
      return finish(ans);
    }
    render(); ask();
  }
  $('#start').onclick = async () => {
    $('#start').disabled = true;
    try { ear = await openEar(); } catch (e) { $('#start').disabled = false; return toast('마이크 권한이 필요합니다'); }
    $('#ctrl').innerHTML = '<button class="btn ghost" id="pause">일시 정지</button>';
    $('#pause').onclick = () => { tok++; ctl.cancel?.(); tts?.stop(); av.setState('idle'); chip('일시 정지', ''); cap('다시 묻기를 누르면 이어서 진행합니다.'); };
    const my = ++tok;
    // 인사 영상은 발음이 어색해 쓰지 않는다. 미소·끄덕임 영상과 자막으로 인사하고 바로 1번 문항을 읽는다.
    chip('인사', 'speak'); av.nod?.();
    cap('안녕하세요. 지난 2주 동안 어떻게 지내셨는지 몇 가지 여쭤볼게요. 전혀 없음, 며칠, 일주일 이상, 거의 매일 중에서 말씀하시거나, 숫자 0, 1, 2, 3으로 답하셔도 됩니다.');
    await new Promise(r => setTimeout(r, 6000));
    if (my !== tok) return;
    render(); ask();
  };
  $('#manual').onclick = () => { cleanup?.(); cleanup = null; S.manual = true; phqView(); };
  const key = e => {
    if (!$('#qwrap .opt') || /input|select|textarea/i.test(e.target.tagName)) return;
    if (/^[0-3]$/.test(e.key)) { pick(+e.key); confirm1(); }
    else if (e.key === 'Enter' && ans[ITEMS[i]?.key] != null) { e.preventDefault(); confirm1(); }
    else if (e.key === 'Backspace') { e.preventDefault(); back(); }
  };
  addEventListener('keydown', key);
  cleanup = () => { tok++; ctl.cancel?.(); tts?.stop(); ear?.close(); av?.dispose(); offStt?.(); removeEventListener('keydown', key); };
}

function finish(ans) {
  if (settings.get().research && !S.gdsDone) { S.phqAns = ans; location.hash = '#/gds'; return; }
  const total = PHQ.reduce((s, _, k) => s + ans['q' + (k + 1)], 0);
  const sev = total >= 20 ? '심한 우울' : total >= 15 ? '중등도-심한 우울' : total >= 10 ? '중등도 우울' : total >= 5 ? '가벼운 우울' : '우울 아님';
  const spont = TASKS.filter(t => t.spont).map(t => S.tasks[t.k]).filter(f => f && !f.skipped);
  const voice = combine(spont) || combine(Object.values(S.tasks).filter(f => f && !f.skipped));
  const h = S.tasks.happy, d = S.tasks.hard;
  const contrast = h?.valid && d?.valid ? { f0SdSt: round(h.f0SdSt - d.f0SdSt, 2), intSd: round(h.intSd - d.intSd, 2), articRate: round(h.articRate - d.articRate, 2) } : null;
  const model = predict(voice);
  const flags = [];
  let level = total >= 10 ? 'risk' : total >= 5 ? 'warn' : 'ok';
  flags.push({ domain: 'mood', level, text: `PHQ-9 ${total}점, ${sev}` });
  if (ans.q9 > 0) { level = 'risk'; flags.push({ domain: 'mood', level: 'risk', text: '9번 문항 양성: 즉시 안전 확인, 자살예방상담전화 109 안내, 지도교수 보고' }); }
  if (S.gds) flags.push({ domain: 'mood', level: S.gds.total >= 8 ? 'warn' : 'ok', text: `GDS-15 ${S.gds.total}점` });
  if (model) flags.push({ domain: 'mood', level: model.positive ? 'warn' : 'ok', text: `음성 모델(${model.name} ${model.version}) 위험 확률 ${Math.round(model.p * 100)}%` });
  const prev = sessions.byCode(S.subject.code).filter(x => x.voice).pop();
  const s = {
    ...S, phq: { answers: ans, total, sev, item9: ans.q9, how: S.mode === 'field' && !S.manual ? 'interview' : 'form' }, voice: voice && Object.fromEntries(Object.entries(voice).map(([k, v]) => [k, round(v, 3)])), contrast, model,
    prevId: prev?.id || null, level, flags,
    summary: `PHQ-9 ${total}점(${sev})${S.gds ? `, GDS-15 ${S.gds.total}점` : ''}${voice ? `, 말 속도 ${round(voice.speechRate, 1)}음절/초, 평균 쉼 ${round(voice.pauseMean, 2)}초` : ''}`
  };
  s.scores = scoresOf(s); const sv = s.scores.filter(x => x != null); s.profile = sv.length ? Math.round(sv.reduce((a, b) => a + b, 0) / sv.length) : null;
  sessions.save(s); enqueue(s); S = null;
  flush().catch(() => {});
  location.hash = '#/result/' + s.id;
}


/* ---------- 연구 모드: 노인우울척도 단축형(GDS-15) ---------- */
function gdsView() {
  if (!S || !S.phqAns) { location.hash = '#/'; return; }
  const ans = S.gds?.answers ? { ...S.gds.answers } : {};
  const before = sessions.byCode(S.subject.code).length;
  let i = 0;
  const done = () => { S.gds = { answers: ans, total: gdsScore(ans), version: 'GDS-15 임시 문구' }; S.gdsDone = true; finish(S.phqAns); };
  const draw = () => {
    if (i < 0) i = 0;
    if (i >= GDS.length) return done();
    const [q] = GDS[i], k = 'g' + (i + 1);
    view.innerHTML = `<div class="wrap"><div class="eyebrow">연구 모드 · 노인우울척도(GDS-15)</div>${steps(TASKS.length + 1)}
      ${i === 0 ? `<div class="infobox" style="font-size:19px;color:var(--label);line-height:1.6">지난 1주일 동안 어떻게 느끼셨는지 "예" 또는 "아니오"로 답해 주세요.${before ? ` 이 참여자는 이전 측정 기록이 ${before}건 있습니다. 2차 측정이면 건너뛰어도 됩니다.` : ''}</div>` : ''}
      <div class="card qcard"><div class="qno">${i + 1} / ${GDS.length}</div><div class="ql">${esc(q)}</div>
        <div class="yn"><button class="opt ${ans[k] === 1 ? 'on' : ''}" data-v="1">예</button><button class="opt ${ans[k] === 0 ? 'on' : ''}" data-v="0">아니오</button></div>
        <div class="row" style="margin-top:14px"><button class="btn ghost" id="gprev" ${i === 0 ? 'disabled' : ''}>◀ 이전 문항</button></div>
        <div class="muted" style="font-size:12px;margin-top:6px">답을 누르면 바로 다음 문항으로 넘어갑니다. 키보드: Y 예, N 아니오</div></div>
      <button class="btn ghost block" id="gskip">이번 회차는 GDS 건너뛰기</button></div>`;
    $$('.yn .opt').forEach(b => b.onclick = () => { ans[k] = +b.dataset.v; i++; draw(); });
    $('#gprev').onclick = () => { i--; draw(); };
    $('#gskip').onclick = () => { S.gds = null; S.gdsDone = true; finish(S.phqAns); };
  };
  const key = e => {
    if (/input|select|textarea/i.test(e.target.tagName) || i >= GDS.length) return;
    const k = 'g' + (i + 1);
    if (/^[yY1]$/.test(e.key)) { ans[k] = 1; i++; draw(); }
    else if (/^[nN0]$/.test(e.key)) { ans[k] = 0; i++; draw(); }
    else if (e.key === 'Backspace') { e.preventDefault(); i--; draw(); }
  };
  addEventListener('keydown', key);
  cleanup = () => removeEventListener('keydown', key);
  draw();
}

/* ---------- 레이더 차트 ---------- */
// 임시 기준(검증 전): 바깥쪽일수록 건강한 방향. 문헌의 변화 방향과 지역사회 성인·노인 대략 범위로 0~100 환산
const clamp = v => Math.max(0, Math.min(100, v));
const lin = (v, lo, hi) => v == null ? null : clamp((v - lo) / (hi - lo) * 100);
const AXES = [
  { k: 'speed', ic: '<path d="M5 17a8 8 0 1 1 14 0" /><path d="M12 13l4-4"/>', c: '#ff6b3d,#ff9f0a', label: '말 속도', icon: '⏱', f: (v) => lin(v.articRate, 2.5, 5.5), val: v => v.articRate != null ? `${round(v.articRate, 1)} 음절/초` : '-', tip: '말을 또박또박 이어 가는 빠르기' },
  { k: 'flow', ic: '<path d="M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0"/>', c: '#ffb020,#ffd60a', label: '말 흐름', icon: '〰', f: (v) => { const a = lin(v.pauseMean, 1.8, 0.5), b = lin(v.pauseRatio, 0.6, 0.2); return a == null || b == null ? (a ?? b) : (a + b) / 2; }, val: v => v.pauseMean != null ? `쉼 평균 ${round(v.pauseMean, 2)}초` : '-', tip: '머뭇거림 없이 이어지는 정도' },
  { k: 'melody', ic: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', c: '#34c759,#7ee08a', label: '억양', icon: '♪', f: (v) => lin(v.f0SdSt, 0.8, 3.5), val: v => v.f0SdSt != null ? `${round(v.f0SdSt, 1)} 반음` : '-', tip: '목소리 높낮이의 생동감' },
  { k: 'energy', ic: '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>', c: '#0a84ff,#64d2ff', label: '목소리 힘', icon: '◉', f: (v) => lin(v.intSd, 3, 10), val: v => v.intSd != null ? `${round(v.intSd, 1)} dB` : '-', tip: '크고 작게 강약을 주는 정도' },
  { k: 'clarity', ic: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>', c: '#7d5cff,#b8a9ff', label: '음색', icon: '✦', f: (v) => lin(v.hnr, 6, 18), val: v => v.hnr != null ? `${round(v.hnr, 1)} dB` : '-', tip: '맑고 안정된 목소리' },
  { k: 'mood', ic: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>', c: '#ff375f,#ff8fab', label: '마음 설문', icon: '♥', f: (v, s) => s.phq ? clamp(100 - s.phq.total * 5) : null, val: (v, s) => s.phq ? `PHQ-9 ${s.phq.total}점` : '-', tip: '지난 2주 마음 상태(PHQ-9)' }
];
const scoresOf = s => AXES.map(a => { const v = a.f(s.voice || {}, s); return v == null ? null : Math.round(v); });
const band = v => v == null ? ['-', 'lv-none'] : v >= 65 ? ['좋음', 'lv-ok'] : v >= 40 ? ['보통', 'lv-note'] : ['살펴보기', 'lv-warn'];

const LAYER = ['#3478f6', '#34c759', '#ff9f0a'];   // 지난 회차(최근→과거) 색
function radarSvg(cur, layers) {
  const N = AXES.length, cx = 180, cy = 176, R = 118;
  const pt = (i, r) => { const a = -Math.PI / 2 + i * 2 * Math.PI / N; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
  const poly = vals => vals.map((v, i) => pt(i, R * (v ?? 0) / 100).map(n => n.toFixed(1)).join(',')).join(' ');
  const ring = r => AXES.map((_, i) => pt(i, R * r / 100).join(',')).join(' ');
  const grid = [20, 40, 60, 80, 100].map(r => `<polygon points="${ring(r)}" fill="none" stroke="rgba(255,255,255,${r === 100 ? .55 : .14})" stroke-width="${r === 100 ? 1.4 : 1}"/>`).join('')
    + AXES.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(255,255,255,.18)"/>`; }).join('');
  const past = layers.map((L, j) => `<polygon points="${poly(L)}" fill="${LAYER[j]}" fill-opacity=".22" stroke="${LAYER[j]}" stroke-width="2" stroke-opacity="1"/>` + L.map((v, i) => { const [x, y] = pt(i, R * (v ?? 0) / 100); return `<circle cx="${x}" cy="${y}" r="2.6" fill="${LAYER[j]}"/>`; }).join('')).reverse().join('');
  const nodes = AXES.map((a, i) => { const [x, y] = pt(i, R + 22); const [g1] = a.c.split(','); return `<circle cx="${x}" cy="${y}" r="13" fill="#0b1430" stroke="#fff" stroke-width="1.6"/><text x="${x}" y="${y + 4}" text-anchor="middle" class="rn">${String(i + 1).padStart(2, '0')}</text>`; }).join('');
  const names = AXES.map((a, i) => { const [x, y] = pt(i, R + 22); const right = x > cx + 5, left = x < cx - 5; const dx = right ? 17 : left ? -17 : 0, dy = (!right && !left) ? (y < cy ? -19 : 27) : 4; return `<text x="${x + dx}" y="${y + dy}" text-anchor="${right ? 'start' : left ? 'end' : 'middle'}" class="rlab">${a.label}</text>`; }).join('');
  const dots = cur.map((v, i) => { const [x, y] = pt(i, R * (v ?? 0) / 100); return `<circle cx="${x}" cy="${y}" r="5" fill="#fff" stroke="#c4b5ff" stroke-width="2.5" filter="url(#glow)"/>`; }).join('');
  return `<svg viewBox="-28 0 416 352" class="radar" role="img" aria-label="음성·마음 레이더 차트">
    <defs><linearGradient id="curg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5ea8" stop-opacity=".8"/><stop offset=".5" stop-color="#9b7bff" stop-opacity=".75"/><stop offset="1" stop-color="#5856d6" stop-opacity=".8"/></linearGradient>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    ${grid}
    <polygon class="rpoly" points="${poly(cur)}" fill="url(#curg)" fill-opacity=".55"/>
    ${past}
    <polygon class="rpoly" points="${poly(cur)}" fill="none" stroke="#e5ddff" stroke-width="2.4" stroke-linejoin="round" filter="url(#glow)"/>
    ${dots}${nodes}${names}</svg>`;
}

function resultView(id) {
  const s = sessions.get(id);
  if (!s) { location.hash = '#/'; return; }
  const prev = s.prevId && sessions.get(s.prevId);
  const v = s.voice || {};
  const fmt = (val, d, mul) => val == null ? '-' : round(val * (mul || 1), d);
  const delta = (k, d, mul) => { if (!prev?.voice || v[k] == null || prev.voice[k] == null) return ''; const x = round((v[k] - prev.voice[k]) * (mul || 1), d); return `<span class="muted" style="font-size:12px"> (${x > 0 ? '+' : ''}${x})</span>`; };
  const series = sessions.byCode(s.subject.code);
  const cur = scoresOf(s), prevScores = prev ? scoresOf(prev) : null;
  const layers = series.filter(x => x.id !== s.id && x.time < s.time).slice(-3).reverse().map(scoresOf);
  const valid = cur.filter(x => x != null), avg = valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : '-';
  const low = AXES.filter((a, k) => k < 5 && cur[k] != null && cur[k] < 40).map(a => a.label);
  view.innerHTML = `<div class="wrap"><div class="eyebrow">${esc(s.subject.code)} · ${fmtDate(s.time, true)}</div><h1>측정 결과</h1>
    ${s.phq?.item9 > 0 ? `<div class="riskbox"><b>안전 확인이 먼저입니다.</b> 자해나 죽음에 대한 생각에 응답했습니다. 참여자를 혼자 두지 말고 지도교수에게 바로 알리세요. 자살예방상담전화 <a href="tel:109">109</a>(24시간), 정신건강위기상담 <a href="tel:15770199">1577-0199</a>를 안내하고, 위급하면 <a href="tel:119">119</a>에 연락합니다.</div>` : ''}
    <div class="info">
      <div class="info-h"><span>— 음성·마음 프로필</span><span class="info-tag">ONVOICE . ${String(series.length).padStart(2, '0')}</span></div>
      <div class="info-score"><div><div class="info-big">${avg}<small>/100</small></div><div class="info-sub">${esc(s.subject.code)} · ${fmtDate(s.time)} · 임시 기준(검증 전)</div></div><span class="badge ${lvCls(s.level)}">${lvLabel(s.level)}</span></div>
      ${radarSvg(cur, layers)}
      <div class="info-legend"><span><i style="background:linear-gradient(90deg,#ff5ea8,#5856d6)"></i>이번 측정</span>${layers.map((_, j) => `<span><i style="background:${LAYER[j]}"></i>${j + 1}회 전</span>`).join('')}</div>
      <div class="info-list">${AXES.map((ax, k) => { const v = cur[k], [bl, bc] = band(v), d = prevScores && v != null && prevScores[k] != null ? v - prevScores[k] : null; const [c1, c2] = ax.c.split(','); return `<div class="irow"><div class="iic" style="background:linear-gradient(135deg,${c1},${c2})"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ax.ic}</svg></div><div class="itx"><div class="ihd"><b>${String(k + 1).padStart(2, '0')}</b> ${ax.label}<span class="iv">${v ?? '-'}${d ? `<small class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</small>` : ''}</span></div><div class="ibar"><i style="width:${v ?? 0}%;background:linear-gradient(90deg,${c1},${c2})"></i></div><div class="ids"><span class="badge ${bc}">${bl}</span> ${esc(ax.val(s.voice || {}, s))} · ${ax.tip}</div></div></div>`; }).join('')}</div>
      <div class="info-foot">바깥쪽일수록 건강한 방향 · 문헌의 변화 방향과 대략 범위로 환산한 점수이며 진단이 아닙니다</div>
    </div>
    <div class="card"><h3>해석</h3><p style="line-height:1.7">${esc(s.phq?.sev || '')} 범위입니다. ${s.phq?.total >= 10 ? '정신건강복지센터나 의료기관 상담을 권합니다.' : s.phq?.total >= 5 ? '2~4주 뒤 다시 측정해 변화를 확인하고, 수면·활동·사회적 교류를 함께 살핍니다.' : '현재 마음 설문은 양호합니다. 정기적으로 측정해 변화를 봅니다.'}${low.length ? ` 음성에서는 <b>${low.join(', ')}</b> 영역이 상대적으로 낮게 나왔습니다. 목소리는 컨디션·녹음 환경의 영향을 받으므로 다음 측정과 비교해 보세요.` : ' 음성 지표는 전반적으로 고르게 나왔습니다.'}</p>
      ${s.model ? `<div class="infobox">음성 모델 위험 확률 ${Math.round(s.model.p * 100)}% (${esc(s.model.name)})</div>` : '<p class="muted" style="font-size:13px">점수는 문헌의 변화 방향과 대략 범위로 환산한 임시 기준(검증 전)이며, 판정 모델은 아직 탑재되지 않았습니다.</p>'}
    </div>
    ${s.gds ? `<div class="card"><h3>노인우울척도(GDS-15)</h3><p style="font-size:20px;font-weight:600;margin:4px 0">${s.gds.total}점 <span class="muted" style="font-size:14px;font-weight:400">/ 15</span></p><p class="muted" style="font-size:13px">연구 모드에서 측정. 한국판(SGDS-K) 선행연구의 주요우울증 선별 절단점은 8점입니다. 현재 문항 문구는 임시본입니다.</p></div>` : ''}
    <details class="card"><summary><b>세부 음성 지표</b> <span class="muted" style="font-size:13px">${prev ? '(괄호: 지난 측정 대비)' : ''}</span></summary>
      ${s.voice ? `<table class="ft">${FEATURES.map(([k, label, unit, dir, d, mul]) => `<tr><td>${label}<div class="muted" style="font-size:12px">${dir}</div></td><td>${fmt(v[k], d, mul)} ${unit}${delta(k, d, mul)}</td></tr>`).join('')}</table>` : '<p class="muted">유효한 음성이 부족해 지표를 계산하지 못했습니다.</p>'}
      ${s.contrast ? `<p class="muted" style="font-size:13px;margin-top:8px">즐거운 기억과 힘든 기억의 차이: 음높이 변화 ${s.contrast.f0SdSt > 0 ? '+' : ''}${s.contrast.f0SdSt}반음, 조음 속도 ${s.contrast.articRate > 0 ? '+' : ''}${s.contrast.articRate}음절/초</p>` : ''}
    </details>
    ${series.length > 1 ? `<div class="card"><h3>변화 추이</h3><canvas id="tr" style="width:100%;height:120px"></canvas><p class="muted" style="font-size:13px">보라: 음성·마음 프로필 점수, 회색 점선: 마음 설문 점수 (0~100, 높을수록 건강한 방향)</p></div>` : ''}
    <div class="card"><h3>과제별 품질</h3><table class="ft">${TASKS.map(t => { const f = s.tasks[t.k]; return `<tr><td>${t.title}</td><td>${!f ? '-' : f.skipped ? '건너뜀' : `${f.valid ? '' : '⚠ '}말한 시간 ${round(f.speechSec, 0)}초 · 잡음 대비 ${round(f.snrDb, 0)}dB`}</td></tr>`; }).join('')}</table></div>
    <div class="row"><a class="btn ghost" href="#/">처음으로</a><a class="btn primary" href="#/new">새 측정</a></div>
    <p class="muted" style="font-size:13px;margin-top:14px">선별·건강관리 참고용이며 진단이 아닙니다. 음성 지표는 성별, 나이, 사투리, 녹음 환경, 치아·발성 상태의 영향을 받으므로 같은 사람의 변화 위주로 해석합니다.</p></div>`;
  if (series.length > 1) drawTrend($('#tr'), series);
}

function drawTrend(c, series) {
  const dpr = devicePixelRatio, W = c.clientWidth * dpr, H = c.clientHeight * dpr; c.width = W; c.height = H;
  const g = c.getContext('2d'), pad = 18 * dpr;
  const prof = series.map(x => { const v = scoresOf(x).filter(y => y != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
  const mood = series.map(x => x.phq ? Math.max(0, 100 - x.phq.total * 5) : null);
  const X = i => pad + i * (W - 2 * pad) / Math.max(1, series.length - 1), Y = v => H - pad - v / 100 * (H - 2 * pad);
  g.strokeStyle = 'rgba(127,127,160,.2)'; g.lineWidth = dpr; [0, 50, 100].forEach(v => { g.beginPath(); g.moveTo(pad, Y(v)); g.lineTo(W - pad, Y(v)); g.stroke(); });
  const line = (vals, color, dash) => { g.setLineDash(dash ? [6 * dpr, 5 * dpr] : []); g.strokeStyle = color; g.lineWidth = 2.5 * dpr; g.beginPath(); vals.forEach((v, i) => { if (v == null) return; i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)); }); g.stroke(); g.setLineDash([]); vals.forEach((v, i) => { if (v == null) return; g.fillStyle = '#fff'; g.beginPath(); g.arc(X(i), Y(v), 4 * dpr, 0, 7); g.fill(); g.strokeStyle = color; g.stroke(); }); };
  line(mood, '#8e8e93', true); line(prof, '#5856d6');
  g.fillStyle = '#5856d6'; g.font = `700 ${12 * dpr}px system-ui`; g.textAlign = 'center';
  prof.forEach((v, i) => v != null && g.fillText(Math.round(v), X(i), Y(v) - 10 * dpr));
}

function settingsView() {
  const st = settings.get();
  view.innerHTML = `<div class="wrap"><div class="eyebrow">설정</div><h1>설정</h1>
    <div class="card" style="margin-top:14px">
      <label class="field"><span>평가자</span><input class="input" id="as" value="${esc(st.assessor)}"></label>
      <label class="field"><span>측정 장소·거점</span><input class="input" id="si" value="${esc(st.site)}" placeholder="예: 스마트케어빌리지"></label>
      <label class="row" style="margin:8px 0"><input type="checkbox" id="sy" ${st.sync ? 'checked' : ''}> <span>학교 구글 시트로 자동 전송</span></label>
      <div class="muted" style="font-size:13px">전송 대기 ${pending()}건 · 마지막 전송 ${lastSync() ? fmtDate(lastSync(), true) : '-'}</div>
      <div class="row" style="margin-top:10px"><button class="btn ghost" id="save">저장</button><button class="btn line" id="send">지금 보내기</button></div><button class="btn ghost block" id="resend" style="margin-top:8px">이 기기 기록 전체 다시 보내기</button></div>
    <div class="card"><h3>연구 모드</h3><p class="muted" style="font-size:13px">켜면 PHQ-9 다음에 노인우울척도 단축형(GDS-15, 예/아니오 15문항)을 이어서 합니다. 2차 측정처럼 필요 없는 회차에는 화면에서 건너뛸 수 있습니다.</p>
      <label class="row" style="margin:8px 0"><input type="checkbox" id="rs" ${st.research ? 'checked' : ''}> <span>연구 모드 켜기(GDS-15 포함)</span></label>
      <button class="btn ghost" id="rsave">저장</button></div>
    <div class="card"><h3>AI 안내자 미리 보기</h3><p class="muted" style="font-size:13px">대화형 문진에서 안내자가 말하는 영상입니다. 눌러서 바로 들어 보실 수 있습니다.</p>
      <div class="stage" style="height:340px"><div class="av" id="pv"></div><div class="cap" id="pvcap">아래에서 대사를 고르세요.</div></div>
      <div class="opts" id="pvlist"></div></div>
    <div class="card"><h3>노트북 현장 모드</h3>
      <p class="muted" style="font-size:13px">안내 캐릭터가 과제와 PHQ-9 문항을 읽어 주고, 대답을 이 기기 안의 음성 인식(Whisper)으로 듣고 응답을 제안합니다. 이 기기: ${fieldCapable() ? '<b>사용 가능</b>(GPU 지원 노트북·PC)' : '자동으로는 꺼짐(휴대폰·태블릿 또는 GPU 미지원)'}</p>
      <label class="field"><span>사용</span><select class="input" id="fm"><option value="auto">자동(노트북·PC에서만 켜짐)</option><option value="on">항상 켜기</option><option value="off">끄기</option></select></label>
      <label class="field"><span>음성 인식 모델</span><select class="input" id="sm"><option value="base">기본(base · GPU 사용, 빠름)</option><option value="small">정확(small · CPU 사용, 조금 느림)</option></select></label>
      <label class="field"><span>말끝 판정(무음이 이만큼 이어지면 대답이 끝난 것으로 봄)</span><select class="input" id="es"><option value="0.8">0.8초</option><option value="1">1.0초</option><option value="1.3">1.3초</option><option value="1.6">1.6초(천천히 말하는 분)</option></select></label>
      <label class="row" style="margin:6px 0"><input type="checkbox" id="bg" ${st.barge !== false ? 'checked' : ''}> <span>끼어들기: 질문 도중 대답하면 읽기를 멈추고 듣기</span></label>
      <label class="row" style="margin:6px 0"><input type="checkbox" id="an" ${st.autoNext ? 'checked' : ''}> <span>제안 응답 자동 확정(9번 문항은 항상 평가자 확인)</span></label>
      <div class="row" style="margin-top:8px"><button class="btn ghost" id="fsave">저장</button><button class="btn line" id="ftts">음성 안내 들어 보기</button><button class="btn line" id="fdl">음성 인식 미리 받기</button></div>
      <div class="muted" id="fst" style="font-size:13px;margin-top:6px"></div></div>
    <div class="card"><h3>데이터</h3><p class="muted">측정별 음성 지표와 PHQ-9를 CSV로 내려받습니다(원음 없음).</p><button class="btn line block" id="csv" style="margin-top:8px">CSV 내려받기</button>
      <button class="btn danger block" id="wipe" style="margin-top:8px">이 기기 기록 모두 삭제</button></div>
    <p class="muted" style="font-size:13px">온보이스 시제품 v0.1 · 광주보건대학교${MODEL ? ` · 모델 ${esc(MODEL.name)} ${esc(MODEL.version)}` : ' · 판정 모델 미탑재'}</p></div>`;
  $('#fm').value = st.fieldMode || 'auto'; $('#sm').value = st.sttModel || 'base'; $('#es').value = String(st.endSil || 1);
  { const PV = [['q1','1번'],['q2','2번'],['q3','3번'],['q4','4번'],['q5','5번'],['q6','6번'],['q7','7번'],['q8','8번'],['q9','9번'],['func','생활 영향'],['ack1','맞장구'],['ack0','맞장구(짧게)'],['wait','기다림'],['re_phq','다시 묻기'],['safety','안전 안내'],['outro','마무리']];
    const g = createGuide($('#pv'));
    if (!g) $('#pvlist').innerHTML = '<span class="muted">안내자 영상이 없습니다.</span>';
    else { $('#pvlist').innerHTML = PV.map(([k, l]) => `<button class="opt" data-k="${k}">${l}</button>`).join('');
      let h = null;
      $$('#pvlist .opt').forEach(b => b.onclick = () => { h?.stop(); $('#pvcap').textContent = g.text(b.dataset.k); h = g.say(b.dataset.k, why => { if (why === 'error') $('#pvcap').textContent = '재생하지 못했습니다. 인터넷 연결을 확인해 주세요.'; }); });
      const prev = cleanup; cleanup = () => { h?.stop(); g.dispose(); prev?.(); }; } }
  $('#rsave').onclick = () => { settings.set({ research: $('#rs').checked }); toast($('#rs').checked ? '연구 모드를 켰습니다' : '연구 모드를 껐습니다'); };
  $('#fsave').onclick = () => { settings.set({ fieldMode: $('#fm').value, sttModel: $('#sm').value, endSil: +$('#es').value, barge: $('#bg').checked, autoNext: $('#an').checked }); toast('저장했습니다'); };
  $('#ftts').onclick = async () => { speak('안녕하세요. 온보이스 안내 음성입니다. 지난 2주 동안 어떻게 지내셨는지 몇 가지 여쭤볼게요.'); const n = await ttsName(); $('#fst').textContent = n ? `안내 음성: ${n}` : '이 브라우저에 한국어 음성이 없습니다. 자막으로만 안내합니다.'; };
  $('#fdl').onclick = () => { settings.set({ sttModel: $('#sm').value }); const off = onStt(x => { $('#fst').textContent = x.ready ? `음성 인식 준비됨 · ${x.label}` : x.err ? '음성 인식을 불러오지 못했습니다: ' + x.err : `받는 중 ${x.pct || 0}% · ${x.label || ''}`; if (x.ready || x.err) off(); }); loadSTT($('#sm').value).catch(() => {}); };
  $('#save').onclick = () => { settings.set({ assessor: $('#as').value.trim(), site: $('#si').value.trim(), sync: $('#sy').checked }); toast('저장했습니다'); };
  $('#send').onclick = async () => { try { const r = await flush(); toast(`${r.sent}건 전송했습니다`); } catch (e) { toast('전송 실패: ' + e.message); } settingsView(); };
  $('#resend').onclick = async () => { sessions.all().forEach(x => { if (!x.scores) { x.scores = scoresOf(x); const v = x.scores.filter(y => y != null); x.profile = v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; sessions.save(x); } enqueue(x); }); try { const r = await flush(); toast(`${r.sent}건 전송했습니다`); } catch (e) { toast('전송 실패: ' + e.message); } settingsView(); };
  $('#csv').onclick = () => {
    const keys = FEATURES.map(f => f[0]);
    const head = ['id', 'time', 'code', 'birthYear', 'sex', 'researchConsent', 'phq9', 'item9', 'level', ...keys, 'contrast_f0SdSt', 'contrast_articRate', 'gds15', ...GDS.map((_, k) => 'gds_q' + (k + 1))];
    const rows = sessions.all().map(s => [s.id, new Date(s.time).toISOString(), s.subject.code, s.subject.birthYear || '', s.subject.sex || '', s.subject.research ? 1 : 0, s.phq?.total ?? '', s.phq?.item9 ?? '', s.level, ...keys.map(k => s.voice?.[k] ?? ''), s.contrast?.f0SdSt ?? '', s.contrast?.articRate ?? '', s.gds?.total ?? '', ...GDS.map((_, k) => s.gds?.answers?.['g' + (k + 1)] ?? '')]);
    const csv = '﻿' + [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `onvoice-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
  $('#wipe').onclick = () => { if (confirm('이 기기의 측정 기록을 모두 지울까요? 되돌릴 수 없습니다.')) { localStorage.removeItem('vm.sessions'); localStorage.removeItem('vm.outbox'); toast('삭제했습니다'); home(); } };
}

/* ---------- 라우터 ---------- */
function route() {
  if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
  window.scrollTo(0, 0);
  if (a === 'new') return newSession();
  if (a === 'task') return taskView(+b || 0);
  if (a === 'phq') return phqView();
  if (a === 'gds') return gdsView();
  if (a === 'result') return resultView(b);
  if (a === 'settings') return settingsView();
  if (a !== 'task') closeMic();
  home();
}
window.addEventListener('hashchange', route);
window.addEventListener('scroll', () => document.querySelector('.top').classList.toggle('scrolled', scrollY > 4), { passive: true });
route();
setTimeout(() => {
  if (!localStorage.getItem('vm.voiceTab')) { localStorage.setItem('vm.voiceTab', '1'); sessions.all().forEach(x => { if (!x.scores) { x.scores = scoresOf(x); const v = x.scores.filter(y => y != null); x.profile = v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; sessions.save(x); } enqueue(x); }); }
  if (pending()) flush().catch(() => {});
}, 1500);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
