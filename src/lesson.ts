import { invertAll, parse, type Cube, type Move, type V } from './cube';
import { CORNERS, CROSS, EDGES, FOUR, LEFT, RIGHT, SPIN, level, quarters, times } from './solve';
// Nội dung 8 chặng. Từ chặng 2 trở đi mặt trắng luôn ở dưới, mặt vàng ở trên.
export type Arrow = 'up' | 'down' | 'left' | 'right' | 'cw' | 'ccw';
const SAY: Record<string, { text: string; short: string; icon: Arrow; lit: string }> = {
  '0,1,3': { text: 'Mặt phải đi lên', short: 'Phải lên', icon: 'up', lit: 'R' },
  '0,1,1': { text: 'Mặt phải đi xuống', short: 'Phải xuống', icon: 'down', lit: 'R' },
  '1,1,3': { text: 'Mặt trên sang trái', short: 'Trên sang trái', icon: 'left', lit: 'U' },
  '1,1,1': { text: 'Mặt trên sang phải', short: 'Trên sang phải', icon: 'right', lit: 'U' },
  '2,1,3': { text: 'Mặt trước xoay sang phải', short: 'Trước xoay phải', icon: 'cw', lit: 'F' },
  '2,1,1': { text: 'Mặt trước xoay sang trái', short: 'Trước xoay trái', icon: 'ccw', lit: 'F' },
  '0,-1,3': { text: 'Mặt trái đi lên', short: 'Trái lên', icon: 'up', lit: 'L' },
  '0,-1,1': { text: 'Mặt trái đi xuống', short: 'Trái xuống', icon: 'down', lit: 'L' },
  '1,-1,3': { text: 'Mặt dưới sang trái', short: 'Dưới sang trái', icon: 'left', lit: 'D' },
  '1,-1,1': { text: 'Mặt dưới sang phải', short: 'Dưới sang phải', icon: 'right', lit: 'D' },
  '1,2,3': { text: 'Xoay cả khối sang trái', short: 'Cả khối sang trái', icon: 'left', lit: 'A' },
  '1,2,1': { text: 'Xoay cả khối sang phải', short: 'Cả khối sang phải', icon: 'right', lit: 'A' },
  '0,2,3': { text: 'Lật cả khối lên', short: 'Lật khối lên', icon: 'up', lit: 'A' },
  '0,2,1': { text: 'Lật cả khối xuống', short: 'Lật khối xuống', icon: 'down', lit: 'A' },
  '2,2,3': { text: 'Nghiêng cả khối sang phải', short: 'Nghiêng phải', icon: 'cw', lit: 'A' },
  '2,2,1': { text: 'Nghiêng cả khối sang trái', short: 'Nghiêng trái', icon: 'ccw', lit: 'A' },
};
export const key = (m: Move) => `${m.axis},${m.layer},${m.q}`;
export const info = (k: string) => SAY[k];
export const say = (m: Move) => SAY[key(m)]?.text ?? 'Xoay theo mũi tên';
/** Các nút cần cho một chuỗi: mỗi lớp có đủ hai chiều. */
export function keysOf(ms: Move[]): string[] { const on = new Set(ms.map((m) => `${m.axis},${m.layer}`)); return Object.keys(SAY).filter((k) => on.has(k.slice(0, k.lastIndexOf(',')))); }

/** Một thế khối cùng cách làm. `groups` chia hạt đếm thành cụm dễ nhớ. */
export interface Case { moves: Move[]; groups: number[]; setup: Move[]; nest?: V; hello?: string; notes?: Record<number, string> }
export interface Pick extends Case { id: string; label: string }
export interface Phase { prep: string; note: string; ask: string; top?: boolean; picks: Pick[]; done: string }
export interface Lesson { goal: string; watch: string; won: string; follow: Case[]; between: string; followed: string; solo: string; tries: (() => Case)[]; soloWon: string; keys: string[]; real: Phase[]; realWon: string }

const kase = (moves: Move[], groups: number[], more: Partial<Case> = {}): Case => { const ms = quarters(moves); return { moves: ms, groups, setup: invertAll(ms), ...more }; };
const again = (n: number, k: number) => Array.from({ length: n }, () => k);
export const HOME: V = [1, -1, 1];
export const setup = (n: number): Move[] => invertAll(times(n));
const ORD = ['', 'Lần thứ hai. ', 'Lần thứ ba. ', 'Lần thứ tư. ', 'Lần thứ năm. '];
/** Lời nhắc ở đầu mỗi lần lặp thứ hai trở đi của một chuỗi 4 bước. */
const reps = (n: number, from = 0): Record<number, string> => Object.fromEntries(Array.from({ length: n - 1 }, (_, i) => [from + 4 * (i + 1), ORD[i + 1]]));
const corner = (n: number) => kase(times(n), again(n, 4), { nest: HOME, notes: reps(n) });
const right = kase(RIGHT, [4, 4], { nest: [1, 0, 1] }), left = kase(LEFT, [4, 4], { nest: [-1, 0, 1] });
const line = kase(CROSS, [1, 4, 1], { hello: 'Biến vạch vàng thành dấu cộng vàng. ' }), ell = kase(times(2, CROSS), [1, 4, 1, 1, 4, 1], { notes: { 6: 'Lần thứ hai. ' } });
const dot = kase([...CROSS, ...parse('U2'), ...CROSS, ...CROSS], [1, 4, 1, 2, 1, 4, 1, 1, 4, 1]);
const two = kase(EDGES, [4, 5], { hello: 'Có cạnh đang sai màu so với tâm bên cạnh. Đổi chỗ để cả 4 cạnh khớp. ' }), three = kase(CORNERS, [4, 4], { hello: 'Đổi chỗ các góc vàng. Góc phía trước bên phải đứng yên. ' });
const spin = (a: number, b: number) => kase([...times(a, SPIN), ...parse('U'), ...times(b, SPIN), ...parse("U'")], [...again(a, 4), 1, ...again(b, 4), 1], { hello: 'Xoay từng góc cho vàng lên trên. Khối sẽ rối một lúc rồi tự về. ', notes: { ...reps(a), ...reps(b, a * 4 + 1), [a * 4]: 'Góc này xong. ', [a * 4 + 1]: 'Góc tiếp theo. ' } });
const DOWN4 = parse('F2 y F2 y F2 y F2');
const petals = kase([...parse("R L' F2")], [1, 1, 2], { hello: 'Xếp cạnh trắng quanh tâm vàng thành bông hoa. ' }); petals.setup = invertAll([...petals.moves, ...DOWN4]);
const land = kase([...parse('U'), ...DOWN4], [1, 2, 1, 2, 1, 2, 1, 2], { hello: 'Giờ đưa từng cánh xuống mặt trắng. Màu cạnh phải trùng với tâm. ', notes: { 3: 'Xong một cánh, sang cánh tiếp theo. ', 6: 'Xong một cánh, sang cánh tiếp theo. ', 9: 'Xong một cánh, sang cánh tiếp theo. ' } });
export const bloom = kase([...parse('R U'), ...DOWN4], [1, 1, 2, 1, 2, 1, 2, 1, 2], { notes: { 1: 'Đủ 4 cánh hoa rồi. ', 2: 'Màu cạnh trùng với tâm. ' } });

/** Trộn nhẹ để bé tự làm dấu cộng; lời giải tính bằng bộ gợi ý. */
function mix(): Case { const f = ['R', "R'", 'U', 'F', "F'", 'L', "L'", 'U2']; return kase([], [], { setup: Array.from({ length: 7 }, () => parse(f[Math.floor(Math.random() * f.length)])[0]) }); }
const pick = (id: string, label: string, c: Case, more: Partial<Pick> = {}): Pick => ({ id, label, ...c, ...more });
const lifts = (id: string, label: string, alg: string, notes?: Record<number, string>) => { const c = kase(parse(alg), [quarters(parse(alg)).length], { notes }); return pick(id, label, c, { setup: invertAll([...c.moves, ...DOWN4]) }); };
const RAISE = 'Nếu ô bên phải ở mặt trên đã có cánh, xoay mặt trên cho trống. ', FRONT = 'Nếu ô phía trước ở mặt trên đã có cánh, xoay mặt trên cho trống. ';

export const LESSONS: Record<number, Lesson> = {
  1: {
    goal: '4 cạnh trắng nằm ở mặt dưới, mỗi cạnh khớp màu với tâm bên cạnh.',
    watch: 'Xếp 4 cạnh trắng quanh tâm vàng như bông hoa, rồi đưa xuống dưới.', won: 'Bông hoa đã thành dấu cộng trắng ở mặt dưới.',
    follow: [petals, land], between: 'Đủ 4 cánh hoa rồi!', followed: 'Xong dấu cộng trắng! Mỗi cánh xuống khi màu cạnh trùng với tâm.',
    solo: 'Xếp bông hoa trắng quanh tâm vàng trước nhé.', tries: [mix], soloWon: 'Bạn tự làm được dấu cộng trắng rồi!', keys: keysOf(parse('R U F L y')),
    real: [
      { prep: 'Cầm khối thật lên. Tâm vàng ở trên.', note: 'Tìm một cạnh trắng chưa nằm quanh tâm vàng, rồi xoay cả khối để thấy nó ở phía trước.', ask: 'Cạnh trắng của bạn nằm ở đâu?', done: 'Đủ 4 cánh hoa', picks: [
        lifts('phai', 'Giữa, bên phải', 'R', { 0: RAISE }), lifts('trai', 'Giữa, bên trái', "L'", { 0: 'Nếu ô bên trái ở mặt trên đã có cánh, xoay mặt trên cho trống. ' }),
        lifts('duoi', 'Dưới, trắng ở phía trước', "F' R", { 0: FRONT, 1: RAISE }), lifts('tren', 'Trên, trắng ở phía trước', 'F R', { 1: RAISE }), lifts('day', 'Trắng ở mặt đáy', 'F2', { 0: FRONT })] },
      { prep: 'Giờ đưa từng cánh hoa xuống mặt trắng.', note: 'Xoay mặt trên đến khi màu ở phía trước của cánh trùng với tâm phía trước.', ask: 'Khối của bạn đang thế nào?', done: 'Đủ dấu cộng trắng', picks: [
        pick('xuong', 'Cánh trùng màu với tâm', kase(parse('F2'), [2]))] },
    ], realWon: 'Khối thật của bạn đã có dấu cộng trắng!',
  },
  2: {
    goal: 'cả tầng trắng xong, gồm 4 góc trắng ở mặt dưới, màu hai bên khớp với tâm.',
    watch: 'Góc trắng cần xuống ô viền tím.', won: 'Góc trắng vào chỗ rồi. Chỉ cần 4 bước.',
    follow: [{ ...corner(1), hello: 'Đưa góc trắng xuống ô viền tím. ' }, { ...corner(3), hello: 'Làm 4 bước này 3 lần. ' }], between: 'Đúng rồi! Lần này mặt trắng của góc ngửa lên trên.', followed: 'Xong! 4 bước, lặp lại 3 lần.',
    solo: 'Đưa góc trắng xuống ô viền tím nhé.', tries: [() => corner(1), () => corner(3)], soloWon: 'Bạn tự đưa góc trắng vào chỗ rồi!', keys: keysOf(FOUR),
    real: [{ prep: 'Cầm khối thật lên. Mặt trắng ở dưới.', note: 'Khối cần có sẵn dấu cộng trắng. Xoay lớp trên để góc trắng nằm ngay trên chỗ của nó, ở phía trước bên phải.', ask: 'Góc của bạn giống hình nào?', done: 'Đủ 4 góc trắng', picks: [
      pick('right', 'Trắng ở bên phải', corner(1)), pick('top', 'Trắng ở trên', corner(3)), pick('front', 'Trắng ở phía trước', corner(5)), pick('stuck', 'Trắng kẹt ở dưới', corner(1), { setup: setup(2) })] }],
    realWon: 'Bạn xếp xong cả tầng trắng trên khối thật!',
  },
  3: {
    goal: 'hai tầng dưới xong. Chỉ còn tầng trên.',
    watch: 'Cạnh ở trên cần xuống ô viền tím.', won: 'Cạnh vào chỗ rồi. 4 bước, rồi thêm 4 bước.',
    follow: [{ ...right, hello: 'Cạnh ở trên đã trùng màu với tâm. Đưa nó xuống ô viền tím bên phải. ' }, { ...left, hello: 'Lần này sang bên trái. ' }], between: 'Đúng rồi! Giờ đưa cạnh sang bên trái.', followed: 'Giỏi quá! Hai bên làm giống nhau, chỉ đổi chiều.',
    solo: 'Đưa cạnh xuống ô viền tím nhé.', tries: [() => right, () => left], soloWon: 'Bạn tự đưa cạnh vào tầng giữa rồi!', keys: [],
    real: [{ prep: 'Mặt trắng ở dưới. Tìm một cạnh ở trên không có màu vàng.', note: 'Xoay mặt trên để màu phía trước của cạnh trùng với tâm phía trước.', ask: 'Cạnh cần đi về bên nào?', done: 'Đủ 4 cạnh giữa', picks: [
      pick('phai', 'Sang phải', right), pick('trai', 'Sang trái', left), pick('ket', 'Cạnh kẹt sai ở bên phải', right, { setup: invertAll([...RIGHT, ...parse('U2'), ...LEFT]) })] }],
    realWon: 'Hai tầng dưới trên khối thật đã xong!',
  },
  4: {
    goal: 'mặt trên có dấu cộng vàng.',
    watch: 'Biến vạch vàng thành dấu cộng vàng.', won: 'Có dấu cộng vàng rồi! 4 bước ở giữa là 4 bước bạn đã biết.',
    follow: [line, { ...ell, hello: 'Hình chữ L: làm 6 bước này 2 lần. ' }], between: 'Đúng rồi! Giờ thử từ hình chữ L.', followed: 'Xong! Vạch làm 1 lần, chữ L làm 2 lần.',
    solo: 'Làm dấu cộng vàng ở mặt trên nhé.', tries: [() => line, () => ell], soloWon: 'Bạn tự làm được dấu cộng vàng rồi!', keys: keysOf(CROSS),
    real: [{ prep: 'Mặt trắng ở dưới. Nhìn các cạnh vàng ở mặt trên.', note: 'Chỉ nhìn 4 cạnh quanh tâm vàng, chưa cần để ý các góc.', ask: 'Cầm khối cho giống một hình nhé.', top: true, done: 'Có dấu cộng vàng', picks: [
      pick('cham', 'Chỉ có tâm vàng', line, { setup: dot.setup }), pick('l', 'Chữ L ở phía sau bên trái', ell), pick('vach', 'Vạch nằm ngang', line)] }],
    realWon: 'Khối thật của bạn đã có dấu cộng vàng!',
  },
  5: {
    goal: 'màu bên của 4 cạnh vàng khớp với tâm bên cạnh. Góc vàng chưa đúng chỗ cũng không sao.',
    watch: 'Đổi chỗ các cạnh vàng cho khớp màu bốn mặt bên.', won: 'Bốn cạnh vàng khớp màu rồi.',
    follow: [two], between: '', followed: 'Đúng rồi! 4 bước, rồi thêm 5 bước.',
    solo: 'Làm cho 4 cạnh vàng khớp màu mặt bên nhé.', tries: [() => two], soloWon: 'Bạn tự xếp khớp 4 cạnh vàng rồi!', keys: keysOf(EDGES),
    real: [{ prep: 'Mặt trắng ở dưới. Nhìn màu bên của 4 cạnh vàng.', note: 'Xoay mặt trên đến khi có ít nhất 2 cạnh trùng màu với tâm bên dưới nó.', ask: 'Cầm khối cho giống một hình nhé.', done: 'Cả 4 cạnh đều khớp', picks: [
      pick('ke', 'Khớp ở bên phải và phía sau', two), pick('doi', 'Khớp ở hai mặt đối diện', two, { setup: invertAll([...EDGES, ...parse('U2'), ...EDGES, ...parse('U')]) })] }],
    realWon: 'Bốn cạnh vàng trên khối thật đã khớp!',
  },
  6: {
    goal: '4 góc vàng đã về đúng chỗ, dù có góc còn xoay sai.',
    watch: 'Đổi chỗ 3 góc vàng. Góc phía trước bên phải đứng yên.', won: 'Cả 4 góc về đúng chỗ. Góc còn xoay sai cũng không sao.',
    follow: [three], between: '', followed: 'Đúng rồi! 4 bước, rồi thêm 4 bước.',
    solo: 'Đưa 4 góc vàng về đúng chỗ nhé.', tries: [() => three], soloWon: 'Bạn tự đưa 4 góc về chỗ rồi!', keys: keysOf(CORNERS),
    real: [{ prep: 'Mặt trắng ở dưới. Tìm góc vàng đã đúng chỗ.', note: 'Góc đúng chỗ có 3 màu giống 3 tâm quanh nó, dù còn xoay sai.', ask: 'Cầm khối cho giống một hình nhé.', done: 'Cả 4 góc đúng chỗ', picks: [
      pick('mot', 'Góc đúng ở phía trước bên phải', three), pick('khong', 'Chưa góc nào đúng', three, { setup: invertAll([...CORNERS, ...parse('y'), ...CORNERS]) })] }],
    realWon: 'Bốn góc trên khối thật đã về chỗ!',
  },
  7: {
    goal: 'cả khối xong, mỗi mặt một màu.',
    watch: 'Xoay từng góc cho vàng lên trên. Khối sẽ rối một lúc rồi tự về.', won: 'Xong cả khối! Góc xong thì xoay mặt trên, đừng xoay cả khối.',
    follow: [spin(2, 4)], between: '', followed: 'Bạn vừa giải xong cả khối!',
    solo: 'Xoay các góc cho vàng lên trên nhé.', tries: [() => spin(4, 2), () => spin(2, 4)], soloWon: 'Bạn tự giải xong khối rồi!', keys: keysOf([...SPIN, ...parse('U')]),
    real: [{ prep: 'Đưa một góc chưa ngửa vàng về phía trước bên phải.', note: 'Góc đầu tiên: xoay cả khối. Từ góc thứ hai: chỉ xoay mặt trên, giữ nguyên cách cầm.', ask: 'Màu vàng của góc đó ở đâu?', done: 'Cả 4 góc đã ngửa vàng', picks: [
      pick('phai', 'Vàng ở bên phải', kase(times(2, SPIN), [4, 4])), pick('truoc', 'Vàng ở phía trước', kase(times(4, SPIN), again(4, 4)))] }],
    realWon: 'Xoay mặt trên cho khớp màu. Bạn đã giải xong cả khối thật!',
  },
};
/** Điều kiện xong của một chặng. */
export const reached = (stage: number, k: Cube) => level(k) >= stage + 1;

const n0 = (h: V) => h.filter((n) => n !== 0).length;
type Show = (home: V, dir: V) => boolean;
const white: Show = (h) => h[1] === -1, mid: Show = (h) => h[1] <= 0;
/** Tám chặng tới khối hoàn chỉnh. `show` cho biết ô nào đã xong ở cuối chặng. */
export const STAGES: { name: string; show: Show; setup?: Move[]; below?: boolean }[] = [
  { name: 'Làm quen', show: (h) => n0(h) === 1 },
  { name: 'Dấu cộng trắng', show: (h) => n0(h) === 1 || (white(h, h) && n0(h) === 2), below: true },
  { name: 'Góc trắng', show: (h) => n0(h) === 1 || white(h, h), below: true },
  { name: 'Tầng giữa', show: (h) => n0(h) === 1 || mid(h, h) },
  { name: 'Dấu cộng vàng', show: (h, d) => n0(h) === 1 || mid(h, h) || (n0(h) === 2 && d[1] === 1) },
  { name: 'Cạnh về chỗ', show: (h) => mid(h, h) || n0(h) < 3 },
  { name: 'Góc về chỗ', show: () => true, setup: invertAll(spin(2, 4).moves) },
  { name: 'Hoàn thành', show: () => true },
];
