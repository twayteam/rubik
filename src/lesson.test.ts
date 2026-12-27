import { expect, test } from 'vitest';
import { Cube, type Move } from './cube';
import { LESSONS, STAGES, bloom, info, key, reached, type Case } from './lesson';
import { Guide, flower, level } from './solve';
const after = (c: Case) => { const k = new Cube(c.setup); c.moves.forEach((m) => k.apply(m)); return k; };
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
test('mọi thế mẫu trong bài đều xong đúng chặng, hạt đếm khớp số bước, bước nào cũng có lời', () => {
  for (const [n, L] of Object.entries(LESSONS)) {
    const all = [...L.follow, ...(+n === 1 ? [bloom] : []), ...L.tries.map((f) => f()).filter((c) => c.moves.length)];
    for (const c of all) { expect(level(new Cube(c.setup)), 'chưa xong từ đầu').toBeLessThan(+n + 1); expect(sum(c.groups)).toBe(c.moves.length); if (c !== LESSONS[1].follow[0]) expect(reached(+n, after(c)), `chặng ${+n + 1}`).toBe(true); }
    for (const c of [...all, ...L.real.flatMap((p) => p.picks)]) { expect(sum(c.groups)).toBe(c.moves.length); c.moves.forEach((m) => expect(info(key(m)), key(m)).toBeTruthy()); }
  }
  expect(flower(after(LESSONS[1].follow[0]))).toBe(4);
});
test('khối thật: mỗi hình chọn ở chặng 4 đến 7 bắt đầu đúng chặng và không làm hỏng phần đã xong', () => {
  for (const n of [3, 4, 5, 6]) for (const c of LESSONS[n].real[0].picks) { expect(level(new Cube(c.setup)), c.id).toBe(n); expect(level(after(c)), c.id).toBeGreaterThanOrEqual(n); }
  for (const c of LESSONS[1].real[0].picks) expect(flower(after(c)), c.id).toBe(4);
});
test('tự làm: theo gợi ý từ đầu hoặc sau khi xoay lạc đều xong chặng', () => {
  let s = 5; const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
  for (const [n, L] of Object.entries(LESSONS)) for (let t = 0; t < 12; t++) {
    const k = new Cube(L.tries[t % L.tries.length]().setup), g = new Guide(() => k); let left = 260;
    const go = (m: Move) => { k.apply(m); g.did(m); };
    if (t > 1) for (let i = 0; i < t && !reached(+n, k); i++) go({ axis: rnd(3), layer: rnd(2) ? 1 : -1, q: 1 + 2 * rnd(2) } as Move);
    while (!reached(+n, k) && left--) go(g.next()!);
    expect(reached(+n, k), `chặng ${+n + 1} lần ${t}`).toBe(true);
  }
});

test('hình minh hoạ từng chặng chỉ tô đúng những mảnh đã xong ở cuối chặng', () => {
  const dirs: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  // số mảnh màu được tô: 6 tâm; +4 cạnh trắng; +4 góc trắng; +4 cạnh giữa; +4 mặt vàng của cạnh; +4 mặt bên của cạnh vàng; 4 góc vàng; xong
  const want = [6, 14, 26, 34, 38, 42, 54, 54];
  STAGES.forEach((s, i) => {
    const k = new Cube(s.setup ?? []);
    const shown = k.cubies.reduce((n, c) => n + dirs.filter((d) => d.every((v, j) => !v || c.home[j] === v) && s.show(c.home, d)).length, 0);
    expect(shown, s.name).toBe(want[i]);
    expect(level(k), s.name).toBe(i === 7 || i < 6 ? 8 : 7);
  });
});
