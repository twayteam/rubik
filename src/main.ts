import { lang, setLang, tr, watchText, localize } from './i18n';
import { isCentre, parse, same, type Cubie, type Move } from './cube';
import { LESSONS, STAGES, bloom, info, key, keysOf, reached, say, type Case } from './lesson';
import { Guide } from './solve';
import { CubeView, type Focus, type Look } from './view';

const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- tiến độ, chỉ lưu trên máy này ----
const SAVE = 'goc-trang-v1';
const saved = { stars: STAGES.map(() => [false, false, false, false]), signs: false };
try {
  const d = JSON.parse(localStorage.getItem(SAVE) ?? '{}'), row = (r: unknown, i: number) => { if (Array.isArray(r)) saved.stars[i] = saved.stars[i].map((_, j) => r[j] === true); };
  if (Array.isArray(d.all)) saved.stars.forEach((_, i) => row(d.all[i], i)); else row(d.stars, 2); // bản cũ chỉ có chặng 3
  saved.signs = d.signs === true;
} catch { /* máy không cho lưu */ }
const save = () => { try { localStorage.setItem(SAVE, JSON.stringify({ all: saved.stars, signs: saved.signs })); } catch { /* bỏ qua */ } };

// ---- giọng đọc: chỉ hiện nút khi máy có giọng tiếng Việt ----
let voice: SpeechSynthesisVoice | undefined;
const synth = 'speechSynthesis' in window ? speechSynthesis : undefined;
let muted = (() => { try { return localStorage.getItem('goc-mute') === '1'; } catch { return false; } })();
const findVoice = () => { voice = synth?.getVoices().find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(lang)); paintMute(); };
function paintMute() { $('mute').hidden = !synth; $('voice').hidden = !synth || muted; $('mute').setAttribute('aria-pressed', String(muted)); $('mute').setAttribute('aria-label', tr(muted ? 'Bật tiếng' : 'Tắt tiếng')); }
$('mute').onclick = () => { muted = !muted; try { localStorage.setItem('goc-mute', muted ? '1' : '0'); } catch { /* không lưu được */ } if (muted) synth?.cancel(); else speak($('say').textContent ?? ''); paintMute(); };
findVoice(); synth?.addEventListener?.('voiceschanged', findVoice);
// iPhone/iPad nạp danh sách giọng chậm và không phải lúc nào cũng báo voiceschanged: hỏi lại vài lần
for (let n = 1; n <= 10; n++) setTimeout(() => { if (!voice) findVoice(); }, n * 400);
// Safari chỉ cho đọc sau lần chạm đầu tiên: mở khoá bằng một câu im lặng
let unlocked = false;
const unlock = () => { if (unlocked || !synth) return; unlocked = true; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } catch { /* bỏ qua */ } };
addEventListener('pointerdown', unlock, { once: true, capture: true }); addEventListener('touchend', unlock, { once: true, capture: true });
const keep: SpeechSynthesisUtterance[] = []; // giữ tham chiếu để trình duyệt không bỏ giữa chừng
function speak(text: string) {
  if (muted) return;
  if (!synth || !unlocked) return; synth.cancel(); keep.length = 0;
  // đọc từng câu một: giọng máy hay dừng khi câu quá dài
  for (const part of text.match(/[^.!?…:]+[.!?…:]*/g) ?? [text]) {
    const t = part.trim(); if (!t) continue;
    const u = new SpeechSynthesisUtterance(t); if (voice) u.voice = voice; u.lang = voice?.lang ?? (lang === 'vi' ? 'vi-VN' : 'en-US'); u.rate = 0.9; keep.push(u); synth.speak(u);
  }
}
function tell(text: string) { const t = tr(text); $('say').textContent = t; speak(t); }
$('voice').onclick = () => speak($('say').textContent ?? '');

// ---- hình nhỏ ----
function moveIcon(k: string) {
  const { icon, lit } = info(k), on = (r: number, c: number) => ({ R: c === 2, L: c === 0, U: r === 0, D: r === 2, F: true, A: true })[lit];
  let cells = '';
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells += `<rect x="${2 + c * 15}" y="${2 + r * 15}" width="13" height="13" rx="3" fill="currentColor" opacity="${on(r, c) ? 1 : 0.22}"/>`;
  const skin = 'fill="#fff" stroke="#2c1470" stroke-width="2" stroke-linejoin="round"';
  if (icon === 'cw' || icon === 'ccw') return `<svg viewBox="0 0 48 48" aria-hidden="true">${cells}<g ${icon === 'ccw' ? 'transform="translate(47 0) scale(-1 1)"' : ''}><path d="M8 29A16 16 0 0 1 33 11L37 6 41 21 26 20 29.500 15.500A10.500 10.500 0 0 0 13.500 27Z" ${skin}/></g></svg>`;
  const turn = { up: 0, right: 90, down: 180, left: 270 }[icon], x = lit === 'R' ? 38.5 : lit === 'L' ? 8.5 : 23.5, y = lit === 'U' ? 8.5 : lit === 'D' ? 38.5 : 23.5;
  return `<svg viewBox="0 0 48 48" aria-hidden="true">${cells}<path transform="translate(${x} ${y}) rotate(${turn})" d="M0-19 9-6H4V19H-4V-6H-9Z" ${skin}/></svg>`;
}
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z"/></svg>';

// ---- khung ----
let view: CubeView;
let cur = 0; // chặng đang học, tính từ 0
/** Chỉ tô màu phần đã xong và phần đang xếp; các ô khác để xám. */
const focus = (c?: Case): Focus => ({ quiet: (q, d) => !STAGES[cur].show(q.home, d), nest: c?.nest });
const put = (c: Case) => view.load(c.setup, focus(c));
const STEPS = ['Xem', 'Làm theo', 'Tự làm', 'Khối thật'];
let run = 0; // tăng mỗi khi đổi màn, để việc đang chạy dở tự dừng
let idle: ReturnType<typeof setTimeout>[] = [];
const calmDown = () => { idle.forEach(clearTimeout); idle = []; };

function acts(list: { t: string; go?: boolean; f: () => void }[]) { $('acts').replaceChildren(...list.map((a) => { const b = document.createElement('button'); b.textContent = a.t; if (a.go) b.className = 'go'; b.onclick = a.f; return b; })); }
function pad(keys: string[]) {
  $('pad').className = keys.length > 4 ? 'many' : '';
  $('pad').innerHTML = keys.map((k) => `<button data-k="${k}">${moveIcon(k)}<span>${info(k).short}</span></button>`).join('');
  $('pad').querySelectorAll('button').forEach((b) => (b.onclick = () => { const [axis, layer, q] = b.dataset.k!.split(',').map(Number); void press({ axis, layer, q } as Move); }));
}
// làm theo: chỉ hiện một nút, đúng bước đang cần
const one = (m: Move) => { pad([key(m)]); $('pad').querySelector('button')!.className = 'now'; };
const light = (m?: Move) => $('pad').querySelectorAll('button').forEach((b) => b.classList.toggle('now', !!m && b.dataset.k === key(m)));
async function press(m: Move) { if (view.busy || !view.allow(m)) return; if (await view.turn(m, 1200)) view.onMove(m); }
function beads(done: number, groups: number[]) {
  let h = '', i = 0; const total = groups.reduce((a, b) => a + b, 0);
  for (const g of groups) { h += '<li>'; for (let j = 0; j < g; j++, i++) h += `<i class="${i < done ? 'done' : i === done ? 'now' : ''}"></i>`; h += '</li>'; }
  $('extra').innerHTML = `<ul class="beads${total > 20 ? ' long' : ''}" role="img" aria-label="Xong ${done} trên ${total} bước">${h}</ul>`;
}
function drawSteps() {
  $('steps').innerHTML = STEPS.map((s, i) => `<li><button id="step-${i}" class="${saved.stars[cur][i] ? 'won' : ''}" ${mode === 'lesson' && i === step ? 'aria-current="step"' : ''}>${STAR}${s}</button></li>`).join('');
  STEPS.forEach((_, i) => ($(`step-${i}`).onclick = () => open(cur, i)));
}
function win(i: number) { saved.stars[cur][i] = true; save(); drawSteps(); $(`step-${i}`).classList.add('fresh'); view.celebrate(); }

let step = 0;
let mode: 'map' | 'lesson' | 'free' = 'map';
let pics: string[] = [];

// ---- Lộ trình 8 chặng ----
const doneStage = (i: number) => saved.stars[i].every(Boolean);
const enter = (i: number) => open(i, Math.max(0, saved.stars[i].indexOf(false)));
function drawMap() {
  mode = 'map'; clear(); tabs(); document.body.className = 'on-map';
  if (!pics.length) pics = STAGES.map((s) => { view.load(s.setup ?? [], { quiet: (c, d) => !s.show(c.home, d) }); return view.snap(420, s.below ? 'below' : 'side'); });
  const n = STAGES.filter((_, i) => doneStage(i)).length, here = STAGES.findIndex((_, i) => !doneStage(i));
  $('map-say').textContent = n === 8 ? 'Bạn đã học xong cả 8 chặng!' : n ? `Còn ${8 - n} chặng nữa là xong cả khối!` : 'Qua 8 chặng là xong cả khối!';
  $('road').innerHTML = STAGES.map((s, i) => { const d = doneStage(i), on = i === here; return `<li style="--i:${i}" class="${d ? 'done' : on ? 'here' : ''}"><button id="stage-${i + 1}"><img src="${pics[i]}" alt="" width="130" height="130"><b>${i + 1}. ${s.name}${d ? '<svg class="tick" viewBox="0 0 20 20" role="img" aria-label="Đã xong"><path d="M3 11l5 5L17 5"/></svg>' : ''}</b>${on ? `<em>${saved.stars[i].some(Boolean) ? 'Học tiếp' : 'Học'}</em>` : ''}</button></li>`; }).join('');
  STAGES.forEach((_, i) => ($(`stage-${i + 1}`).onclick = () => enter(i)));
}
/** Phóng to ảnh đích đến để bé xem rõ khối xong trông thế nào, không làm đổi khối đang học. */
function peek(src: string, text: string) {
  const d = $<HTMLDialogElement>('peek'); d.querySelector('img')!.src = src; d.querySelector('p')!.textContent = tr(text); localize(d);
  d.showModal();
}
$('peek').onclick = () => $<HTMLDialogElement>('peek').close();
function clear() { $('res').hidden = true; if (mode !== 'lesson') { $('nav').hidden = true; $('flip').hidden = true; view.below(false); } run++; calmDown(); synth?.cancel(); pad([]); acts([]); $('extra').replaceChildren(); view.allow = () => true; view.onMove = () => {}; view.onTap = () => {}; view.canDrag = false; view.springBack = true; }
function open(stage: number, i: number) {
  mode = 'lesson'; cur = stage; step = i; document.body.className = ''; clear(); drawSteps(); tabs(); $('steps').hidden = $('where').hidden = false; $('signs').hidden = true; $('where').textContent = `Chặng ${cur + 1} trong 8: ${STAGES[cur].name}`;
  const g = $('goal'), gi = g.querySelector('img')!; g.hidden = !pics[cur]; if (pics[cur]) { gi.src = pics[cur]; g.querySelector('p')!.textContent = 'Đích đến: ' + (cur === 0 ? 'biết tâm, cạnh, góc và xoay được 4 mặt.' : LESSONS[cur].goal); }
  g.onclick = () => peek(pics[cur], g.querySelector('p')!.textContent ?? '');
  const at = cur * 4 + i, goAt = (n: number) => open(Math.floor(n / 4), n % 4);
  view.below(false); const fl = $('flip'); fl.hidden = !STAGES[cur].below; fl.setAttribute('aria-pressed', 'false'); fl.textContent = 'Nhìn từ dưới';
  fl.onclick = () => { const on = fl.getAttribute('aria-pressed') !== 'true'; fl.setAttribute('aria-pressed', String(on)); fl.textContent = on ? 'Nhìn thường' : 'Nhìn từ dưới'; view.below(on); };
  $('nav').hidden = false; ($('prev') as HTMLButtonElement).disabled = at === 0; ($('next') as HTMLButtonElement).disabled = at === 31;
  $('prev').onclick = () => goAt(at - 1); $('next').onclick = () => goAt(at + 1);
  (cur === 0 ? [meet, turns, quiz, facts] : [watch, follow, solo, real])[i](); view.arrive();
}
/** Nút đi tiếp khi xong bước 4 của một chặng. */
const onward = () => (cur < 7 ? { t: 'Chặng tiếp theo', go: true, f: () => enter(cur + 1) } : { t: 'Tự giải cả khối', go: true, f: () => void free(true) });
function tabs() { $('tab-map').setAttribute('aria-pressed', String(mode === 'map')); $('tab-free').setAttribute('aria-pressed', String(mode === 'free')); }

// ---- Chặng 1: làm quen ----
const kind = (c: Cubie) => c.home.filter((n) => n).length; // 1 tâm, 2 cạnh, 3 góc
const TURNS = parse("R R' U U' L L' F F'");
const only = (n: number): Focus => ({ quiet: (c) => kind(c) !== n });
function meet(i = 0) {
  const T = ['6 ô ở giữa là tâm. Tâm không bao giờ đổi chỗ.', 'Mảnh có 2 màu là cạnh. Có 12 cạnh.', 'Mảnh có 3 màu là góc. Có 8 góc.'];
  clear(); view.load([], only(i + 1)); tell(T[i]);
  if (i < 2) return acts([{ t: 'Tiếp', go: true, f: () => meet(i + 1) }]);
  win(0); acts([{ t: 'Xem lại', f: () => meet() }, { t: 'Đến lượt bạn', go: true, f: () => open(0, 1) }]);
}
function turns() {
  clear(); view.load([]); view.canDrag = true;
  steps({ moves: TURNS, groups: [2, 2, 2, 2], setup: [] }, () => { win(1); tell('Bạn xoay được 4 mặt rồi!'); acts([{ t: 'Làm lại', f: () => open(0, 1) }, { t: 'Tự làm thử', go: true, f: () => open(0, 2) }]); });
}
function quiz() {
  clear(); view.load([]); const me = run;
  const Q: { t: string; tap?: number; m?: Move }[] = [{ t: 'Chạm vào một góc.', tap: 3 }, { t: 'Chạm vào một cạnh.', tap: 2 }, { t: 'Chạm vào một tâm.', tap: 1 }, ...[1, 2, 4].map((i) => ({ t: say(TURNS[i]) + '.', m: TURNS[i] }))];
  let i = 0; const done: Move[] = [];
  const ask = (hello = '') => {
    const q = Q[i]; beads(i, [3, 3]); view.point(null); tell(hello + q.t); view.canDrag = !!q.m; pad(q.m ? keysOf(TURNS) : []);
    acts([{ t: 'Gợi ý', f: () => { if (q.m) { view.point(q.m); light(q.m); } else { view.load([], only(q.tap!)); tell(q.t + ' Đó là các mảnh có màu.'); } } }]);
  };
  const good = () => { if (me !== run) return; if (++i < Q.length) { view.load(done); ask('Đúng rồi! '); return; } beads(6, [3, 3]); pad([]); view.canDrag = false; win(2); tell('Bạn đã quen với khối rồi!'); acts([{ t: 'Làm lại', f: () => open(0, 2) }, { t: 'Thử khối thật', go: true, f: () => open(0, 3) }]); };
  const NAME = ['', 'tâm', 'cạnh', 'góc'];
  view.onTap = (c) => { const q = Q[i]; if (!q?.tap) return; if (kind(c) === q.tap) good(); else { view.shake(); tell(`Đó là ${NAME[kind(c)]}. ${q.t}`); } };
  view.allow = (m) => { const q = Q[i]; if (q?.m && same(m, q.m)) return true; view.shake(); tell('Gần đúng rồi. ' + (q?.t ?? '')); return false; };
  view.onMove = (m) => { done.push(m); good(); }; ask();
}
function facts() {
  clear(); view.load([]);
  const Q = [
    { t: 'Trên khối thật, đối diện tâm trắng là màu gì?', a: ['Đỏ', 'Vàng', 'Xanh lá'], k: 1 }, { t: 'Đối diện tâm xanh lá là màu gì?', a: ['Xanh dương', 'Cam', 'Trắng'], k: 0 }, { t: 'Một góc có mấy màu?', a: ['1 màu', '2 màu', '3 màu'], k: 2 },
  ];
  let i = 0;
  const ask = (hello = '') => {
    const q = Q[i]; beads(i, [4]);
    if (!q) { tell(hello + 'Cầm mặt trắng ở dưới, rồi xoay mặt phải lên và xuống.'); return acts([{ t: 'Làm được rồi', go: true, f: () => { clear(); beads(4, [4]); win(3); tell('Khối thật giống hệt khối trên màn hình!'); acts([{ t: 'Làm lại', f: () => open(0, 3) }, onward()]); } }]); }
    tell(hello + q.t); acts(q.a.map((t, n) => ({ t, f: () => { if (n === q.k) { i++; ask('Đúng rồi! '); } else { view.shake(); tell('Chưa đúng, xem lại khối thật nhé. ' + q.t); } } })));
  };
  ask();
}

// ---- 1. Xem ----
const lesson = () => LESSONS[cur];
const demo = () => (cur === 1 ? bloom : lesson().follow[0]);
function watch() {
  clear(); put(demo()); tell(lesson().watch); acts([{ t: 'Xem mẫu', go: true, f: play }]);
  const r = $('res'); r.hidden = false; resOff();
  r.onclick = () => {
    const on = r.getAttribute('aria-pressed') !== 'true', c = demo();
    r.setAttribute('aria-pressed', String(on)); r.textContent = on ? 'Về thế ban đầu' : 'Xem kết quả'; synth?.cancel();
    // thế đã xong: chặng 7 dừng ở góc về chỗ nhưng còn xoay sai, các chặng khác là thế ở cuối bài mẫu
    if (on) { view.load(cur === 6 ? STAGES[6].setup! : [...c.setup, ...c.moves], focus()); tell(`Kết quả: ${lesson().goal}`); } else { put(c); tell(lesson().watch); }
  };
}
function resOff() { const r = $('res'); r.setAttribute('aria-pressed', 'false'); r.textContent = 'Xem kết quả'; }
async function play() { resOff();
  const c = demo(), all = c.moves; clear(); const me = run; put(c); beads(0, c.groups);
  await wait(500);
  for (let i = 0; i < all.length; i++) {
    if (me !== run) return;
    // chuỗi dài: 9 bước đầu chỉ kỹ, các bước lặp lại sau đi liền nhau
    const slow = i < 9;
    if (slow || c.notes?.[i]) tell((c.notes?.[i] ?? '') + say(all[i])); else $('say').textContent = say(all[i]);
    if (slow) { view.point(all[i]); await wait(2300); if (me !== run) return; view.point(null); }
    if (!(await view.turn(all[i], slow ? 2400 : 1600))) return;
    beads(i + 1, c.groups); await wait(350);
  }
  if (me !== run) return;
  view.hideNest(); win(0); tell(lesson().won);
  acts([{ t: 'Xem lại', f: play }, { t: 'Đến lượt bạn', go: true, f: () => open(cur, 1) }]);
}

// ---- 2. Làm theo ----
/** Dẫn từng bước bằng mũi tên, khối đã được đặt sẵn. */
function steps(c: Case, end: () => void) {
  const all = c.moves; let i = 0;
  const show = () => { beads(i, c.groups); view.point(all[i]); one(all[i]); tell((i ? '' : c.hello ?? '') + (c.notes?.[i] ?? '') + say(all[i])); };
  view.canDrag = true;
  view.allow = (m) => { const ok = same(m, all[i]); if (!ok) { view.shake(); tell('Gần đúng rồi. ' + say(all[i])); } return ok; };
  view.onMove = () => {
    if (++i < all.length) return show();
    beads(i, c.groups); view.point(null); view.canDrag = false; view.allow = () => false; view.hideNest(); pad([]); end();
  };
  show();
}
function follow(n = 0) {
  const L = lesson(), c = L.follow[n]; clear(); put(c);
  steps(c, () => {
    if (n + 1 < L.follow.length) { view.celebrate(); tell(L.between); return acts([{ t: 'Làm tiếp', go: true, f: () => follow(n + 1) }]); }
    win(1); tell(L.followed); acts([{ t: 'Làm lại', f: () => follow() }, { t: 'Tự làm thử', go: true, f: () => open(cur, 2) }]);
  });
}

// ---- 3. Tự làm ----
let turn = 0;
function solo() {
  const L = lesson(), c = L.tries[turn++ % L.tries.length](); clear(); put(c); view.canDrag = true;
  const keys = L.keys.length ? L.keys : keysOf(c.moves); pad(keys);
  const guide = new Guide(() => view.cube), undo: Move[] = [];
  view.allow = (m) => m.layer !== 0; // trong bài chỉ xoay lớp ngoài
  const hint = () => { const m = guide.next(); if (!m) return; view.point(m); if (keys.includes(key(m))) light(m); else one(m); tell(say(m)); };
  const rest = () => { calmDown(); idle.push(setTimeout(() => tell('Cần giúp thì bấm Gợi ý nhé.'), 12000), setTimeout(hint, 22000)); };
  const after = (m: Move) => {
    guide.did(m); view.point(null); pad(keys);
    if (!reached(cur, view.cube)) return rest();
    calmDown(); view.canDrag = false; view.allow = () => false; view.hideNest(); pad([]); win(2); tell(L.soloWon);
    acts([{ t: 'Làm lần nữa', f: solo }, { t: 'Thử khối thật', go: true, f: () => open(cur, 3) }]);
  };
  view.onMove = (m) => { undo.push(m); after(m); };
  tell(L.solo);
  acts([{ t: 'Lùi', f: async () => { const m = undo[undo.length - 1]; if (!m || view.busy) return; const b = { ...m, q: 4 - m.q }; view.point(null); light(); if (await view.turn(b, 1000)) { undo.pop(); after(b); } } }, { t: 'Gợi ý', f: hint }]);
  rest();
}

// ---- 4. Khối thật: đặt khối, chọn hình giống, làm theo, lặp tới khi xong ----
const shots: Record<string, string> = {};
function real(p = 0) {
  const ph = lesson().real[p]; clear(); put(ph.picks[0]); tell(ph.prep);
  $('extra').innerHTML = `<p class="note">${ph.note}</p>`;
  acts([{ t: 'Đặt xong rồi', go: true, f: () => choose(p) }]);
}
function choose(p: number) {
  const ph = lesson().real[p]; clear();
  const pic = (c: Case, id: string) => (shots[`${cur}${p}${id}`] ??= (view.load(c.setup, { quiet: focus().quiet }), view.snap(200, ph.top ? 'top' : 'side')));
  const cards = ph.picks.map((c) => ({ id: c.id, label: c.label, img: pic(c, c.id), f: () => guide(p, c) }));
  put(ph.picks[0]); view.hideNest(); tell(ph.ask);
  $('extra').innerHTML = `<div class="cases">${cards.map((c) => `<button id="case-${c.id}"><img src="${c.img}" alt=""><span>${c.label}</span></button>`).join('')}</div>`;
  cards.forEach((c) => ($(`case-${c.id}`).onclick = c.f));
  acts([{ t: 'Xem lại cách đặt', f: () => real(p) }, { t: ph.done, f: () => finish(p) }]);
}
function finish(p: number) {
  if (p + 1 < lesson().real.length) return real(p + 1);
  clear(); view.load([], focus()); win(3); tell(lesson().realWon);
  acts([{ t: 'Làm lại', f: () => real() }, onward()]);
}
function guide(p: number, c: Case) {
  clear(); const me = run, all = c.moves; put(c); let i = 0;
  const reps = c.groups.length > 1 && all.length % 4 === 0 && all.every((m, k) => same(m, all[k % 4])) ? all.length / 4 : 1;
  const show = () => {
    beads(i, c.groups); view.point(all[i] ?? null);
    if (i < all.length) {
      tell((c.notes?.[i] ?? '') + (i === 0 && reps > 1 ? `Làm 4 bước này ${reps} lần. ` : '') + say(all[i]));
      return acts([{ t: 'Chọn lại hình', f: () => choose(p) }, { t: 'Xoay xong', go: true, f: next }]);
    }
    view.hideNest(); tell('Xong lượt này. Nhìn lại khối của bạn nhé.');
    acts([{ t: 'Tiếp tục', go: true, f: () => real(p) }]);
  };
  const next = async () => { if (view.busy) return; view.point(null); if (await view.turn(all[i], 1700) && me === run) { i++; show(); } };
  show();
}

// ---- Chơi tự do, có gợi ý tới khi xong cả khối ----
async function free(shuffle = false) {
  mode = 'free'; document.body.className = ''; clear(); tabs(); $('steps').hidden = $('where').hidden = true; $('signs').hidden = false;
  view.load([]); view.arrive(); view.canDrag = true; view.springBack = false;
  const me = run, undo: Move[] = []; let mixed = false, guide = new Guide(() => view.cube), leading = false;
  const stage = () => Math.min(8, Math.floor(guide.best / 10) + 1);
  const bar = () => { $('acts').firstElementChild?.classList.toggle('go', !mixed); $('extra').innerHTML = mixed ? `<p class="note">Chặng ${stage()} trong 8: ${STAGES[stage() - 1].name}</p><div class="bar">${STAGES.map((_, i) => `<i class="${i + 1 < stage() ? 'done' : i + 1 === stage() ? 'now' : ''}"></i>`).join('')}</div>` : ''; };
  const hint = () => { const m = guide.next(); if (!m) { leading = false; pad([]); return tell('Khối đang xong rồi. Bấm Trộn để chơi nhé.'); } leading = true; view.point(m); one(m); tell(say(m)); };
  const after = (m: Move) => {
    const want = guide.next(), was = stage(), end = guide.did(m); view.point(null); pad([]);
    if (mixed && view.cube.solved()) { mixed = leading = false; bar(); view.celebrate(); return tell('Bạn giải xong cả khối rồi!'); }
    if (mixed) bar();
    if (mixed && stage() > was) { leading = false; view.celebrate(); return tell(`Xong chặng ${was}! Tiếp theo: ${STAGES[stage() - 1].name}.`); }
    if (leading && want && same(want, m) && !end) return hint();
    if (leading) tell(end ? 'Tốt lắm! Bấm Gợi ý khi cần bước tiếp theo.' : 'Bấm Gợi ý khi cần giúp nhé.');
    leading = false;
  };
  view.onMove = (m) => { undo.push(m); after(m); };
  const mix = async () => {
    if (view.busy) return; const step = view.onMove; view.canDrag = false; view.onMove = () => {}; view.point(null); pad([]); tell('Đang trộn khối…'); let last = -1;
    for (let i = 0; i < 16; i++) { let axis = Math.floor(Math.random() * 3); if (axis === last) axis = (axis + 1) % 3; last = axis; if (!(await view.turn({ axis, layer: Math.random() < 0.5 ? 1 : -1, q: Math.random() < 0.5 ? 1 : 3 } as Move, 420)) || me !== run) return; }
    undo.length = 0; view.canDrag = true; view.onMove = step; mixed = true; leading = false; guide = new Guide(() => view.cube); bar(); tell('Giải từng chặng nhé. Bấm Gợi ý khi cần giúp.');
  };
  tell('Vuốt để xoay khối. Bấm Trộn để bắt đầu giải.');
  acts([
    { t: 'Trộn', go: true, f: mix }, { t: 'Gợi ý', f: () => { if (!view.busy) hint(); } },
    { t: 'Lùi', f: async () => { const m = undo[undo.length - 1]; if (!m || view.busy) return; const b = { ...m, q: 4 - m.q }; if (await view.turn(b, 1000)) { undo.pop(); after(b); } } },
    { t: 'Khối mới', f: () => void free() },
  ]);
  if (shuffle) { await wait(900); if (me === run) await mix(); }
}

$('tab-map').onclick = $('where').onclick = drawMap; $('tab-free').onclick = () => void free();
const box = $<HTMLInputElement>('signs-on'); box.checked = saved.signs;
box.onchange = () => { saved.signs = box.checked; save(); view.showSigns(box.checked); };
const LOOK: Look = { action: '#7a35f0', edge: '#ffffff', ink: '#2c1470', quiet: '#aab0cd', body: '#23263d' };
const foldBtn = $('fold');
const paintFold = () => { const f = document.body.hasAttribute('data-folded'); foldBtn.setAttribute('aria-expanded', String(!f)); foldBtn.setAttribute('aria-label', tr(f ? 'Mở rộng' : 'Thu gọn')); };
foldBtn.onclick = () => { document.body.toggleAttribute('data-folded'); paintFold(); window.dispatchEvent(new Event('resize')); };
const L = $('lang');
const paintLang = () => { L.textContent = lang === 'vi' ? 'EN' : 'VI'; L.setAttribute('aria-label', lang === 'vi' ? 'English' : 'Tiếng Việt'); document.title = tr('Tự giải Rubik'); findVoice(); paintFold(); };
L.onclick = () => {
  setLang(lang === 'vi' ? 'en' : 'vi'); synth?.cancel(); paintLang();
  if (mode === 'lesson') open(cur, step); else if (mode === 'free') void free(false); else drawMap();
  localize();
};
try { paintLang(); watchText(); view = new CubeView($('stage'), LOOK); view.showSigns(saved.signs); drawMap(); }
catch (e) { console.error(e); $('nogl').hidden = false; $('panel').hidden = true; }
