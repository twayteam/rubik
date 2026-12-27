import { expect, test } from 'vitest';
import { Cube, Path, inverse, invertAll, parse, type Move } from './cube';
import { HOME, setup } from './lesson';
import { times } from './solve';
const CASES = [{ dir: [1, 0, 0], n: 1 }, { dir: [0, 1, 0], n: 3 }, { dir: [0, 0, 1], n: 5 }];

test('mỗi mặt xoay 4 lần thì về như cũ, và xoay ngược thì huỷ', () => {
  for (const f of 'RLUDFB') { expect(new Cube(parse(`${f} ${f} ${f} ${f}`)).solved()).toBe(true); expect(new Cube(parse(`${f} ${f}'`)).solved()).toBe(true); expect(new Cube(parse(f)).solved()).toBe(false); }
});
test('bậc của các chuỗi quen thuộc đúng như khối thật', () => {
  const order = (a: string) => { const c = new Cube(); let n = 0; do { parse(a).forEach((m) => c.apply(m)); n++; } while (!c.solved()); return n; };
  expect(order("R U R' U'")).toBe(6); expect(order('R U')).toBe(105); expect(order("U R U' L' U R' U' L")).toBe(3); expect(order("F R U R' U' F'")).toBe(6);
});
test('xoay cả ba lớp cùng chiều vẫn là khối đã xong', () => {
  expect(new Cube([-1, 0, 1].map((layer) => ({ axis: 1, layer, q: 1 }) as Move)).solved()).toBe(true);
  expect(new Cube([{ axis: 0, layer: 0, q: 1 }]).solved()).toBe(false);
});
test('ba thế của góc trắng: đúng hướng, đúng số lần lặp, không xong sớm hơn', () => {
  for (const c of CASES) {
    const k = new Cube(setup(c.n));
    expect(k.at(HOME).pos).toEqual([1, 1, 1]);
    expect(k.facing(HOME, [0, -1, 0])).toEqual(c.dir);
    for (let i = 1; i <= c.n; i++) { times(1).forEach((m) => k.apply(m)); expect(k.whiteLayerDone()).toBe(i === c.n); }
  }
});
test('góc kẹt ở dưới: 4 bước một lần đưa góc lên trên', () => {
  for (const n of [2, 4]) { const k = new Cube(setup(n)); expect(k.at(HOME).pos).toEqual(HOME); times(1).forEach((m) => k.apply(m)); expect(k.at(HOME).pos).toEqual([1, 1, 1]); }
});
test('gợi ý luôn đưa về đích dù bé xoay lung tung', () => {
  let s = 7; const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
  for (let t = 0; t < 200; t++) {
    const k = new Cube(setup(3)), p = new Path(times(3));
    for (let i = 0; i < rnd(15); i++) { const m = { axis: rnd(3), layer: rnd(2) ? 1 : -1, q: 1 + rnd(3) } as Move; k.apply(m); p.did(m); }
    let left = 200; for (let m = p.next(); m && left--; m = p.next()) { k.apply(m); p.did(m); }
    expect(k.solved()).toBe(true);
  }
});
test('đảo ngược chuỗi', () => { const a = parse("R U2 F' L D B2"); expect(new Cube([...a, ...invertAll(a)]).solved()).toBe(true); expect(inverse(a[1]).q).toBe(2); });
