// 현장 모드 안내 캐릭터: 평면 일러스트 상담자(SVG). 독자 디자인이라 외부 모델·저작권 문제가 없다.
const NS = 'http://www.w3.org/2000/svg';
const C = { hair: '#2b2840', hairHi: '#433e63', skin: '#f6cdb0', skinSh: '#e8b28f', blush: '#ff8f8f', cardi: '#5856d6', cardiSh: '#4341b4', shirt: '#ffffff', mouth: '#7d2c43', tongue: '#e36d82', line: '#b95a68', eye: '#2a2340', bg1: '#ffffff', bg2: '#e6e2ff' };

const SVG = `
<svg viewBox="0 0 400 360" preserveAspectRatio="xMidYMax meet" xmlns="${NS}" style="width:100%;height:100%;display:block">
  <defs>
    <radialGradient id="avbg" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="${C.bg1}" stop-opacity=".95"/><stop offset="1" stop-color="${C.bg2}" stop-opacity="0"/></radialGradient>
    <linearGradient id="avcardi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a67e6"/><stop offset="1" stop-color="${C.cardi}"/></linearGradient>
    <clipPath id="avmouthclip"><path id="avmclip" d=""/></clipPath>
  </defs>
  <circle cx="200" cy="200" r="168" fill="url(#avbg)"/>
  <g id="avripple" opacity="0" fill="none" stroke="#7c74ff">
    <circle cx="200" cy="205" r="150" stroke-width="3"/><circle cx="200" cy="205" r="172" stroke-width="2" opacity=".6"/>
  </g>
  <g id="avbody">
    <path d="M46 360 C50 298 104 272 200 270 C296 272 350 298 354 360 Z" fill="url(#avcardi)"/>
    <path d="M160 272 L200 334 L240 272 Z" fill="${C.shirt}"/>
    <path d="M160 272 L200 334 L188 360 L150 360 L140 290 Z" fill="${C.cardiSh}" opacity=".55"/>
    <path d="M240 272 L200 334 L212 360 L250 360 L260 290 Z" fill="${C.cardiSh}" opacity=".55"/>
    <path d="M160 272 L200 334 L240 272" stroke="#8c89ff" stroke-width="2.5" fill="none" stroke-linejoin="round" opacity=".7"/>
    <circle cx="200" cy="346" r="3.5" fill="#d9d6ff"/>
    <path d="M178 236 L222 236 L224 282 Q200 298 176 282 Z" fill="${C.skinSh}"/>
  </g>
  <g id="avhead">
    <path d="M114 190 C104 112 152 66 204 66 C258 66 302 110 290 192 C288 230 300 262 292 286 C278 300 256 296 250 280 L246 226 L156 226 L150 280 C144 296 122 300 108 286 C100 262 112 230 114 190 Z" fill="${C.hair}"/>
    <ellipse cx="132" cy="186" rx="11" ry="16" fill="${C.skinSh}"/><ellipse cx="268" cy="186" rx="11" ry="16" fill="${C.skinSh}"/><circle cx="268" cy="204" r="3.2" fill="#ffd36e"/><circle cx="132" cy="204" r="3.2" fill="#ffd36e"/>
    <path d="M134 176 C134 120 164 96 200 96 C236 96 266 120 266 176 C266 230 238 262 200 262 C162 262 134 230 134 176 Z" fill="${C.skin}"/>
    <path d="M236 84 C176 76 122 110 128 182 C146 152 174 136 212 130 C236 126 252 112 258 100 C252 92 246 87 236 84 Z" fill="${C.hair}"/>
    <path d="M232 88 C256 94 272 120 268 172 C262 146 252 126 238 114 C240 104 238 96 232 88 Z" fill="${C.hair}"/>
    <path d="M150 140 C170 118 196 106 222 102" stroke="${C.hairHi}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/>
    <path d="M118 214 C116 250 120 272 128 290" stroke="${C.hairHi}" stroke-width="4" fill="none" stroke-linecap="round" opacity=".7"/>
    <path id="avbrowL" d="M158 160 Q172 152 186 158" stroke="${C.hair}" stroke-width="5.5" fill="none" stroke-linecap="round"/>
    <path id="avbrowR" d="M214 158 Q228 152 242 160" stroke="${C.hair}" stroke-width="5.5" fill="none" stroke-linecap="round"/>
    <g id="aveyeL" transform="translate(172 184)"><ellipse rx="7.5" ry="9.5" fill="${C.eye}"/><circle cx="2.4" cy="-3" r="2.6" fill="#fff"/><path d="M-8 -5 L-12 -8" stroke="${C.eye}" stroke-width="2.4" stroke-linecap="round"/></g>
    <g id="aveyeR" transform="translate(228 184)"><ellipse rx="7.5" ry="9.5" fill="${C.eye}"/><circle cx="2.4" cy="-3" r="2.6" fill="#fff"/><path d="M8 -5 L12 -8" stroke="${C.eye}" stroke-width="2.4" stroke-linecap="round"/></g>
    <path d="M199 196 Q194 210 203 212" stroke="${C.skinSh}" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <ellipse cx="158" cy="214" rx="13" ry="7.5" fill="${C.blush}" opacity=".3"/>
    <ellipse cx="242" cy="214" rx="13" ry="7.5" fill="${C.blush}" opacity=".3"/>
    <g transform="translate(200 232)">
      <path id="avsmile" d="M-15 0 Q0 11 15 0" stroke="${C.line}" stroke-width="4" fill="none" stroke-linecap="round"/>
      <path id="avmouth" d="" fill="${C.mouth}"/>
      <ellipse id="avtongue" cx="0" cy="8" rx="8" ry="4" fill="${C.tongue}" clip-path="url(#avmouthclip)"/>
    </g>
  </g>
</svg>`;

export function createAvatar(host) {
  host.innerHTML = SVG;
  const $ = id => host.querySelector('#' + id);
  const head = $('avhead'), body = $('avbody'), eyes = [$('aveyeL'), $('aveyeR')], brows = [$('avbrowL'), $('avbrowR')];
  const smile = $('avsmile'), mouth = $('avmouth'), tongue = $('avtongue'), clip = $('avmclip'), ripple = $('avripple');
  const BROW = [[158, 160, 172, 152, 186, 158], [214, 158, 228, 152, 242, 160]];
  let state = 'idle', amp = 0, lvl = 0, open = 0, nodT = -1, blinkT = 2.5, lx = 0, ly = 0, tx = 0, ty = 0, tilt = 0, raf = 0, alive = true, last = performance.now(), t = 0, rip = 0;

  function mouthPath(o) {
    const w = 15 - o * 3, d = 4 + o * 18;
    return `M${-w} 0 Q0 -3 ${w} 0 Q${w * 0.8} ${d} 0 ${d} Q${-w * 0.8} ${d} ${-w} 0 Z`;
  }
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
    // 입
    let target = 0;
    if (state === 'speaking') target = 0.15 + 0.85 * Math.abs(Math.sin(t * 11) * 0.65 + Math.sin(t * 6.7) * 0.35) * (0.55 + amp * 0.45);
    open += (target - open) * Math.min(1, dt * 20); amp *= 0.92;
    const showOpen = open > 0.1;
    smile.style.display = showOpen ? 'none' : '';
    mouth.style.display = tongue.style.display = showOpen ? '' : 'none';
    if (showOpen) { const p = mouthPath(open); mouth.setAttribute('d', p); clip.setAttribute('d', p); tongue.setAttribute('cy', 6 + open * 14); }
    else smile.setAttribute('d', state === 'thinking' ? 'M-10 2 Q0 4 10 1' : state === 'listening' ? 'M-16 0 Q0 13 16 0' : 'M-15 0 Q0 11 15 0');
    // 고개: 숨쉬기, 듣기 기울임, 끄덕임
    let rot = Math.sin(t * 0.8) * 1.2, dy = Math.sin(t * 1.6) * 1.2;
    const wantTilt = state === 'listening' ? 5 : state === 'thinking' ? -4 : 0;
    tilt += (wantTilt - tilt) * Math.min(1, dt * 4);
    if (nodT >= 0) { nodT += dt; dy += Math.sin(Math.min(1, nodT / 0.65) * Math.PI * 2) * 7; if (nodT > 0.65) nodT = -1; }
    head.setAttribute('transform', `translate(0 ${dy.toFixed(2)}) rotate(${(rot + tilt).toFixed(2)} 200 270)`);
    body.setAttribute('transform', `translate(0 ${(Math.sin(t * 1.6) * 0.8).toFixed(2)})`);
    // 시선
    if (Math.random() < dt * 0.4) { tx = (Math.random() - 0.5) * 4; ty = (Math.random() - 0.5) * 2; }
    if (state === 'thinking') { tx = 4; ty = -3; } else if (state === 'listening') { tx *= 0.9; ty = 0; }
    lx += (tx - lx) * 0.12; ly += (ty - ly) * 0.12;
    // 깜빡임
    blinkT -= dt;
    let sy = 1; if (blinkT < 0) { sy = Math.max(0.1, Math.abs(blinkT + 0.07) / 0.07); if (blinkT < -0.14) blinkT = 2 + Math.random() * 3.5; }
    eyes.forEach((e, k) => e.setAttribute('transform', `translate(${(k ? 228 : 172) + lx} ${184 + ly}) scale(1 ${sy.toFixed(2)})`));
    // 눈썹: 듣기면 살짝 올리고, 생각 중이면 한쪽만 올림
    brows.forEach((b, k) => {
      const lift = state === 'listening' ? -3 : state === 'thinking' ? (k ? -5 : 1) : state === 'speaking' ? -amp * 2 : 0;
      const [a, b1, c, d, e, f] = BROW[k];
      b.setAttribute('d', `M${a} ${b1 + lift} Q${c} ${d + lift * 1.3} ${e} ${f + lift}`);
    });
    // 사용자 목소리 고리
    const rt = state === 'listening' ? 0.25 + Math.min(0.75, lvl * 14) : 0;
    rip += (rt - rip) * Math.min(1, dt * 8);
    ripple.setAttribute('opacity', rip.toFixed(2));
    ripple.setAttribute('transform', `translate(200 205) scale(${(1 + Math.min(0.08, lvl * 1.5)).toFixed(3)}) translate(-200 -205)`);
  }
  raf = requestAnimationFrame(frame);
  return {
    setState(s) { state = s; },
    pulse(a = 1) { amp = Math.max(amp, a); },
    level(v) { lvl = v; },
    nod() { nodT = 0; },
    dispose() { alive = false; cancelAnimationFrame(raf); host.innerHTML = ''; }
  };
}
