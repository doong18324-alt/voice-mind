// 현장 모드 AI 안내자: 미리 만든 립싱크 영상을 상황에 맞게 재생한다.
// 영상을 불러오지 못하면 null을 돌려주고, 화면은 일러스트 캐릭터와 브라우저 음성으로 대신한다.
import { CLIPS, IDLE, NOD } from './guide-clips.js';

export const LINES = Object.fromEntries(Object.entries(CLIPS).map(([k, c]) => [k, c.t]));

let warmed = false;
// 측정 시작 때 미리 받아 두면 문진 단계에서 끊김 없이 재생된다
export function warmGuide() {
  if (warmed || !IDLE) return; warmed = true;
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden';
  [IDLE, NOD, ...Object.values(CLIPS).map(c => c.v)].filter(Boolean).forEach(u => { const v = document.createElement('video'); v.preload = 'auto'; v.muted = true; v.src = u; box.appendChild(v); });
  document.body.appendChild(box);
}

export function createGuide(host) {
  if (!IDLE) return null;
  host.innerHTML = `<div class="gwrap"><video class="g gidle" src="${IDLE}" muted loop playsinline autoplay></video>
    <video class="g gtalk" playsinline preload="auto"></video><div class="gring"></div><div class="gbadge">AI 안내자</div></div>`;
  const idle = host.querySelector('.gidle'), talk = host.querySelector('.gtalk'), ring = host.querySelector('.gring');
  let cur = null, lvl = 0, state = 'idle', raf = 0, alive = true;
  idle.play().catch(() => {});
  const hideTalk = () => { talk.classList.remove('on'); };
  talk.onended = hideTalk;
  (function loop() { if (!alive) return; raf = requestAnimationFrame(loop); const o = state === 'listening' ? 0.35 + Math.min(0.65, lvl * 14) : 0; ring.style.opacity = o; ring.style.transform = `scale(${1 + Math.min(0.06, lvl)})`; })();
  return {
    has: k => !!CLIPS[k],
    text: k => CLIPS[k]?.t || '',
    // 대사 영상 재생. 말이 끝나는 시점(음성 길이)에 onDone, 영상 끝의 미소 장면은 이어서 재생된다.
    say(k, onDone) {
      const c = CLIPS[k];
      if (cur) cur.stop();
      let done = false, timer = 0;
      const fin = why => { if (done) return; done = true; clearTimeout(timer); state = 'idle'; onDone?.(why); };
      const h = { stop: () => { talk.pause(); hideTalk(); fin('stopped'); }, get ended() { return done; } };
      cur = h; state = 'speaking';
      if (!c.v) {
        // 아주 짧은 맞장구는 끄덕이는 영상 위에 음성만 재생
        const a = new Audio(c.a);
        h.stop = () => { a.pause(); talk.pause(); hideTalk(); fin('stopped'); };
        if (NOD) { talk.src = NOD; talk.muted = true; talk.currentTime = 0; talk.play().then(() => talk.classList.add('on')).catch(() => {}); }
        a.onended = () => fin('done');
        a.play().catch(() => fin('error'));
        timer = setTimeout(() => fin('done'), (c.d + 0.5) * 1000);
        return h;
      }
      talk.src = c.v; talk.muted = false; talk.currentTime = 0;
      talk.play().then(() => { talk.classList.add('on'); timer = setTimeout(() => fin('done'), (c.d + 0.25) * 1000); })
        .catch(() => { hideTalk(); fin('error'); });
      return h;
    },
    nod() {
      if (!NOD || (cur && !cur.ended)) return;
      talk.src = NOD; talk.muted = true; talk.currentTime = 0;
      talk.play().then(() => talk.classList.add('on')).catch(() => {});
    },
    setState(s) { state = s; },
    level(v) { lvl = v; },
    pulse() {},
    dispose() { alive = false; cancelAnimationFrame(raf); talk.pause(); idle.pause(); host.innerHTML = ''; }
  };
}
