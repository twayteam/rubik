import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Cube, hits, type Cubie, type Move, type V } from './cube';

// Trắng ở dưới, vàng ở trên, xanh lá ở trước, cam ở phải.
const PAINT: { dir: V; color: string; sign: number }[] = [
  { dir: [0, 1, 0], color: '#ffd51f', sign: 0 }, { dir: [0, -1, 0], color: '#ffffff', sign: 1 },
  { dir: [0, 0, 1], color: '#12a150', sign: 2 }, { dir: [0, 0, -1], color: '#1b5fd9', sign: 3 },
  { dir: [1, 0, 0], color: '#ff8412', sign: 4 }, { dir: [-1, 0, 0], color: '#d7202f', sign: 5 },
];
const INK = '#2c1470';
export interface Look { action: string; edge: string; ink: string; quiet: string; body: string }
const vec = (v: V) => new T.Vector3(...v);
const back = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2; // vượt nhẹ rồi về, cho cảm giác 'tách'
/** Tay người: tăng tốc từ từ, dừng từ từ, không nảy. */
const hand = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
/** Máy bật "Giảm chuyển động": chỉ tắt phần trang trí (nảy, lắc, pháo giấy). */
export const calm = matchMedia('(prefers-reduced-motion: reduce)');

function signTexture(i: number) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!; g.fillStyle = INK; g.translate(32, 32); g.beginPath();
  const poly = (n: number, r: (k: number) => number) => { for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 - Math.PI / 2; g.lineTo(Math.cos(a) * r(k), Math.sin(a) * r(k)); } };
  if (i === 0) g.arc(0, 0, 18, 0, 7);
  if (i === 1) { g.arc(0, 0, 20, 0, 7); g.arc(0, 0, 12, 0, 7, true); }
  if (i === 2) poly(3, () => 24);
  if (i === 3) g.rect(-17, -17, 34, 34);
  if (i === 4) poly(10, (k) => (k % 2 ? 10 : 25));
  if (i === 5) { g.rect(-22, -7, 44, 14); g.rect(-7, -22, 14, 44); }
  g.fill();
  return new T.CanvasTexture(c);
}

function roundedSquare(s: number, r: number) {
  const h = s / 2, p = new T.Shape();
  p.moveTo(-h + r, -h); p.lineTo(h - r, -h); p.quadraticCurveTo(h, -h, h, -h + r); p.lineTo(h, h - r); p.quadraticCurveTo(h, h, h - r, h);
  p.lineTo(-h + r, h); p.quadraticCurveTo(-h, h, -h, h - r); p.lineTo(-h, -h + r); p.quadraticCurveTo(-h, -h, -h + r, -h);
  return p;
}

const RIB = 64; // số đoạn của dải mũi tên
/** Một lớp của mũi tên: `up` là độ cao so với mặt trên của mũi tên; bóng thì nằm sát mặt khối. */
interface Ribbon { mesh: T.Mesh; grow: number; up: number; kind: 'body' | 'shine' | 'shadow'; fade: number }
export interface Focus { quiet: (c: Cubie, dir: V) => boolean; nest?: V }
interface Swipe { axis: 0 | 1 | 2; layer: -1 | 0 | 1; dir: T.Vector2; px: number; sign: number; a: number }
interface Drag { id: number; x: number; y: number; yaw: number; pitch: number; orbit?: boolean; hit?: { p: T.Vector3; n: T.Vector3; c: Cubie }; move?: Swipe }

export class CubeView {
  cube = new Cube();
  /** Gọi trước khi một lượt vuốt được tính. Trả false thì khối quay lại chỗ cũ. */
  allow: (m: Move) => boolean = () => true;
  onMove: (m: Move) => void = () => {};
  /** Bé chạm vào một mảnh mà không vuốt. */
  onTap: (c: Cubie) => void = () => {};
  canDrag = true;
  springBack = true;
  busy = false;

  private gl: T.WebGLRenderer;
  private scene = new T.Scene(); private under = new T.Scene();
  private cam = new T.PerspectiveCamera(26, 1, 0.1, 100);
  private root = new T.Group();
  private pivot = new T.Group();
  private parts = new Map<Cubie, T.Group>();
  private arrow = new T.Group();
  private ribbons: Ribbon[] = [];
  private arrowMove: Move | null = null; private arrowStart = 0;
  private nest = new T.Group();
  private signs: T.Object3D[] = [];
  private signsOn = false;
  private gen = 0;
  private yaw = 0; private pitch = 0; private rest = { yaw: 0.6, pitch: 0.5 };
  private springing = false; private dirty = true;
  private hop = 0; private shaking = 0; private enter = 0; private floor!: T.Mesh;
  private stickerGeo = new T.ShapeGeometry(roundedSquare(0.84, 0.15), 6);
  private bodyGeo = new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.09);
  private bodyMat = new T.MeshLambertMaterial({ color: '#241a33' });
  private signTex = PAINT.map((p) => signTexture(p.sign));

  constructor(private box: HTMLElement, private look: Look) {
    this.bodyMat.color.set(look.body);
    this.gl = new T.WebGLRenderer({ antialias: true, alpha: true });
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.gl.autoClear = false;
    const el = this.gl.domElement; el.style.touchAction = 'none'; el.setAttribute('aria-hidden', 'true');
    box.append(el);
    this.scene.add(this.root, new T.HemisphereLight('#ffffff', '#ffffff', 2.6));
    const sun = new T.DirectionalLight('#ffffff', 1.1); sun.position.set(-3, 6, 5); this.scene.add(sun);
    this.root.add(this.pivot);
    this.yaw = this.rest.yaw; this.pitch = this.rest.pitch;
    this.buildArrow(); this.buildNest(); this.buildFloor();
    new ResizeObserver(() => this.size()).observe(box); this.size();
    this.bindPointer(el);
    let last = performance.now();
    const loop = (now: number) => { const dt = Math.min(120, now - last); last = now; this.frame(now, dt); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /** Đặt khối vào một thế mới. */
  load(setup: Move[], focus: Focus = { quiet: () => false }) {
    this.gen++; this.busy = false; this.drag = null;
    this.cube = new Cube(setup);
    this.signs = [];
    for (const g of this.parts.values()) { g.removeFromParent(); g.traverse((o) => { if (o instanceof T.Mesh && o.name === 'paint') (o.material as T.Material).dispose(); }); }
    this.parts.clear(); this.pivot.rotation.set(0, 0, 0);
    for (const c of this.cube.cubies) {
      const g = new T.Group(); g.add(new T.Mesh(this.bodyGeo, this.bodyMat));
      PAINT.forEach((p, i) => {
        if (!p.dir.some((n, k) => n !== 0 && n === c.home[k])) return;
        const quiet = focus.quiet(c, p.dir), s = new T.Mesh(this.stickerGeo, new T.MeshPhongMaterial({ shininess: 70, specular: '#2a2a2a', color: quiet ? this.look.quiet : p.color })); s.name = 'paint';
        s.position.copy(vec(p.dir)).multiplyScalar(0.4965); s.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), vec(p.dir)); g.add(s);
        if (quiet) return;
        const mark = new T.Mesh(new T.PlaneGeometry(0.42, 0.42), new T.MeshBasicMaterial({ map: this.signTex[i], transparent: true })); mark.name = 'paint';
        mark.position.copy(vec(p.dir)).multiplyScalar(0.5); mark.quaternion.copy(s.quaternion); mark.visible = this.signsOn; g.add(mark); this.signs.push(mark);
      });
      this.parts.set(c, g); this.root.add(g);
    }
    this.nest.visible = !!focus.nest; if (focus.nest) this.nest.position.copy(vec(focus.nest));
    this.aimAt = null; this.aimMove = null; this.point(null); this.place(); this.pitch = this.rest.pitch; this.yaw = this.rest.yaw;
  }
  get token() { return this.gen; }
  showSigns(on: boolean) { this.signsOn = on; this.signs.forEach((s) => (s.visible = on)); this.dirty = true; }
  hideNest() { this.nest.visible = false; this.dirty = true; }

  /** Mũi tên ôm quanh lớp cần xoay, đi đúng đường mà lớp đó sẽ đi. */
  point(m: Move | null) { this.arrowMove = m; this.arrow.visible = !!m; this.arrowStart = performance.now(); this.dirty = true; }

  async turn(m: Move, ms = 1200): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true; const g = this.gen; this.grab(m);
    const ok = await this.swing(m.axis, 0, (m.q === 3 ? -1 : m.q) * Math.PI / 2, ms);
    if (!ok || g !== this.gen) return false;
    this.commit(m); this.busy = false;
    return true;
  }
  /** Chụp khối đang có thành ảnh nhỏ, dùng cho bản đồ lộ trình. */
  snap(px: number, from: 'below' | 'side' | 'top' = 'side'): string {
    const w = this.box.clientWidth, h = this.box.clientHeight, ratio = this.gl.getPixelRatio();
    this.root.position.set(0, 0, 0); this.root.rotation.set(0, 0, 0); this.root.scale.setScalar(1); this.floor.visible = false;
    this.gl.setPixelRatio(1); this.gl.setSize(px, px, false); this.cam.aspect = 1; this.cam.updateProjectionMatrix();
    const y = from === 'below' ? -0.55 : from === 'top' ? 0.95 : this.rest.pitch, a = from === 'top' ? 0.25 : this.rest.yaw, r = 12.2;
    this.cam.position.set(Math.sin(a) * Math.cos(y) * r, Math.sin(y) * r, Math.cos(a) * Math.cos(y) * r); this.cam.lookAt(0, 0, 0);
    this.gl.clear(); this.gl.render(this.scene, this.cam); const url = this.gl.domElement.toDataURL(); this.floor.visible = true;
    this.gl.setPixelRatio(ratio); if (w && h) this.size(); this.dirty = true;
    return url;
  }
  celebrate() { if (!calm.matches) { this.hop = 1; this.confetti(); } this.dirty = true; }
  /** Khối lắc đầu khi xoay chưa đúng. */
  shake() { if (!calm.matches) this.shaking = 1; }
  /** Khối nảy vào khi mở một màn. */
  /** Lật khối để nhìn từ dưới lên (xem mặt dưới), hoặc về góc nhìn thường. */
  below(on: boolean) { this.rest = { yaw: 0.6, pitch: on ? -0.65 : 0.5 }; this.springing = true; this.dirty = true; }
  arrive() { if (!calm.matches) this.enter = 1; }
  private confetti() {
    const w = this.box.clientWidth, h = this.box.clientHeight;
    for (let i = 0; i < 46; i++) {
      const b = document.createElement('i'), a = Math.random() * Math.PI * 2, far = (0.25 + Math.random() * 0.4) * Math.min(w, h * 1.4), x = Math.cos(a) * far, y = Math.sin(a) * far * 0.7 - h * 0.12, spin = Math.random() * 900 - 450;
      b.className = 'bit'; b.style.background = PAINT[i % 6].color; this.box.append(b);
      b.animate([{ transform: 'translate(0,0) scale(.3)', opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${spin / 2}deg)`, opacity: 1, offset: 0.45, easing: 'ease-in' }, { transform: `translate(${x * 1.15}px,${y + h * 0.55}px) rotate(${spin}deg)`, opacity: 0 }], { duration: 1500 + Math.random() * 900, easing: 'cubic-bezier(.1,.8,.3,1)' }).finished.finally(() => b.remove());
    }
  }

  // ---- bên trong ----
  private grab(m: Move) { for (const [c, g] of this.parts) if (hits(m, c)) this.pivot.attach(g); }
  private commit(m: Move) { this.cube.apply(m); this.pivot.rotation.set(0, 0, 0); this.place(); }
  private place() {
    for (const [c, g] of this.parts) {
      if (g.parent !== this.root) this.root.add(g);
      g.position.copy(vec(c.pos)); g.scale.setScalar(1);
      g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(vec(c.basis[0]), vec(c.basis[1]), vec(c.basis[2])));
    }
    this.dirty = true;
  }
  private swing(axis: number, from: number, to: number, ms: number) {
    const g = this.gen, t0 = performance.now(), d = ms; // luôn chạy đủ chậm: xoay lớp là nội dung bài học, không phải trang trí
    return new Promise<boolean>((done) => {
      const step = (now: number) => {
        if (g !== this.gen) return done(false);
        const t = Math.min(1, Math.max(0, (now - t0) / d)), r = [0, 0, 0]; r[axis] = from + (to - from) * hand(t);
        this.pivot.rotation.set(r[0], r[1], r[2]); this.dirty = true;
        t < 1 ? requestAnimationFrame(step) : done(true);
      };
      requestAnimationFrame(step);
    });
  }
  private top = 0;
  /** Chừa `px` điểm ảnh phía trên (chỗ cho lời dặn nổi trên khối): khối nhỏ lại một chút và nằm ở phần dưới. */
  setTop(px: number) { if (Math.abs(px - this.top) < 1) return; this.top = px; this.size(); }
  private size() {
    const w = this.box.clientWidth, h = this.box.clientHeight; if (!w || !h) return;
    const top = Math.min(this.top, h * 0.45), h2 = h - top;
    this.gl.setSize(w, h); this.cam.aspect = w / h;
    this.cam.userData.dist = 13.6 * Math.max(h / h2, 0.98 / (w / h));
    if (top) this.cam.setViewOffset(w, h, 0, -top / 2, w, h); else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix(); this.draw();
  }
  private frame(now: number, dt: number) {
    if (this.springing) {
      const k = 1 - Math.exp(-dt / 110); this.yaw += (this.rest.yaw - this.yaw) * k; this.pitch += (this.rest.pitch - this.pitch) * k; this.dirty = true;
      if (Math.abs(this.rest.yaw - this.yaw) + Math.abs(this.rest.pitch - this.pitch) < 0.002) this.springing = false;
    }
    if (!calm.matches && !document.hidden) {
      const down = (v: number, ms: number) => Math.max(0, v - dt / ms), o = this.root;
      this.hop = down(this.hop, 1100); this.shaking = down(this.shaking, 420); this.enter = down(this.enter, 1000);
      const t = 1 - this.hop, e = 1 - this.enter;
      const bob = this.drag ? 0 : Math.sin(now / 850) * 0.05;
      o.position.y += (bob + (this.hop ? Math.sin(Math.PI * t) * 0.45 : 0) + this.enter ** 2 * 1.6 - o.position.y) * Math.min(1, dt / 60);
      o.position.x = this.shaking ? Math.sin(this.shaking * 22) * 0.1 * this.shaking : 0;
      o.rotation.y = (this.hop ? ease(t) * Math.PI * 2 : 0) - this.enter ** 2 * 1.4;
      o.scale.setScalar(this.enter ? 0.55 + 0.45 * back(e) : 1);
      const lift = 1 + o.position.y * 0.25; this.floor.scale.setScalar(lift); (this.floor.material as T.MeshBasicMaterial).opacity = 0.55 / lift ** 2;
      this.dirty = true;
    }
    if (this.arrow.visible) this.drawArrow(now);
    if (this.dirty) this.draw();
    this.emitAnchor();
  }
  /** Nơi mũi tên đang chỉ, tính bằng điểm ảnh trong khung khối. Null khi không có mũi tên. */
  onAnchor: (p: { x: number; y: number } | null) => void = () => {};
  /** Hàng ảnh (từ mép trên khung khối) của đỉnh khối, để bong bóng đậu ngay trên đó. */
  cubeTop(): number {
    const h = this.box.clientHeight; this.cam.updateMatrixWorld();
    const up = new T.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 1).multiplyScalar(2.45);
    return h / 2 + this.toScreen(up).y;
  }
  private anchored = '';
  private aimAt: V | null = null;
  /** Trỏ bong bóng vào một điểm trên khối (toạ độ khối, mặt ngoài ở ±1.5). Null để bỏ. */
  aim(p: V | null) { this.aimAt = p; this.aimMove = null; }
  private aimMove: Move | null = null;
  /** Trỏ bong bóng vào chỗ mũi tên của lượt xoay này sẽ chỉ, khi chưa hiện mũi tên. */
  aimAtMove(m: Move | null) { this.aimMove = m; this.aimAt = null; }
  private emitAnchor() {
    let key = '', p: { x: number; y: number } | null = null, v: T.Vector3 | null = null;
    // mũi tên chỉ đâu thì trỏ đó; chưa có mũi tên thì trỏ vào chỗ được chỉ định, hoặc ô đích đang tô viền tím
    if (this.arrow.visible && this.arrowMove) v = new T.Vector3(...this.around(this.arrowMove, 0, 1.75));
    else if (this.aimAt) v = vec(this.aimAt);
    else if (this.aimMove) v = new T.Vector3(...this.around(this.aimMove, 0, 1.75));
    else if (this.nest.visible) v = this.nest.position.clone().multiply(new T.Vector3(...(this.nest.position.toArray().map((n) => (n ? 1.5 : 1)) as V)));
    if (v) {
      const w = this.box.clientWidth, h = this.box.clientHeight;
      this.root.updateMatrixWorld(); this.root.localToWorld(v); const s = this.toScreen(v);
      p = { x: Math.round(w / 2 + s.x), y: Math.round(h / 2 + s.y) }; key = p.x + ',' + p.y;
    }
    if (key !== this.anchored) { this.anchored = key; this.onAnchor(p); }
  }
  private draw() { // vẽ ngay khi đổi cỡ để khối không chớp trắng
    this.dirty = false;
    const r = this.cam.userData.dist as number;
    this.cam.position.set(Math.sin(this.yaw) * Math.cos(this.pitch) * r, Math.sin(this.pitch) * r, Math.cos(this.yaw) * Math.cos(this.pitch) * r); this.cam.lookAt(0, -0.12, 0);
    this.gl.clear(); this.gl.render(this.under, this.cam); this.gl.render(this.scene, this.cam);
  }
  private buildArrow() {
    const wall = Array.from({ length: 8 }, (_, i) => [0.02, this.look.ink, -0.13 + i * 0.016, 'body', 1]);
    const all = [...[0.1, 0.06, 0.02, -0.02].map((g) => [g, '#0d0630', 0, 'shadow', 0.15]), ...wall, [0.034, this.look.edge, -0.006, 'body', 1], [0, this.look.action, 0, 'body', 1], [0, '#ffffff', 0.004, 'shine', 0.7]] as [number, string, number, Ribbon['kind'], number][];
    for (const [grow, color, up, kind, fade] of all) {
      const g = new T.BufferGeometry(), idx: number[] = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array((RIB + 1) * 6), 3));
      for (let i = 0; i < RIB; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      g.setIndex(idx);
      const mesh = new T.Mesh(g, new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, depthWrite: kind !== 'shadow' })); mesh.frustumCulled = false; mesh.renderOrder = this.ribbons.length;
      this.ribbons.push({ mesh, grow, up, kind, fade }); this.arrow.add(mesh);
    }
    this.root.add(this.arrow); this.arrow.visible = false;
  }
  /** Điểm trên đường vòng quanh lớp. s = 0 là cạnh nằm giữa hai mặt đang nhìn thấy. */
  private around(m: Move, s: number, h: number): V {
    if (m.q === 3) s = -s;
    // các lớp cao thấp khác nhau uốn đồng tâm, nên luôn chồng khít lên nhau
    const flat = 1.36, r = h - flat, c = 0.32, p: V = [0, 0, 0], A = (m.axis + 1) % 3, B = (m.axis + 2) % 3;
    if (s < -c) { p[A] = h; p[B] = flat + s + c; }
    else if (s > c) { p[B] = h; p[A] = flat - (s - c); }
    else { const t = ((s + c) / c) * (Math.PI / 4); p[A] = flat + r * Math.cos(t); p[B] = flat + r * Math.sin(t); }
    p[m.axis] = m.layer === 2 ? 0 : m.layer;
    return p;
  }
  private drawArrow(now: number) {
    const m = this.arrowMove!, LEN = 2.5, HEAD = 0.56, DRAW = 1600, END = 5600;
    // vẽ dần, rồi vừa nhích tới vừa có vệt sáng chạy dọc thân, mờ đi và lặp lại
    const t = (now - this.arrowStart) % (END + 400), after = Math.max(0, t - DRAW), wave = Math.min(1, after / 300) * Math.sin((after / 1000) * Math.PI) ** 2;
    const from = -LEN / 2 + wave * 0.22, tip = from + HEAD + (LEN - HEAD) * hand(Math.min(1, t / DRAW)), alpha = t > END ? 1 - (t - END) / 400 : Math.min(1, t / 200);
    const fat = m.layer === 2 ? 1.8 : 1, ROUND = 0.075 * fat, run = (after % 1000) / 1000, neck = tip - HEAD;
    const top = 1.75 + 0.025 * Math.sin(now / 420); // lơ lửng nhẹ trên mặt khối
    this.ribbons.forEach(({ mesh, grow, up, kind, fade }) => {
      // mỗi lớp là một mũi tên lõi nhỏ được nới đều ra R, nên mọi góc đều tròn như góc ô màu
      const shine = kind === 'shine', dark = kind === 'shadow', h = dark ? 1.505 : top + up, side = dark ? (m.axis === 0 ? 0.09 : -0.09) : 0, R = shine ? 0.045 * fat : ROUND + grow, pos = mesh.geometry.attributes.position as T.BufferAttribute;
      const a = shine ? from + 0.05 + (neck - from) * Math.max(0, run - 0.25) : from + ROUND, c = shine ? from + 0.05 + (neck - from) * run : neck + ROUND, e = shine ? c : tip - ROUND * 1.6;
      const thin = shine ? 0 : 0.1 * fat - ROUND, wide = shine ? 0 : 0.29 * fat - ROUND, k = shine ? 0 : wide / (e - c), lean = (R * k) / Math.hypot(1, k);
      const stem = (s: number) => thin + Math.sqrt(Math.max(0, R * R - Math.max(0, a - s, s - e) ** 2));
      const head = (s: number) => { const t = Math.min(e, Math.max(c, s - lean)); return k * (e - t) + Math.sqrt(Math.max(0, R * R - (s - t) ** 2)); };
      const put = (i: number, s: number, w: number) => { const q = this.around(m, s, h), mid = q[m.axis] + side; q[m.axis] = mid - w; pos.setXYZ(i * 2, ...q); q[m.axis] = mid + w; pos.setXYZ(i * 2 + 1, ...q); };
      const bend = (j: number, n: number) => 1 - Math.cos((j / n) * Math.PI / 2); // dày điểm ở chỗ cong
      let i = 0;
      for (let j = 0; j < 10; j++) put(i++, a - R + R * bend(j, 10), stem(a - R + R * bend(j, 10)));
      for (let j = 0; j <= 14; j++) { const s = a + ((shine ? c : c - R) - a) * (j / 14); put(i++, s, stem(s)); }
      for (let j = 0; j < 10; j++) { const s = shine ? c : c - R + R * bend(j, 10); put(i++, s, shine ? stem(s) : head(s)); }
      for (let j = 0; j < 19; j++) { const s = c + (e - c) * (j / 19); put(i++, s, shine ? stem(s) : head(s)); }
      for (let j = 0; j <= 10; j++) { const s = e + R * Math.sin((j / 10) * Math.PI / 2); put(i++, s, shine ? stem(s) : head(s)); }
      pos.needsUpdate = true; (mesh.material as T.MeshBasicMaterial).opacity = fade * (shine ? (after ? alpha * Math.sin(run * Math.PI) : 0) : alpha);
    });
    this.dirty = true;
  }
  private buildFloor() { // bóng đổ mềm dưới khối, để khối tách khỏi trang giấy
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, k = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    k.addColorStop(0, 'rgba(44,20,112,.95)'); k.addColorStop(0.6, 'rgba(44,20,112,.6)'); k.addColorStop(0.85, 'rgba(44,20,112,.18)'); k.addColorStop(1, 'rgba(44,20,112,0)'); g.fillStyle = k; g.fillRect(0, 0, 128, 128);
    this.floor = new T.Mesh(new T.PlaneGeometry(5, 5), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, opacity: 0.62, depthWrite: false }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.position.y = -1.95; this.under.add(this.floor);
  }
  private buildNest() {
    const mat = new T.MeshBasicMaterial({ color: this.look.action }), L = 1.07, t = 0.055;
    for (let a = 0; a < 3; a++) for (const p of [-1, 1]) for (const q of [-1, 1]) {
      const s = [t, t, t]; s[a] = L + t; const b = new T.Mesh(new T.BoxGeometry(...(s as V)), mat), o = [0, 0, 0]; o[(a + 1) % 3] = (p * L) / 2; o[(a + 2) % 3] = (q * L) / 2; b.position.set(...(o as V)); this.nest.add(b);
    }
    this.root.add(this.nest); this.nest.visible = false;
  }

  // ---- vuốt ----
  private drag: Drag | null = null;
  private toScreen(p: T.Vector3) { const v = p.clone().project(this.cam); return new T.Vector2((v.x * this.box.clientWidth) / 2, (-v.y * this.box.clientHeight) / 2); }
  private bindPointer(el: HTMLCanvasElement) {
    const ray = new T.Raycaster();
    el.addEventListener('pointerdown', (e) => {
      if (this.drag || this.busy || !e.isPrimary) return;
      const r = el.getBoundingClientRect(); ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.cam);
      const d: Drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: this.yaw, pitch: this.pitch };
      const box = new T.Box3(new T.Vector3(-1.5, -1.5, -1.5), new T.Vector3(1.5, 1.5, 1.5)), p = ray.ray.intersectBox(box, new T.Vector3());
      if (p) {
        const a = p.toArray(), k = a.map(Math.abs).indexOf(Math.max(...a.map(Math.abs))), n = new T.Vector3().setComponent(k, Math.sign(a[k]));
        const pos = a.map((v) => Math.max(-1, Math.min(1, Math.round(v)))) as V;
        d.hit = { p, n, c: this.cube.cubies.find((c) => c.pos.every((v, i) => v === pos[i]))! };
      } else d.orbit = true;
      this.drag = d; try { el.setPointerCapture(e.pointerId); } catch { /* con trỏ đã nhả */ }
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag; if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (d.orbit) { this.springing = false; this.yaw = d.yaw - dx * 0.009; this.pitch = Math.max(-1.3, Math.min(1.3, d.pitch + dy * 0.009)); this.dirty = true; return; }
      if (!this.canDrag || !d.hit) return;
      if (!d.move) {
        if (Math.hypot(dx, dy) < 9) return;
        d.x = e.clientX; d.y = e.clientY; // bắt đầu tính từ đây để lớp không giật
        const { p, n, c } = d.hit; let best = 0;
        for (let k = 0; k < 3; k++) {
          if (n.getComponent(k)) continue;
          const t = new T.Vector3().setComponent(k, 1), s = this.toScreen(p.clone().add(t)).sub(this.toScreen(p)), px = s.length(), dir = s.normalize(), along = Math.abs(dir.x * dx + dir.y * dy);
          if (along <= best) continue; best = along;
          const w = new T.Vector3().crossVectors(n, t).toArray(), axis = w.findIndex((v) => Math.abs(v) > 0.5) as 0 | 1 | 2;
          d.move = { axis, layer: c.pos[axis] as -1 | 0 | 1, dir, px, sign: Math.sign(w[axis]), a: 0 };
        }
        if (!d.move) return;
        this.busy = true; this.grab({ axis: d.move.axis, layer: d.move.layer, q: 1 });
      }
      const m = d.move, u = (m.dir.x * dx + m.dir.y * dy) / m.px;
      m.a = Math.max(-1.75, Math.min(1.75, u / 1.5)) * m.sign;
      const r: V = [0, 0, 0]; r[m.axis] = m.a; this.pivot.rotation.set(...r); this.dirty = true;
    });
    const end = async (e: PointerEvent) => {
      const d = this.drag; if (!d || d.id !== e.pointerId) return; this.drag = null;
      if (d.orbit) { if (this.springBack) this.springing = true; return; }
      const m = d.move; if (!m) { if (d.hit && e.type === 'pointerup') this.onTap(d.hit.c); return; }
      const mv: Move = { axis: m.axis, layer: m.layer, q: m.a > 0 ? 1 : 3 };
      const go = e.type === 'pointerup' && Math.abs(m.a) > 0.3 && this.allow(mv), g = this.gen;
      if (!(await this.swing(m.axis, m.a, go ? (mv.q === 1 ? 1 : -1) * Math.PI / 2 : 0, 250 + 600 * Math.abs((go ? Math.PI / 2 : 0) - Math.abs(m.a)))) || g !== this.gen) return;
      if (go) this.commit(mv); else { this.pivot.rotation.set(0, 0, 0); this.place(); }
      this.busy = false; if (go) this.onMove(mv);
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
}
