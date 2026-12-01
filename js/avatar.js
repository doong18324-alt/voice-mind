// 현장 모드 3D 안내 캐릭터. 외부 모델 파일 없이 기본 도형으로 만든 독자 캐릭터라 저작권 문제가 없다.
import * as THREE from '../vendor/three.module.js';

const SKIN = 0xf3c9a6, HAIR = 0x2f2c3a, SUIT = 0x4b49c8, SHIRT = 0xf4f6ff;

export function createAvatar(host) {
  const W = () => host.clientWidth || 320, H = () => host.clientHeight || 280;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); }
  catch (e) { return null; }
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(W(), H());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, W() / H(), 0.1, 50);
  cam.position.set(0, 1.55, 4.1); cam.lookAt(0, 1.32, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6d6aa8, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(2, 3, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xb8a9ff, 0.9); rim.position.set(-3, 2, -2); scene.add(rim);

  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0, ...o });
  const mesh = (g, m, p = [0, 0, 0], s = [1, 1, 1]) => { const x = new THREE.Mesh(g, m); x.position.set(...p); x.scale.set(...s); return x; };
  const root = new THREE.Group(); scene.add(root);

  // 몸
  const body = new THREE.Group(); root.add(body);
  body.add(mesh(new THREE.CapsuleGeometry(0.62, 0.55, 8, 24), mat(SUIT), [0, 0.42, 0], [1, 1, 0.62]));
  body.add(mesh(new THREE.ConeGeometry(0.2, 0.34, 3), mat(SHIRT), [0, 0.98, 0.33], [1, 1, 0.3]));
  body.children[1].rotation.z = Math.PI;
  body.add(mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.22, 20), mat(SKIN), [0, 1.08, 0]));

  // 머리
  const head = new THREE.Group(); head.position.set(0, 1.5, 0); root.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.42, 40, 32), mat(SKIN), [0, 0, 0], [1, 1.1, 0.98]));
  const hair = mesh(new THREE.SphereGeometry(0.445, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.52), mat(HAIR, { roughness: 0.85 }), [0, 0.05, -0.03], [1.02, 1.08, 1.02]);
  hair.rotation.x = -0.28; head.add(hair);
  [-1, 1].forEach(s => head.add(mesh(new THREE.SphereGeometry(0.08, 16, 12), mat(SKIN), [s * 0.42, -0.02, 0], [0.6, 1, 0.8])));
  const cheekM = mat(0xff8fa3, { transparent: true, opacity: 0.35 });
  [-1, 1].forEach(s => head.add(mesh(new THREE.SphereGeometry(0.07, 16, 12), cheekM, [s * 0.22, -0.12, 0.35], [1.3, 0.8, 0.4])));

  // 눈·눈썹
  const eyes = [];
  [-1, 1].forEach(s => {
    const g = new THREE.Group(); g.position.set(s * 0.15, 0.04, 0.37);
    g.add(mesh(new THREE.SphereGeometry(0.075, 20, 16), mat(0xffffff, { roughness: 0.3 }), [0, 0, 0], [1, 1.05, 0.55]));
    const pupil = mesh(new THREE.SphereGeometry(0.045, 20, 16), mat(0x2a2236, { roughness: 0.2 }), [0, -0.005, 0.035], [1, 1.05, 0.5]);
    g.add(pupil); g.add(mesh(new THREE.SphereGeometry(0.014, 10, 8), mat(0xffffff, { emissive: 0xffffff }), [0.018, 0.018, 0.06]));
    head.add(g); eyes.push({ g, pupil });
    const brow = mesh(new THREE.CapsuleGeometry(0.018, 0.1, 4, 8), mat(HAIR), [s * 0.155, 0.17, 0.375]);
    brow.rotation.z = Math.PI / 2 + s * 0.1; head.add(brow); eyes[eyes.length - 1].brow = brow;
  });
  head.add(mesh(new THREE.SphereGeometry(0.045, 16, 12), mat(SKIN), [0, -0.06, 0.41], [0.9, 1, 0.8]));

  // 입: 닫힌 미소(호)와 벌린 입(타원)
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.014, 8, 24, Math.PI), mat(0xb0455a));
  smile.position.set(0, -0.2, 0.385); smile.rotation.z = Math.PI; head.add(smile);
  const mouth = mesh(new THREE.SphereGeometry(0.075, 24, 16), mat(0x7a2a3a, { roughness: 0.5 }), [0, -0.21, 0.37], [1, 0.1, 0.4]);
  head.add(mouth);

  // 듣기 표시 고리
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.012, 8, 80), new THREE.MeshBasicMaterial({ color: 0x64d2ff, transparent: true, opacity: 0 }));
  ring.position.set(0, 1.3, -0.4); scene.add(ring);

  let state = 'idle', speakAmp = 0, userLevel = 0, nodT = -1, blinkT = 2 + Math.random() * 2, lookX = 0, lookY = 0, raf = 0, alive = true;
  let last = performance.now(), el = 0;
  const fit = () => { renderer.setSize(W(), H()); cam.aspect = W() / H(); cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(fit); ro.observe(host);

  function tick() {
    if (!alive) return;
    raf = requestAnimationFrame(tick);
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; el += dt; const t = el;
    // 숨쉬기·몸 흔들림
    body.scale.y = 1 + Math.sin(t * 1.6) * 0.008;
    root.rotation.y = Math.sin(t * 0.35) * 0.05;
    // 입
    let open = 0;
    if (state === 'speaking') open = 0.25 + 0.75 * Math.abs(Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3) * 0.4) * (0.6 + speakAmp * 0.4);
    mouth.scale.y += ((open > 0.12 ? open : 0.1) - mouth.scale.y) * Math.min(1, dt * 18);
    mouth.visible = mouth.scale.y > 0.16; smile.visible = !mouth.visible;
    speakAmp *= 0.9;
    // 고개: 듣기 상태는 약간 기울임, 끄덕임
    let tiltZ = state === 'listening' ? 0.09 : 0, rx = Math.sin(t * 0.9) * 0.02;
    if (nodT >= 0) { nodT += dt; rx += Math.sin(Math.min(1, nodT / 0.7) * Math.PI * 2) * 0.14; if (nodT > 0.7) nodT = -1; }
    if (state === 'thinking') { rx -= 0.06; tiltZ = -0.06; }
    head.rotation.x += (rx - head.rotation.x) * Math.min(1, dt * 10);
    head.rotation.z += (tiltZ - head.rotation.z) * Math.min(1, dt * 4);
    // 시선
    if (Math.random() < dt * 0.5) { lookX = (Math.random() - 0.5) * 0.02; lookY = (Math.random() - 0.5) * 0.012; }
    if (state === 'thinking') { lookX = 0.018; lookY = 0.015; }
    eyes.forEach(e => { e.pupil.position.x += (lookX - e.pupil.position.x) * 0.1; e.pupil.position.y += (lookY - 0.005 - e.pupil.position.y) * 0.1; e.brow.position.y = 0.17 + (state === 'listening' ? 0.015 : 0); });
    // 눈 깜빡임
    blinkT -= dt;
    const bl = blinkT < 0 ? Math.max(0.08, Math.abs(blinkT + 0.08) / 0.08) : 1;
    if (blinkT < -0.16) blinkT = 2 + Math.random() * 3;
    eyes.forEach(e => e.g.scale.y = bl);
    // 고리
    const tgt = state === 'listening' ? 0.35 + Math.min(0.6, userLevel * 12) : 0;
    ring.material.opacity += (tgt - ring.material.opacity) * Math.min(1, dt * 8);
    ring.scale.setScalar(1 + Math.min(0.12, userLevel * 2));
    renderer.render(scene, cam);
  }
  tick();

  return {
    setState(s) { state = s; },
    pulse(a = 1) { speakAmp = Math.max(speakAmp, a); },
    level(v) { userLevel = v; },
    nod() { nodT = 0; },
    dispose() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); renderer.domElement.remove(); }
  };
}
