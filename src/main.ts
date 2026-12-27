import { lang, setLang, tr, watchText, localize } from './i18n';
import { parse, same, type Cubie, type Move } from './cube';
import { LESSONS, STAGES, bloom, info, key, say, type Case } from './lesson';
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
function tell(text: string) { const t = tr(text); $('say').textContent = t; speak(t); if (view) { placeTalk(); requestAnimationFrame(placeTalk); } }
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

// ---- khung ----
let view: CubeView;
/** Lời dặn nằm trên khối: chừa chỗ phía trên để khối không bị che. */
/** Bong bóng chạy ngang theo chỗ mũi tên chỉ và nối xuống đó bằng một sợi dây có chấm. */
let pin: { x: number; y: number } | null = null;
const SVGNS = 'http://www.w3.org/2000/svg';
function placeTalk() {
  const t = $('talk'), st = $('stage'), w = st.clientWidth, bw = t.offsetWidth, bh = t.offsetHeight, tail = $('tail');
  const ct = view?.cubeTop() ?? 0; t.style.top = Math.max(6, Math.round(ct - bh - 16)) + 'px';
  const x0 = Math.min(Math.max(pin ? pin.x - bw / 2 : (w - bw) / 2, 8), Math.max(8, w - bw - 8));
  t.style.left = x0 + 'px'; t.toggleAttribute('data-pin', !!pin);
  if (!pin || !t.offsetHeight) return tail.replaceChildren();
  const top = t.offsetTop, bx = Math.min(Math.max(pin.x, x0 + 26), x0 + bw - 26), by = top + bh;
  const mk = (n: string, a: Record<string, string | number>) => { const e = document.createElementNS(SVGNS, n); for (const k in a) e.setAttribute(k, String(a[k])); return e; };
  tail.replaceChildren(
    mk('path', { d: `M${bx} ${by - 1} L${pin.x} ${pin.y}`, class: 'wire' }),
    mk('circle', { cx: pin.x, cy: pin.y, r: 9, class: 'dot' }), mk('circle', { cx: pin.x, cy: pin.y, r: 3.5, class: 'core' }),
  );
}
const fitTalk = () => placeTalk();
new ResizeObserver(fitTalk).observe($('talk')); new ResizeObserver(placeTalk).observe($('stage'));
let cur = 0; // chặng đang học, tính từ 0
/** Chỉ tô màu phần đã xong và phần đang xếp; các ô khác để xám. */
const focus = (c?: Case): Focus => ({ quiet: (q, d) => !STAGES[cur].show(q.home, d), nest: c?.nest });
const put = (c: Case) => view.load(c.setup, focus(c));
let run = 0; // tăng mỗi khi đổi màn, để việc đang chạy dở tự dừng
let idle: ReturnType<typeof setTimeout>[] = [];
const calmDown = () => { idle.forEach(clearTimeout); idle = []; };

const ICON: Record<string, string> = {
  undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -6)" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  fresh: '<rect x="4" y="4" width="16" height="16" rx="3.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 8.5v7M8.5 12h7" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
};
function acts(list: { t: string; go?: boolean; ic?: string; f: () => void }[]) {
  document.querySelectorAll('#viewbar .ic').forEach((e) => e.remove());
  const bar = $('viewbar');
  list.filter((a) => a.ic).forEach((a) => { const b = document.createElement('button'); b.className = 'ic'; b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[a.ic!]}</svg>`; b.setAttribute('aria-label', tr(a.t)); b.title = tr(a.t); b.onclick = a.f; bar.append(b); });
  list = list.filter((a) => !a.ic);
  $('acts').replaceChildren(...list.map((a) => { const b = document.createElement('button'); b.textContent = a.t; if (a.go) b.className = 'go'; b.onclick = a.f; return b; }));
}
function pad(keys: string[]) {
  $('pad').className = keys.length > 4 ? 'many' : '';
  $('pad').innerHTML = keys.map((k) => `<button data-k="${k}">${moveIcon(k)}<span>${info(k).short}</span></button>`).join('');
  $('pad').querySelectorAll('button').forEach((b) => (b.onclick = () => { const [axis, layer, q] = b.dataset.k!.split(',').map(Number); void press({ axis, layer, q } as Move); }));
}
// làm theo: chỉ hiện một nút, đúng bước đang cần
const one = (m: Move) => { pad([key(m)]); $('pad').querySelector('button')!.className = 'now'; };
async function press(m: Move) { if (view.busy || !view.allow(m)) return; if (await view.turn(m, 1200)) view.onMove(m); }
/** Xoay cả khối không vuốt được bằng tay (vuốt chỉ xoay một lớp), nên máy làm giúp sau một nhịp để bé kịp nhìn. */
const helps = (m: Move) => m.layer === 2;
const HELP = ' Mình làm giúp bạn.';
async function helpTurn(m: Move, still: () => boolean) { const me = run; await new Promise((r) => setTimeout(r, 1400)); if (me !== run || !still() || view.busy) return; await press(m); }
function beads(done: number, groups: number[]) {
  let h = '', i = 0; const total = groups.reduce((a, b) => a + b, 0);
  for (const g of groups) { h += '<li>'; for (let j = 0; j < g; j++, i++) h += `<i class="${i < done ? 'done' : i === done ? 'now' : ''}"></i>`; h += '</li>'; }
  $('extra').innerHTML = `<ul class="beads${total > 20 ? ' long' : ''}" role="img" aria-label="Xong ${done} trên ${total} bước">${h}</ul>`;
}
function win(i: number) { saved.stars[cur][i] = true; save(); view.celebrate(); }

let step = 0;
let mode: 'map' | 'lesson' | 'free' = 'map';
let pics: string[] = [];

// ---- Lộ trình 8 chặng ----
const doneStage = (i: number) => saved.stars[i][1];
const enter = (i: number) => open(i, 0);
const makePics = () => { if (!pics.length) pics = STAGES.map((s) => { view.load(s.setup ?? [], { quiet: (c, d) => !s.show(c.home, d) }); return view.snap(420, s.below ? 'below' : 'side'); }); };
let onHome = false;
/** Bước 1 của trang chủ: nguyên tắc chung, ba tầng từ dưới lên. */
function drawHome() {
  mode = 'map'; onHome = true; clear(); tabs(); document.body.className = 'on-map home'; makePics();
  const T = [['Tầng dưới', 'Xếp xong mặt trắng ở đáy.', 'chặng 2–3', 2], ['Tầng giữa', 'Đưa 4 cạnh vào giữa.', 'chặng 4', 3], ['Tầng trên', 'Xếp nốt mặt vàng cho cả khối xong.', 'chặng 5–8', 7]] as const;
  $('tiers').innerHTML = T.map(([n, d, s, p], i) => `<li><img src="${pics[p]}" alt="" width="130" height="130"><span class="no">${i + 1}</span><b>${n}</b><span class="what">${d}</span><small>${s}</small></li>`).join('');
  $('go-road').onclick = drawMap;
}
function drawMap() {
  mode = 'map'; onHome = false; clear(); tabs(); document.body.className = 'on-map'; makePics(); $('to-home').onclick = drawHome;
  const n = STAGES.filter((_, i) => doneStage(i)).length, here = STAGES.findIndex((_, i) => !doneStage(i));
  $('map-say').textContent = n === 8 ? 'Bạn đã học xong cả 8 chặng!' : n ? `Còn ${8 - n} chặng nữa là xong cả khối!` : 'Qua 8 chặng là xong cả khối!';
  $('road').innerHTML = STAGES.map((s, i) => { const d = doneStage(i), on = i === here; return `<li style="--i:${i}" class="${d ? 'done' : on ? 'here' : ''}"><button id="stage-${i + 1}"><img src="${pics[i]}" alt="" width="130" height="130"><u class="tier t${[0, 1, 1, 2, 3, 3, 3, 3][i]}">${['Khởi động', 'Tầng dưới', 'Tầng dưới', 'Tầng giữa', 'Tầng trên', 'Tầng trên', 'Tầng trên', 'Tầng trên'][i]}</u><b>${i + 1}. ${s.name}${d ? '<svg class="tick" viewBox="0 0 20 20" role="img" aria-label="Đã xong"><path d="M3 11l5 5L17 5"/></svg>' : ''}</b>${on ? `<em>${saved.stars[i].some(Boolean) ? 'Học tiếp' : 'Học'}</em>` : ''}</button></li>`; }).join('');
  STAGES.forEach((_, i) => ($(`stage-${i + 1}`).onclick = () => enter(i)));
}
function clear() { $('more').hidden = true; $('signbtn').hidden = true; document.querySelectorAll('#viewbar .ic').forEach((e) => e.remove()); document.body.classList.remove('intro'); view?.aim(null); $('res').hidden = true; if (mode !== 'lesson') { $('nav').hidden = true; $('flip').hidden = true; view.below(false); } run++; calmDown(); synth?.cancel(); pad([]); acts([]); $('extra').replaceChildren(); view.allow = () => true; view.onMove = () => {}; view.onTap = () => {}; view.canDrag = false; view.springBack = true; }
function open(stage: number, i: number) {
  mode = 'lesson'; cur = stage; step = i; document.body.className = 'lesson'; clear(); tabs(); $('where').hidden = false; $('signs').hidden = true; $('where').textContent = `Chặng ${cur + 1} trong 8: ${STAGES[cur].name}`;
  const g = $('goal'); g.hidden = false; g.querySelector('p')!.textContent = 'Đích đến: ' + (cur === 0 ? 'biết tâm, cạnh, góc và xoay được 4 mặt.' : LESSONS[cur].goal);
  const at = cur, goAt = (n: number) => open(n, 0);
  view.below(false); const fl = $('flip'); fl.hidden = !STAGES[cur].below; fl.setAttribute('aria-pressed', 'false'); label(fl, 'Nhìn từ dưới');
  fl.onclick = () => { const on = fl.getAttribute('aria-pressed') !== 'true'; fl.setAttribute('aria-pressed', String(on)); label(fl, on ? 'Nhìn thường' : 'Nhìn từ dưới'); view.below(on); };
  $('nav').hidden = false; ($('prev') as HTMLButtonElement).disabled = at === 0; $('next').textContent = at === 7 ? 'Tự giải cả khối ›' : 'Sau ›';
  $('prev').onclick = () => goAt(at - 1); $('next').onclick = () => (at === 7 ? void free(true) : goAt(at + 1));
  (cur === 0 ? [meet, turns][i] : follow)(); view.arrive();
}
/** Nút đi tiếp khi xong bước cuối của một chặng. */
const onward = () => (cur < 7 ? { t: 'Chặng tiếp theo', go: true, f: () => enter(cur + 1) } : { t: 'Tự giải cả khối', go: true, f: () => void free(true) });
function tabs() { $('tab-map').setAttribute('aria-pressed', String(mode === 'map')); $('tab-free').setAttribute('aria-pressed', String(mode === 'free')); }

// ---- Chặng 1: làm quen ----
const kind = (c: Cubie) => c.home.filter((n) => n).length; // 1 tâm, 2 cạnh, 3 góc
const TURNS = parse("R R' U U' L L' F F'");
const only = (n: number): Focus => ({ quiet: (c) => kind(c) !== n });
/** Nút mũi tên tròn trên khối: đi tiếp trong phần giới thiệu. */
function more(t: string, f: () => void) { const b = $('more'); b.hidden = false; b.setAttribute('aria-label', tr(t)); b.title = tr(t); b.onclick = f; }
function meet(i = 0) {
  document.body.classList.remove('intro');
  const T = ['6 ô ở giữa là tâm. Tâm không bao giờ đổi chỗ, nên màu tâm là màu của cả mặt.', 'Mảnh có 2 màu là cạnh. Có 12 cạnh.', 'Mảnh có 3 màu là góc. Có 8 góc.'];
  clear(); document.body.classList.add('intro'); view.load([], only(i + 1)); view.aim([[0, 0, 1.5], [1.5, 0, 1.5], [1.5, 1.5, 1.5]][i] as [number, number, number]); tell(T[i]);
  if (i < 2) return more('Tiếp', () => meet(i + 1));
  win(0); more('Đến lượt bạn', () => open(0, 1));
}
function turns() {
  clear(); view.load([]); view.canDrag = true;
  steps({ moves: TURNS, groups: [2, 2, 2, 2], setup: [], hello: 'Vuốt theo mũi tên trên khối để xoay. ' }, () => { win(1); tell('Bạn xoay được 4 mặt rồi!'); acts([{ t: 'Làm lại', f: () => open(0, 1) }, onward()]); });
}
// ---- Chặng 2..8: làm theo từng bước trên khối ----
const lesson = () => LESSONS[cur];
const demo = () => (cur === 1 ? bloom : lesson().follow[0]);
const label = (e: HTMLElement, t: string) => { e.setAttribute('aria-label', tr(t)); e.title = tr(t); };
function resOff() { const r = $('res'); r.setAttribute('aria-pressed', 'false'); label(r, 'Xem kết quả'); }
/** Nút xem khối xong trông thế nào; bấm lại thì làm lại từ đầu bước đang dở. */
function showResult(n: number) {
  const r = $('res'); r.hidden = false; resOff();
  r.onclick = () => {
    if (r.getAttribute('aria-pressed') === 'true') return follow(n);
    const c = demo(); r.setAttribute('aria-pressed', 'true'); label(r, 'Về thế ban đầu');
    run++; calmDown(); synth?.cancel(); pad([]); acts([]); $('extra').replaceChildren(); view.point(null); view.canDrag = false; view.allow = () => false;
    // thế đã xong: chặng 7 dừng ở góc về chỗ nhưng còn xoay sai, các chặng khác là thế ở cuối bài mẫu
    view.load(cur === 6 ? STAGES[6].setup! : [...c.setup, ...c.moves], focus()); tell(`Kết quả: ${lesson().goal}`);
  };
}

// ---- 2. Làm theo ----
/** Dẫn từng bước bằng mũi tên, khối đã được đặt sẵn. */
function steps(c: Case, end: () => void) {
  const all = c.moves; let i = 0;
  const show = () => { beads(i, c.groups); view.point(all[i]); one(all[i]); tell((i ? '' : c.hello ?? '') + (c.notes?.[i] ?? '') + say(all[i]) + (helps(all[i]) ? '.' + HELP : '')); if (helps(all[i])) { const at = i; void helpTurn(all[i], () => i === at); } };
  view.canDrag = true;
  view.allow = (m) => { const ok = same(m, all[i]); if (!ok) { view.shake(); tell('Chưa đúng, thử lại nhé. ' + say(all[i])); } return ok; };
  view.onMove = () => {
    if (++i < all.length) return show();
    beads(i, c.groups); view.point(null); view.canDrag = false; view.allow = () => false; view.hideNest(); pad([]); end();
  };
  show();
}
function follow(n = 0) {
  const L = lesson(), c = L.follow[n]; clear(); put(c); showResult(n);
  steps(c, () => {
    if (n + 1 < L.follow.length) { view.celebrate(); tell(L.between); return more('Làm tiếp', () => follow(n + 1)); }
    win(1); tell(L.followed); acts([{ t: 'Làm lại', f: () => follow() }, onward()]);
  });
}

// ---- Chơi tự do, có gợi ý tới khi xong cả khối ----
async function free(shuffle = false) {
  mode = 'free'; document.body.className = 'free'; clear(); tabs(); $('where').hidden = true; $('signs').hidden = false; $('signbtn').hidden = false; paintSigns();
  view.load([]); view.arrive(); view.canDrag = true; view.springBack = false;
  const me = run, undo: Move[] = []; let mixed = false, guide = new Guide(() => view.cube), leading = false;
  const stage = () => Math.min(8, Math.floor(guide.best / 10) + 1);
  const bar = () => { $('acts').firstElementChild?.classList.toggle('go', !mixed); $('acts').children[1]?.classList.toggle('go', mixed); $('extra').innerHTML = mixed ? `<p class="note">Chặng ${stage()} trong 8: ${STAGES[stage() - 1].name}</p><div class="bar">${STAGES.map((_, i) => `<i class="${i + 1 < stage() ? 'done' : i + 1 === stage() ? 'now' : ''}"></i>`).join('')}</div>` : ''; };
  const hint = () => { const m = guide.next(); if (!m) { leading = false; pad([]); return tell('Khối đang xong rồi. Bấm Trộn để chơi nhé.'); } leading = true; view.point(m); one(m); tell(say(m) + (helps(m) ? '.' + HELP : '')); if (helps(m)) void helpTurn(m, () => { const w = guide.next(); return !!w && same(w, m); }); };
  const after = (m: Move) => {
    const want = guide.next(), was = stage(), end = guide.did(m); view.point(null); pad([]);
    if (mixed && view.cube.solved()) { mixed = leading = false; bar(); view.celebrate(); return tell('Bạn giải xong cả khối rồi!'); }
    if (mixed) bar();
    if (mixed && stage() > was) { leading = false; view.celebrate(); return tell(stage() === 8 ? `Xong chặng ${was}! Chặng cuối: xoay các góc cho vàng lên trên.` : `Xong chặng ${was}! Tiếp theo: ${STAGES[stage() - 1].name}.`); }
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
    { t: 'Lùi', ic: 'undo', f: async () => { const m = undo[undo.length - 1]; if (!m || view.busy) return; const b = { ...m, q: 4 - m.q }; if (await view.turn(b, 1000)) { undo.pop(); after(b); } } },
    { t: 'Khối mới', ic: 'fresh', f: () => void free() },
  ]);
  if (shuffle) { await wait(900); if (me === run) await mix(); }
}

$('tab-map').onclick = $('where').onclick = drawMap; $('tab-free').onclick = () => void free();
const box = $<HTMLInputElement>('signs-on'); box.checked = saved.signs;
function paintSigns() { const b = $('signbtn'); b.setAttribute('aria-pressed', String(saved.signs)); box.checked = saved.signs; }
box.onchange = () => { saved.signs = box.checked; save(); view.showSigns(box.checked); paintSigns(); };
$('signbtn').onclick = () => { box.checked = !box.checked; box.onchange!(new Event('change')); };
const LOOK: Look = { action: '#7a35f0', edge: '#ffffff', ink: '#2c1470', quiet: '#9ca3c8', body: '#23263d' };
const L = $('lang');
const paintLang = () => { L.textContent = lang === 'vi' ? 'EN' : 'VI'; L.setAttribute('aria-label', lang === 'vi' ? 'English' : 'Tiếng Việt'); document.title = tr('Tự giải Rubik'); findVoice(); };
L.onclick = () => {
  setLang(lang === 'vi' ? 'en' : 'vi'); synth?.cancel(); paintLang();
  if (mode === 'lesson') open(cur, step); else if (mode === 'free') void free(false); else if (onHome) drawHome(); else drawMap();
  localize();
};
try { paintLang(); watchText(); view = new CubeView($('stage'), LOOK); view.onAnchor = (p) => { pin = p; placeTalk(); }; view.showSigns(saved.signs); if (saved.stars.some((r) => r.some(Boolean))) drawMap(); else drawHome(); }
catch (e) { console.error(e); $('nogl').hidden = false; $('panel').hidden = true; }
