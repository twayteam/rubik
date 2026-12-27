// Luật khối 3x3. Không phụ thuộc phần 3D.
export type V = [number, number, number];
/** q = số phần tư vòng ngược chiều kim đồng hồ quanh trục dương (1..3). layer 0 là lớp giữa, layer 2 là xoay cả khối. */
export interface Move { axis: 0 | 1 | 2; layer: -1 | 0 | 1 | 2; q: number }
export interface Cubie { home: V; pos: V; basis: [V, V, V] }

export function rotV([x, y, z]: V, axis: number, q: number): V {
  let v: V = [x, y, z];
  for (let i = 0; i < ((q % 4) + 4) % 4; i++) {
    const [a, b, c] = v;
    v = axis === 0 ? [a, 0 - c, b] : axis === 1 ? [c, b, 0 - a] : [0 - b, a, c];
  }
  return v;
}

const FACES: Record<string, [0 | 1 | 2, -1 | 1 | 2, number]> = {
  x: [0, 2, 3], y: [1, 2, 3], z: [2, 2, 3],
  R: [0, 1, 3], L: [0, -1, 1], U: [1, 1, 3], D: [1, -1, 1], F: [2, 1, 3], B: [2, -1, 1],
};
export function parse(alg: string): Move[] {
  return alg.trim().split(/\s+/).filter(Boolean).map((t) => {
    const f = FACES[t[0]];
    if (!f) throw new Error('Bước xoay lạ: ' + t);
    const n = t[1] === '2' ? 2 : t[1] === "'" ? 3 : 1;
    return { axis: f[0], layer: f[1], q: (f[2] * n) % 4 };
  });
}
export const inverse = (m: Move): Move => ({ ...m, q: (4 - m.q) % 4 });
export const invertAll = (ms: Move[]) => [...ms].reverse().map(inverse);
export const same = (a: Move, b: Move) => a.axis === b.axis && a.layer === b.layer && a.q === b.q;

const eq = (a: V, b: V) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const I: [V, V, V] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const isCentre = (c: Cubie) => c.home.filter((n) => n !== 0).length === 1;

export const hits = (m: Move, c: Cubie) => m.layer === 2 || c.pos[m.axis] === m.layer;

export class Cube {
  cubies: Cubie[] = [];
  constructor(setup: Move[] = []) {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++)
      if (x || y || z) this.cubies.push({ home: [x, y, z], pos: [x, y, z], basis: [...I] });
    setup.forEach((m) => this.apply(m));
  }
  apply(m: Move) {
    for (const c of this.cubies) {
      if (!hits(m, c)) continue;
      c.pos = rotV(c.pos, m.axis, m.q);
      c.basis = c.basis.map((b) => rotV(b, m.axis, m.q)) as [V, V, V];
    }
  }
  copy() { const k = new Cube(); k.cubies = this.cubies.map((c) => ({ ...c })); return k; }
  at(home: V) { return this.cubies.find((c) => eq(c.home, home))!; }
  /** Hướng mà mặt ban đầu nhìn về `dir` đang nhìn tới. */
  facing(home: V, dir: V): V {
    const b = this.at(home).basis;
    return [0, 1, 2].map((k) => 0 + dir[0] * b[0][k] + dir[1] * b[1][k] + dir[2] * b[2][k]) as V;
  }
  inPlace(c: Cubie) { return eq(c.pos, c.home) && (isCentre(c) || c.basis.every((b, i) => eq(b, I[i]))); }
  whiteLayerDone() { return this.cubies.filter((c) => c.home[1] === -1).every((c) => this.inPlace(c)); }
  /** Xong cả khối, kể cả khi đang cầm nghiêng sau khi xoay lớp giữa. */
  solved() {
    const g = this.cubies.find((c) => !isCentre(c))!.basis;
    const map = (h: V): V => [0, 1, 2].map((k) => 0 + h[0] * g[0][k] + h[1] * g[1][k] + h[2] * g[2][k]) as V;
    return this.cubies.every((c) => eq(c.pos, map(c.home)) && (isCentre(c) || c.basis.every((b, i) => eq(b, g[i]))));
  }
}

/** Lời giải còn lại. Bé xoay lạc hướng thì tự thêm bước quay về, nên gợi ý luôn đúng. */
export class Path {
  constructor(public rest: Move[]) {}
  did(m: Move) {
    const r = [inverse(m), ...this.rest];
    while (r.length > 1 && r[0].axis === r[1].axis && r[0].layer === r[1].layer) {
      const q = (r[0].q + r[1].q) % 4;
      r.splice(0, 2, ...(q ? [{ ...r[0], q }] : []));
      if (!q) break;
    }
    this.rest = r;
  }
  /** Bước kế tiếp, luôn là một phần tư vòng. */
  next(): Move | undefined { const m = this.rest[0]; return m && (m.q === 2 ? { ...m, q: 1 } : m); }
}
