import { expect, test } from 'vitest';
import { Cube, type Move } from './cube';
import { Guide, chunk, level } from './solve';

test('gợi ý giải xong mọi thế trộn, không bao giờ tụt chặng', () => {
  let s = 11, most = 0, slow = 0; const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
  for (let t = 0; t < 150; t++) {
    const k = new Cube(); for (let i = 0; i < 25; i++) k.apply({ axis: rnd(3), layer: rnd(3) - 1, q: 1 + rnd(3) } as Move);
    let n = 0, lv = level(k), rounds = 0;
    while (!k.solved() && rounds++ < 60) { const t0 = performance.now(), ms = chunk(k); slow = Math.max(slow, performance.now() - t0); expect(ms.length).toBeGreaterThan(0); ms.forEach((m) => k.apply(m)); n += ms.length; expect(level(k)).toBeGreaterThanOrEqual(lv); lv = level(k); }
    expect(k.solved()).toBe(true); most = Math.max(most, n);
  }
  console.log('nhiều nhất', most, 'lượt; gợi ý chậm nhất', Math.round(slow), 'ms');
}, 60000);
test('bấm theo Gợi ý từng lượt một luôn tới đích', () => {
  let s = 3; const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n, all: number[] = [];
  for (let t = 0; t < 40; t++) {
    const k = new Cube(); for (let i = 0; i < 16; i++) k.apply({ axis: rnd(3), layer: rnd(2) ? 1 : -1, q: 1 + 2 * rnd(2) } as Move);
    const g = new Guide(() => k); let n = 0; while (!k.solved() && n < 1500) { const m = g.next()!; k.apply(m); g.did(m); n++; }
    expect(k.solved(), 'khối ' + t).toBe(true); all.push(n);
  }
  expect(Math.max(...all)).toBeLessThan(320);
}, 60000);

test('gợi ý không bao giờ bảo xoay rồi xoay ngược lại ngay', () => {
  let s = 5; const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n; let pairs = 0, worst = 0;
  for (let t = 0; t < 80; t++) {
    const k = new Cube(); let last = -1;
    for (let i = 0; i < 16; i++) { let axis = rnd(3); if (axis === last) axis = (axis + 1) % 3; last = axis; k.apply({ axis, layer: rnd(2) ? 1 : -1, q: rnd(2) ? 1 : 3 } as Move); }
    const g = new Guide(() => k); let prev: Move | null = null, n = 0;
    while (!k.solved() && n < 1500) {
      const m = g.next()!; if (prev && prev.axis === m.axis && prev.layer === m.layer && (prev.q + m.q) % 4 === 0) pairs++;
      prev = m; k.apply(m); g.did(m); n++;
    }
    expect(k.solved()).toBe(true); worst = Math.max(worst, n);
  }
  expect(pairs).toBe(0); expect(worst).toBeLessThan(320);
}, 120000);
