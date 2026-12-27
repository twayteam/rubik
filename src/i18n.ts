import { EN } from './en';
export type Lang = 'vi' | 'en';
const saved = (() => { try { return localStorage.getItem('goc-lang'); } catch { return null; } })();
export let lang: Lang = saved === 'en' || saved === 'vi' ? saved : /^vi/i.test(navigator.language) ? 'vi' : 'en';
export function setLang(l: Lang) { lang = l; try { localStorage.setItem('goc-lang', l); } catch { /* không lưu được */ } document.documentElement.lang = l; }
const SENT = /[^.!?…:]+[.!?…:]*/g;
const PAT: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Chặng (\d+) trong 8: (.+)$/, (m) => `Stage ${m[1]} of 8: ${tr(m[2])}`],
  [/^Còn (\d+) chặng nữa là xong cả khối!$/, (m) => `${m[1]} more stage${m[1] === '1' ? '' : 's'} and the cube is solved!`],
  [/^Xong chặng (\d+)! Tiếp theo: (.+)\.$/, (m) => `Stage ${m[1]} done! Next: ${tr(m[2])}.`],
  [/^Xong chặng (\d+)! Chặng cuối: xoay các góc cho vàng lên trên\.$/, (m) => `Stage ${m[1]} done! Last stage: turn the corners until yellow faces up.`],
  [/^Làm 4 bước này (\d+) lần\.$/, (m) => `Do these 4 moves ${m[1]} times.`],
  [/^Đó là (tâm|cạnh|góc)\.$/, (m) => `That is a ${tr(m[1])}.`],
  [/^(\d+)\. (.+)$/, (m) => `${m[1]}. ${tr(m[2])}`],
];
function one(k: string): string {
  if (EN[k]) return EN[k];
  for (const [re, f] of PAT) { const m = k.match(re); if (m) return f(m); }
  const end = k.match(/[.!?…:]$/)?.[0];
  if (end && EN[k.slice(0, -1)]) return EN[k.slice(0, -1)] + end;
  return k;
}
/** Dịch một chuỗi tiếng Việt. Trả nguyên văn khi đang ở tiếng Việt hoặc chưa có bản dịch. */
export function tr(s: string): string {
  if (lang === 'vi' || !s) return s;
  const t = s.trim(), lead = s.slice(0, s.length - s.trimStart().length), tail = s.slice(s.trimEnd().length);
  const whole = one(t); if (whole !== t) return lead + whole + tail;
  return lead + (t.match(SENT) ?? [t]).map((p) => one(p.trim())).filter(Boolean).join(' ') + tail;
}

/** Dịch mọi chữ trên trang, và tự dịch tiếp khi chữ đổi. Gốc tiếng Việt được nhớ để đổi lại được. */
const seen = new WeakMap<Text, { vi: string; shown: string }>();
function fix(n: Text) {
  const r = seen.get(n); let vi = n.data;
  if (r && n.data === r.shown) vi = r.vi;
  const shown = tr(vi); seen.set(n, { vi, shown }); if (n.data !== shown) n.data = shown;
}
export function localize(root: Node = document.body) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n: Node | null;
  while ((n = w.nextNode())) if ((n as Text).data.trim()) fix(n as Text);
}
export function watchText() {
  localize();
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') { if (m.target.nodeType === 3 && (m.target as Text).data.trim()) fix(m.target as Text); } else m.addedNodes.forEach((a) => { if (a.nodeType === 3) { if ((a as Text).data.trim()) fix(a as Text); } else localize(a); }); } })
    .observe(document.body, { childList: true, subtree: true, characterData: true });
}
