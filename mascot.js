// IAI mascot: a plush toucan that waddles onto the screen and hangs out with visitors.
// It comments on sections as you scroll, points at sign-up, watches the ask box, wanders,
// naps when nobody's around, and hops when clicked. Reduced motion: it just appears.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 700px)').matches;

// ---------- stage ----------
const canvas = document.createElement('canvas');
canvas.setAttribute('aria-hidden', 'true');
Object.assign(canvas.style, {
  position: 'fixed', left: '0', bottom: '0', width: small ? '240px' : '420px', height: small ? '200px' : '320px',
  pointerEvents: 'none', zIndex: '40'
});
document.body.appendChild(canvas);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(Math.max(devicePixelRatio, 1.5), 2.5));  // supersample a bit for smooth edges
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
camera.position.set(0, 1.25, 11);
camera.lookAt(0, 1.05, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d2c8, 1.5));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(3, 5, 6);
scene.add(key);
const rim = new THREE.DirectionalLight(0xfff1dc, 1.3);
rim.position.set(-4, 3, -4);
scene.add(rim);

// ---------- textures ----------
function noiseTex(size, fn) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const v = fn(i % size, (i / size) | 0);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// Fur strands: soft round tufts with random heights. Shells cut through them at rising
// thresholds, so each tuft tapers to a point. Linear filtering + alpha-to-coverage keeps
// the edges smooth instead of grainy.
const furAlpha = (() => {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'lighten';
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * N, y = Math.random() * N, r = 4 + Math.random() * 5, h = 0.55 + Math.random() * 0.45;
    for (const [dx, dy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]]) {   // wrap so it tiles
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      const v = Math.round(h * 255);
      gr.addColorStop(0, `rgb(${v},${v},${v})`); gr.addColorStop(1, 'rgb(0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 4);
  t.anisotropy = 8;
  return t;
})();
const fuzzBump = noiseTex(256, () => 150 + Math.random() * 60);
fuzzBump.repeat.set(5, 5);
fuzzBump.minFilter = THREE.LinearMipmapLinearFilter;

const shadowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(16,32,27,0.35)'); gr.addColorStop(1, 'rgba(16,32,27,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

// ---------- materials ----------
const plush = (hex, sheen = 1) => new THREE.MeshPhysicalMaterial({
  color: hex, roughness: 0.95, sheen, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffffff),
  bumpMap: fuzzBump, bumpScale: 0.15
});
const M = {
  dark: plush(0x3b3539, 0.35), cream: plush(0xf3e6cf), yellow: plush(0xf7b52c, 0.6),
  orange: plush(0xf07a1e, 0.6), tip: plush(0x2b2629, 0.5), foot: plush(0xf3821f, 0.7),
  eye: new THREE.MeshPhysicalMaterial({ color: 0x0c0c0c, roughness: 0.08, clearcoat: 1 }),
  blush: new THREE.MeshBasicMaterial({ color: 0xf6a2a6, transparent: true, opacity: 0.55, depthWrite: false })
};

// Fuzzy fur: stacked shells pushed out along normals, alpha-tested noise for strands.
function addFur(mesh, baseHex, length = 0.06, layers = 10) {
  for (let i = 1; i <= layers; i++) {
    const f = i / layers;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseHex).multiplyScalar(0.92 + 0.08 * f), roughness: 1,
      sheen: 0, alphaMap: furAlpha, alphaTest: 0.08 + 0.85 * f, alphaToCoverage: true
    });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <begin_vertex>',
        `vec3 transformed = position + normal * ${(length * f).toFixed(4)};`);
    };
    const shell = new THREE.Mesh(mesh.geometry, mat);
    shell.raycast = () => {};
    mesh.add(shell);
  }
  return mesh;
}

const sph = (r, mat, sx = 1, sy = 1, sz = 1, seg = 48) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg / 1.5 | 0), mat);
  m.scale.set(sx, sy, sz);
  return m;
};

// Tapered, curved tube (for the beak) with per-vertex colouring.
function beakGeometry() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.34, 0.02, 0.22),
    new THREE.Vector3(0.64, -0.1, 0.24), new THREE.Vector3(0.84, -0.4, 0.16)
  ]);
  const rings = 40, sides = 28, pos = [], col = [], idx = [];
  const Y = new THREE.Color(0xf7b52c), O = new THREE.Color(0xf07a1e), K = new THREE.Color(0x2b2629);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, p = curve.getPointAt(t);
    const r = 0.25 * Math.pow(1 - t, 0.65) + 0.035;
    const T = curve.getTangentAt(t);
    const B = new THREE.Vector3().crossVectors(T, new THREE.Vector3(0, 1, 0)).normalize();
    const N = new THREE.Vector3().crossVectors(B, T).normalize();   // 'up' across the beak
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const cx = Math.cos(a), sy = Math.sin(a) * 0.7;
      const v = p.clone().addScaledVector(N, cx * r).addScaledVector(B, sy * r);
      pos.push(v.x, v.y, v.z);
      // lower part of beak is orange; tip is dark
      const under = cx < -0.3;
      const c = t > 0.74 ? K : under ? O : Y;
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// ---------- build the toucan ----------
const root = new THREE.Group();          // moves across the screen
const bird = new THREE.Group();          // waddle / hop / turn
root.add(bird);
scene.add(root);

const body = addFur(sph(1, M.dark, 1.0, 1.12, 0.95), 0x3b3539, 0.06, 18);
body.position.y = 1.25;
bird.add(body);

const face = addFur(sph(1, M.cream, 0.78, 0.55, 0.5), 0xf3e6cf, 0.035, 12);
face.position.set(0, 0.3, 0.55);
body.add(face);

const belly = addFur(sph(1, M.cream, 0.6, 0.62, 0.4), 0xf3e6cf, 0.035, 12);
belly.position.set(0, -0.4, 0.6);
body.add(belly);

const head = new THREE.Group();          // eyes, cheeks, beak, smile: look at cursor
head.position.set(0, 0.3, 0);
body.add(head);

const eyes = [];
for (const s of [-1, 1]) {
  const e = sph(0.075, M.eye, 1, 1.1, 0.7, 24);
  e.position.set(s * 0.34, 0.17, 0.98);
  const glint = sph(0.022, new THREE.MeshBasicMaterial({ color: 0xffffff }), 1, 1, 1, 12);
  glint.position.set(0.025, 0.03, 0.05);
  e.add(glint);
  head.add(e); eyes.push(e);
  const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), M.blush);
  cheek.position.set(s * 0.5, -0.04, 0.95);
  cheek.rotation.y = s * 0.6;
  head.add(cheek);
}

const smile = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.012, 8, 24, Math.PI * 0.8), M.eye);
smile.rotation.z = Math.PI * 1.1;
smile.position.set(-0.26, -0.22, 0.98);
head.add(smile);

const beak = new THREE.Mesh(beakGeometry(), new THREE.MeshPhysicalMaterial({
  vertexColors: true, roughness: 0.9, sheen: 0.6, sheenRoughness: 0.6, bumpMap: fuzzBump, bumpScale: 0.4
}));
beak.position.set(0.04, -0.1, 0.95);
head.add(beak);

const wings = [];
for (const s of [-1, 1]) {
  const pivot = new THREE.Group();
  pivot.position.set(s * 0.86, -0.02, 0.08);
  const w = addFur(sph(0.36, M.dark, 0.6, 1.15, 0.85), 0x3b3539, 0.05, 12);
  w.position.set(0, -0.32, 0);
  pivot.add(w);
  body.add(pivot); wings.push(pivot);
}

const feet = [];
for (const s of [-1, 1]) {
  const foot = new THREE.Group();
  foot.position.set(s * 0.42, 0.13, 0.35);
  const pad = sph(0.2, M.foot, 1.3, 0.6, 1.1, 24);
  foot.add(pad);
  for (const k of [-1, 0, 1]) {
    const toe = sph(0.1, M.foot, 1, 0.9, 1.2, 16);
    toe.position.set(k * 0.15, -0.01, 0.17);
    foot.add(toe);
  }
  bird.add(foot); feet.push(foot);
}

const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.3),
  new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = 0.01;
root.add(shadow);

root.scale.setScalar(small ? 0.8 : 1);

// ---------- layout ----------
let halfW = 3, startX = -5, homeX = -1.5;
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
  halfW = halfH * camera.aspect;
  startX = -halfW - 1.6;              // enters from the left edge of the screen
  homeX = -halfW + 1.9;
}
addEventListener('resize', resize);
resize();
const wanderMin = () => -halfW + 1.8, wanderMax = () => halfW - 1.3;

// ---------- speech bubble ----------
const bubble = document.createElement('div');
bubble.setAttribute('aria-hidden', 'true');
Object.assign(bubble.style, {
  position: 'fixed', zIndex: '41', pointerEvents: 'none', maxWidth: small ? '180px' : '230px',
  background: '#082E25', color: '#fff', font: `600 ${small ? 12 : 13}px/1.4 'JetBrains Mono', ui-monospace, monospace`,
  padding: '9px 12px', borderRadius: '10px', boxShadow: '0 10px 30px rgba(8,46,37,.25)',
  opacity: '0', transform: 'translateY(6px) scale(.96)', transformOrigin: 'bottom left',
  transition: 'opacity .2s, transform .25s cubic-bezier(.2,.7,.2,1)'
});
const tail = document.createElement('span');
Object.assign(tail.style, { position: 'absolute', left: '18px', bottom: '-6px', width: '12px', height: '12px',
  background: '#082E25', transform: 'rotate(45deg)' });
const bubbleText = document.createElement('span');
bubbleText.style.position = 'relative';
bubble.append(tail, bubbleText);
document.body.appendChild(bubble);

let bubbleUntil = 0;
function say(text, ms = 3800) {
  bubbleText.innerHTML = text.replace(/^&gt; |^> /, '<b style="color:#C8F169">&gt;</b> ');
  bubble.style.opacity = '1'; bubble.style.transform = 'none';
  bubbleUntil = performance.now() + ms;
}
function hush() { bubble.style.opacity = '0'; bubble.style.transform = 'translateY(6px) scale(.96)'; bubbleUntil = 0; }

const pick = (a) => a[(Math.random() * a.length) | 0];
const LINES = {
  hello: "hey 👋 scroll around, I'll show you stuff",
  about: 'no coding background needed. I can\'t code either, I\'m a bird',
  goal: "big goal. I'm in.",
  signup: 'this is the good part → free for Ivey MSc students',
  partner: "companies, we'd love to hear from you",
  focus: 'ooh, ask it anything',
  asked: 'good question 👀',
  wake: "huh? I'm up, I'm up",
  click: ['hey, that tickles', "I'm the IAI toucan. I mostly vibe", 'try the ask box up top', 'soft beak, no worries',
          'AI tools > pointy beaks', 'again!'],
  near: ['oh hi', 'hello there', '👀']
};

// ---------- behaviour ----------
const state = {
  phase: reduce ? 'idle' : 'wait', t: 0, x: reduce ? homeX : startX, target: 0,
  hop: 0, wave: 0, nod: 0, point: 0, sleepT: 0
};
const mouse = new THREE.Vector2(0, 0);       // NDC over the whole window
let mousePx = { x: -1e4, y: -1e4 };
let lookOverride = null;                     // {x, y} in window px, e.g. the ask box
let lastActivity = performance.now();
let nextWander = performance.now() + 9000 + Math.random() * 6000;
let nextNear = 0, blinkAt = 2;
const queue = [];                            // section lines waiting for the bird to arrive

function activity() {
  lastActivity = performance.now();
  if (state.phase === 'sleep') { state.phase = 'idle'; state.hop = 1; say(LINES.wake, 2200); }
}
addEventListener('pointermove', (e) => {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  mousePx = { x: e.clientX, y: e.clientY };
  activity();
}, { passive: true });
addEventListener('scroll', activity, { passive: true });
addEventListener('keydown', activity);

// bird's position on screen (px), from its head
const tmp = new THREE.Vector3();
function birdScreen(yLocal = 1.35) {
  body.localToWorld(tmp.set(0, yLocal, 0)).project(camera);
  const r = canvas.getBoundingClientRect();
  return { x: r.left + (tmp.x + 1) / 2 * r.width, y: r.top + (1 - tmp.y) / 2 * r.height };
}

// click to hop
const ray = new THREE.Raycaster();
addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  if (e.clientY < r.top || e.clientX > r.right) return;
  const p = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(p, camera);
  if (ray.intersectObject(root, true).length && state.hop <= 0) {
    state.hop = 1; state.wave = 1.2; say(pick(LINES.click), 2600);
  }
});

// sections: say something the first time each one scrolls into view
const sectionLines = { about: 'about', goal: 'goal', signup: 'signup', partner: 'partner' };
const io = new IntersectionObserver((entries) => {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    io.unobserve(en.target);
    queue.push(en.target.id);
  }
}, { threshold: 0.35 });
for (const id of Object.keys(sectionLines)) { const el = document.getElementById(id); if (el) io.observe(el); }

function react(id) {
  activity();
  say(LINES[sectionLines[id]], id === 'signup' ? 5000 : 3800);
  if (id === 'signup') { state.point = 4.5; state.hop = 1; }
  else if (id === 'goal') state.nod = 1;
  else state.wave = 1.2;
}

// the ask box: look at it while typing, nod when a question is sent
const askIn = document.getElementById('ask-in'), askForm = document.getElementById('ask');
if (askIn) {
  askIn.addEventListener('focus', () => {
    const r = askIn.getBoundingClientRect();
    lookOverride = { x: r.left + r.width / 2, y: r.top };
    say(LINES.focus, 2600);
  });
  askIn.addEventListener('blur', () => { lookOverride = null; });
  askIn.addEventListener('input', activity);
}
if (askForm) askForm.addEventListener('submit', () => {
  state.nod = 1.2; setTimeout(() => say(LINES.asked, 2400), 350);
});
// the chips under the ask box count as questions too
document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => {
  state.nod = 1.2; setTimeout(() => say(LINES.asked, 2400), 350);
}));

const clock = new THREE.Clock();
const ease = (a, b, k) => a + (b - a) * k;

function walkPose(step, dt) {
  feet[0].position.z = 0.35 + Math.sin(step) * 0.18;
  feet[1].position.z = 0.35 - Math.sin(step) * 0.18;
  feet[0].position.y = 0.13 + Math.max(0, Math.sin(step)) * 0.12;
  feet[1].position.y = 0.13 + Math.max(0, -Math.sin(step)) * 0.12;
  wings[0].rotation.z = -0.15 - Math.abs(Math.sin(step)) * 0.25;
  wings[1].rotation.z = 0.15 + Math.abs(Math.sin(step)) * 0.25;
  return { waddle: Math.sin(step) * 0.14, bob: Math.abs(Math.sin(step)) * 0.12 };
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime, now = performance.now();
  state.t += dt;

  let waddle = 0, bob = 0, turn = 0, walking = false;

  if (state.phase === 'wait' && state.t > 0.6) { state.phase = 'enter'; state.t = 0; }

  if (state.phase === 'enter' || state.phase === 'stroll') {
    const dest = state.phase === 'enter' ? homeX : state.target;
    const dir = Math.sign(dest - state.x) || 1;
    state.x += dir * 1.4 * dt;
    ({ waddle, bob } = walkPose(state.t * 7, dt));
    turn = dir * 0.85; walking = true;
    if ((dest - state.x) * dir <= 0) {
      state.x = dest;
      if (state.phase === 'enter') { state.phase = 'arrive'; state.wave = 2.2; say(LINES.hello); }
      else state.phase = 'idle';
      state.t = 0;
    }
  } else {
    for (const f of feet) { f.position.z = ease(f.position.z, 0.35, 0.2); f.position.y = ease(f.position.y, 0.13, 0.2); }
  }

  if (state.phase === 'arrive' && state.t > 2.4) { state.phase = 'idle'; state.t = 0; }

  if (state.phase === 'idle') {
    if (queue.length && now > bubbleUntil - 1500) react(queue.shift());
    // wander a few steps now and then
    if (now > nextWander && state.point <= 0) {
      let tx = THREE.MathUtils.clamp(state.x + (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random()), wanderMin(), wanderMax());
      if (Math.abs(tx - state.x) > 0.4) { state.target = tx; state.phase = 'stroll'; state.t = 0; }
      nextWander = now + 10000 + Math.random() * 10000;
    }
    // doze off after 25s of nobody doing anything
    if (now - lastActivity > 25000) { state.phase = 'sleep'; state.sleepT = 0; hush(); }
    // say hi when the cursor comes close
    const b = birdScreen();
    if (now > nextNear && Math.hypot(mousePx.x - b.x, mousePx.y - b.y) < 140) {
      say(pick(LINES.near), 1600); state.hop = state.hop > 0 ? state.hop : 0.7; nextNear = now + 15000;
    }
  }

  // pointing at the sign-up form: turn toward the page and stick a wing out
  if (state.point > 0) { state.point -= dt; turn = 0.5; }

  bird.rotation.y = ease(bird.rotation.y, turn, 0.08);
  bird.rotation.z = ease(bird.rotation.z, waddle, 0.3);

  // breathing (slower when asleep)
  const sleeping = state.phase === 'sleep';
  const breathe = 1 + Math.sin(time * (sleeping ? 1.2 : 2.2)) * (sleeping ? 0.03 : 0.015);
  body.scale.set(breathe, 1.12 * (2 - breathe), 0.95 * breathe);

  // wings
  if (!walking) {
    let w0 = -0.08 - Math.sin(time * 2.2) * 0.04, w1 = 0.08 + Math.sin(time * 2.2) * 0.04;
    if (state.wave > 0) { state.wave -= dt; w0 = -1.9 + Math.sin(time * 14) * 0.35; }
    if (state.point > 0) w1 = 1.5 + Math.sin(time * 6) * 0.12;
    if (sleeping) { w0 = -0.02; w1 = 0.02; }
    wings[0].rotation.z = ease(wings[0].rotation.z, w0, 0.2);
    wings[1].rotation.z = ease(wings[1].rotation.z, w1, 0.2);
  }

  // hop (point makes it bounce a couple of times)
  if (state.point > 0 && state.hop <= 0 && state.point > 1.5) state.hop = 1;
  let hopY = 0;
  if (state.hop > 0) {
    state.hop -= dt * 1.8;
    const h = Math.max(0, state.hop);
    hopY = Math.sin((1 - h) * Math.PI) * 0.7;
    bird.scale.set(1 + Math.sin((1 - h) * Math.PI * 2) * 0.05, 1 - Math.sin((1 - h) * Math.PI * 2) * 0.05, 1);
  } else bird.scale.setScalar(1);

  bird.position.y = bob + hopY;
  root.position.x = state.x;
  shadow.scale.setScalar(1 - (bob + hopY) * 0.5);
  shadow.material.opacity = 1 - (bob + hopY) * 0.6;

  // head: follow the cursor (or the ask box), droop when asleep, nod when asked
  if (!walking) {
    let yaw = 0, pitch = 0;
    if (sleeping) pitch = 0.28;
    else {
      const b = birdScreen();
      const tx = lookOverride ? lookOverride.x : mousePx.x, ty = lookOverride ? lookOverride.y : mousePx.y;
      if (tx > -1e3) {
        yaw = THREE.MathUtils.clamp((tx - b.x) / innerWidth * 1.4, -0.45, 0.45) - bird.rotation.y * 0.5;
        pitch = THREE.MathUtils.clamp((ty - b.y) / innerHeight * 0.6, -0.3, 0.2);
      }
    }
    if (state.nod > 0) { state.nod -= dt; pitch += Math.sin(state.nod * 18) * 0.18; }
    head.rotation.y = ease(head.rotation.y, yaw, 0.08);
    head.rotation.x = ease(head.rotation.x, pitch, 0.08);
  } else { head.rotation.y = ease(head.rotation.y, 0, 0.1); head.rotation.x = ease(head.rotation.x, 0, 0.1); }

  // eyes: blink, or shut while asleep
  blinkAt -= dt;
  const closed = sleeping || (blinkAt < 0.12 && blinkAt > 0);
  for (const e of eyes) e.scale.y = ease(e.scale.y, closed ? 0.12 : 1.1, sleeping ? 0.1 : 0.6);
  if (blinkAt <= 0) blinkAt = 2.5 + Math.random() * 3;

  if (sleeping) {
    state.sleepT += dt;
    if (state.sleepT > 2.5) { say('z z z', 1800); state.sleepT = 0; }
  }

  // keep the bubble over the bird's head
  if (bubbleUntil && now > bubbleUntil) hush();
  if (bubble.style.opacity === '1') {
    const b = birdScreen(1.45);
    bubble.style.left = Math.max(8, Math.min(innerWidth - bubble.offsetWidth - 8, b.x - 24)) + 'px';
    bubble.style.top = (b.y - bubble.offsetHeight - 14) + 'px';
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) clock.getDelta(); });
if (reduce) say(LINES.hello);
tick();
