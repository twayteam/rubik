import { Cube, Path, isCentre, parse, type Cubie, type Move, type V } from './cube';
// Cách giải theo từng tầng cho người mới. Mặt trắng ở dưới. Dùng cho bài học và cho nút Gợi ý ở mọi thế.
export const FOUR = parse("R U R' U'");
export const RIGHT = parse("U R U' R' U' F' U F");
export const LEFT = parse("U' L' U L U F U' F'");
export const CROSS = parse("F R U R' U' F'");
export const EDGES = parse("R U R' U R U U R' U");
export const CORNERS = parse("U R U' L' U R' U' L");
export const SPIN = parse("R' D' R D");
export const times = (n: number, a: Move[] = FOUR): Move[] => Array.from({ length: n }, () => a).flat();

const eq = (a: V, b: V) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const DOWN: V = [0, -1, 0], UP: V = [0, 1, 0];
/** Màu đang quay về hướng `dir`, ghi bằng mặt gốc của màu đó. */
const colour = (c: Cubie, dir: V): V => c.basis.map((b) => 0 + dir[0] * b[0] + dir[1] * b[1] + dir[2] * b[2]) as V;
const sides = (p: V): V[] => [0, 1, 2].filter((i) => p[i]).map((i) => [0, 1, 2].map((k) => (k === i ? p[i] : 0)) as V);
const at = (k: Cube, p: V) => k.cubies.find((c) => eq(c.pos, p))!;
const fits = (k: Cube, p: V) => { const c = at(k, p); return sides(p).every((d) => eq(colour(c, d), at(k, d).home)); };
const placed = (k: Cube, p: V) => { const c = at(k, p); return sides(p).every((d) => { const h = at(k, d).home; return h.some((n, i) => n && n === c.home[i]); }); };
const spin4 = (p: V): V[] => { const o = [p]; for (let i = 0; i < 3; i++) { const [x, y, z] = o[i]; o.push([z, y, 0 - x]); } return o; };
const DE = spin4([0, -1, 1]), DC = spin4([1, -1, 1]), ME = spin4([1, 0, 1]), UE = spin4([0, 1, 1]), UC = spin4([1, 1, 1]);
const count = (k: Cube, ps: V[], f: (k: Cube, p: V) => boolean) => ps.filter((p) => f(k, p)).length;
const yellow = (k: Cube, p: V) => eq(colour(at(k, p), UP), UP);

/** Số chặng đã xong (1..8), không phụ thuộc đang cầm khối quay hướng nào, miễn trắng ở dưới. */
export function level(k: Cube): number {
  if (k.solved()) return 8;
  if (!eq(at(k, DOWN).home, DOWN) || count(k, DE, fits) < 4) return 1;
  if (count(k, DC, fits) < 4) return 2;
  if (count(k, ME, fits) < 4) return 3;
  if (count(k, UE, yellow) < 4) return 4;
  if (count(k, UE, fits) < 4) return 5;
  return count(k, UC, placed) < 4 ? 6 : 7;
}
/** Cánh hoa: cạnh trắng nằm quanh tâm vàng, trắng ngửa lên. */
const petal = (k: Cube, p: V) => eq(colour(at(k, p), UP), DOWN);
export const flower = (k: Cube) => count(k, UE, petal) + count(k, DE, fits);

/** Gộp các lượt liền nhau trên cùng một lớp. */
export function tidy(ms: Move[]): Move[] {
  const o: Move[] = [];
  for (const m of ms) {
    const l = o[o.length - 1];
    if (l && l.axis === m.axis && l.layer === m.layer) { const q = (l.q + m.q) % 4; o.pop(); if (q) o.push({ ...m, q }); } else o.push(m);
  }
  return o;
}
const len = (ms: Move[]) => ms.reduce((n, m) => n + (m.q === 2 ? 2 : 1), 0);
const TURN: Move[][] = ['', 'y', "y'", 'y2'].map(parse), TOP: Move[][] = ['', 'U', "U'", 'U2'].map(parse);
const run = (k: Cube, ms: Move[]) => { const c = k.copy(); ms.forEach((m) => c.apply(m)); return c; };

/** Cách ngắn nhất dạng (quay khối, xoay mặt trên, chuỗi) lặp tối đa `deep` lần để đạt đích. */
function find(k: Cube, turns: Move[][], tops: Move[][], algs: Move[][], good: (k: Cube) => boolean, deep: number): Move[] | undefined {
  let edge: { k: Cube; ms: Move[] }[] = [{ k, ms: [] }];
  for (let d = 0; d < deep; d++) {
    const next: typeof edge = []; let best: Move[] | undefined;
    for (const e of edge) for (const y of turns) { const a = run(e.k, y); for (const u of tops) { const b = run(a, u); for (const g of algs) {
      const c = run(b, g), ms = tidy([...e.ms, ...y, ...u, ...g]);
      if (good(c)) { if (!best || len(ms) < len(best)) best = ms; } else if (g.length && d + 1 < deep) next.push({ k: c, ms });
    } } }
    if (best) return best; edge = next;
  }
}

const PETAL = ['U', "U'", 'R', "R'", 'F', "F'", 'L', "L'", 'y', "y'"].map((t) => parse(t)[0]);
/** Tìm đường ngắn nhất để có thêm một cánh hoa, không làm rơi cánh nào. */
function lift(k: Cube): Move[] {
  const small = (c: Cube) => { const s = new Cube(); s.cubies = c.cubies.filter((x) => x.home[1] === -1 && x.home.filter((n) => n).length === 2 || isCentre(x)).map((x) => ({ ...x })); return s; };
  const score = (s: Cube) => s.cubies.filter((c) => !isCentre(c)).filter((c) => (c.pos[1] === 1 && eq(colour(c, UP), DOWN)) || (c.pos[1] === -1 && fits(s, c.pos))).length;
  const key = (s: Cube) => s.cubies.map((c) => c.pos.join('') + (isCentre(c) ? '' : colour(c, sides(c.pos)[0]).join(''))).join('|');
  const start = small(k), had = score(start), seen = new Set([key(start)]); let edge: { s: Cube; ms: Move[] }[] = [{ s: start, ms: [] }];
  while (edge.length) {
    const next: typeof edge = [];
    for (const e of edge) for (const m of PETAL) {
      const s = run(e.s, [m]), id = key(s); if (seen.has(id)) continue; seen.add(id);
      const ms = [...e.ms, m]; if (score(s) > had) return ms; next.push({ s, ms });
    }
    edge = next;
  }
  return [];
}

/** Đoạn kế tiếp nên làm từ một thế bất kỳ. Lặp lại tới khi xong khối. */
export function chunk(k: Cube): Move[] {
  if (k.solved()) return [];
  if (!eq(at(k, DOWN).home, DOWN)) for (const t of ['x', "x'", 'z', "z'", 'x2']) { const ms = parse(t); if (eq(at(run(k, ms), DOWN).home, DOWN)) return ms; }
  const lv = level(k);
  if (lv === 1) {
    if (flower(k) < 4) return lift(k);
    const n = count(k, DE, fits); return find(k, TURN, TOP, [parse('F2')], (c) => count(c, DE, fits) > n && flower(c) === 4, 1)!;
  }
  if (lv === 2) {
    const n = count(k, DC, fits);
    return find(k, TURN, TOP, [1, 3, 5].map((i) => times(i)), (c) => level(c) >= 2 && count(c, DC, fits) > n, 1)
      ?? find(k, TURN, [[]], [[]], (c) => !fits(c, [1, -1, 1]) && at(c, [1, -1, 1]).home[1] === -1, 1)!.concat(FOUR);
  }
  if (lv === 3) {
    const n = count(k, ME, fits);
    return find(k, TURN, TOP, [RIGHT, LEFT], (c) => level(c) >= 3 && count(c, ME, fits) > n, 1)
      ?? find(k, TURN, [[]], [[]], (c) => !fits(c, [1, 0, 1]) && at(c, [1, 0, 1]).home[1] === 0, 1)!.concat(RIGHT);
  }
  if (lv === 4) return find(k, TURN, [[]], [CROSS], (c) => level(c) >= 5, 3)!;
  if (lv === 5) return find(k, TURN, TOP, [[], EDGES], (c) => level(c) >= 6, 3)!;
  if (lv === 6) return find(k, TURN, [[]], [CORNERS], (c) => level(c) >= 7, 3)!;
  const c = k.copy(), ms: Move[] = [], go = (a: Move[]) => { a.forEach((m) => c.apply(m)); ms.push(...a); };
  for (let i = 0; i < 4; i++) { while (!yellow(c, [1, 1, 1])) go(times(2, SPIN)); go(parse('U')); }
  return tidy(ms);
}
/** Tách mỗi nửa vòng thành hai lượt một phần tư. */
export const quarters = (ms: Move[]) => ms.flatMap((m) => (m.q === 2 ? [{ ...m, q: 1 }, { ...m, q: 1 }] : [m]));

/** Điểm tiến độ, chỉ tăng khi có thêm phần đã xong. */
export function progress(k: Cube): number {
  const lv = level(k), f = flower(k);
  return lv * 10 + (lv === 1 ? (f < 4 ? f : 4 + count(k, DE, fits)) : lv === 2 ? count(k, DC, fits) : lv === 3 ? count(k, ME, fits) : 0);
}
/** Gợi ý sống: tính lại mỗi khi có tiến bộ, còn đang dở một chuỗi thì nhớ đường đi tiếp. */
export class Guide {
  best = 0; private path = new Path([]); private size = 0;
  constructor(private cube: () => Cube) { this.plan(); }
  /** Lập cả lời giải từ chỗ này đến khi xong, nối các đoạn rồi gộp, để không đoạn nào kết thúc bằng nước mà đoạn sau xoay ngược lại. */
  private plan() {
    this.best = progress(this.cube());
    let all: Move[] = [], k = this.cube();
    for (let i = 0; i < 80 && !k.solved(); i++) {
      const more = chunk(k); if (!more.length) break;
      all = tidy([...all, ...more]); k = run(this.cube(), all);
    }
    this.path = new Path(all); this.size = all.length;
  }
  /** Gọi sau mỗi lượt xoay. Trả true khi vừa tiến thêm một phần. */
  did(m: Move): boolean {
    const had = len(this.path.rest); this.path.did(m); const p = progress(this.cube()), n = len(this.path.rest);
    // đi đúng gợi ý thì giữ nguyên đường, chỉ ghi nhận tiến bộ; lạc hướng hoặc hết đường thì lập lại
    if (n < had && n > 0) { const up = p > this.best; if (up) this.best = p; return up; }
    const strayed = n > had && p === this.best, lost = n > this.size + 12 && this.best < 70;
    if (p <= this.best && n && !strayed && !lost) return false;
    const up = p > this.best; this.plan(); return up;
  }
  next() { return this.path.next(); }
}
