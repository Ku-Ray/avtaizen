// 品番（content_id から作る）と、切った作品名も API の文字に数える（12-16）
// 独自性の検査（12-12 部門会議「独自性は大丈夫か」）：記録のページ（/series/・/actress/・/debut/・/hakusho/{x}）ごとに
//  ・API の文字の割合＝本文のうち、API から来た文字（作品名・女優名・メーカー・レーベル・監督・シリーズ名）の割合
//  ・自前の事実＝API の文字を除いた本文に出る数字の種類（日・作・本・人・%・年・か月・円・件）
//  ・近さ＝API の文字を除いた本文の4文字の重なり（Jaccard）。同じ種類のページどうし・全組
//  ・AV番付との近さ＝同じ女優の AV番付のページ（~/avbanzuke/dist/joyu/{id}.html があれば）
//  止める基準（MAX_API・MIN_FACTS・MAX_SIM）を超えたら止める
import { existsSync, readFileSync } from 'node:fs';
import { htmlFiles, pathOf } from './lib/walk.mjs';
import { codeOf } from './lib/code.mjs';

const MAX_API = Number(process.env.MAX_API ?? 0.6);
const MIN_FACTS = Number(process.env.MIN_FACTS ?? 25);
const MAX_SIM = Number(process.env.MAX_SIM ?? 0.8);
const k = JSON.parse(readFileSync('data/kiroku.json', 'utf8'));
const api = new Set();
const addRow = (w) => {
  if (!w) return;
  api.add(w.title); api.add(w.maker); api.add(w.label); api.add(codeOf(w.cid));
  // 12-16：途中で切った作品名（short()）も API の文字。切ると数えられず、女優ページが実は78%でも通っていた
  for (const n of [24, 26, 28, 34, 40, 48, 70]) if (w.title && w.title.length > n) api.add(w.title.slice(0, n));
  for (const a of w.actresses ?? []) api.add(a.name);
  for (const d of w.directors ?? []) api.add(d);
};
for (const s of k.series) { api.add(s.name); s.members.forEach((m) => api.add(m.name)); s.rows.forEach(addRow); s.picks?.forEach(addRow); s.actresses.forEach((a) => api.add(a.name)); s.directors.forEach((d) => api.add(d.name)); }
for (const a of k.actresses) { api.add(a.name); api.add(a.ruby); a.old.forEach((o) => api.add(o)); a.rows.forEach(addRow); [a.debut, a.next, a.latest].forEach(addRow); a.costars.forEach((c) => api.add(c.name)); a.series.forEach((x) => api.add(x.name)); a.directors.forEach((d) => api.add(d.name)); a.byYear.forEach((y) => y.makers.forEach((m) => api.add(m.name))); a.eras.forEach((e) => api.add(e.maker)); }
for (const d of k.debut) for (const r of d.rows) { addRow(r); api.add(r.actress.name); }
for (const h of k.hakusho) { h.top.forEach(addRow); h.makers.forEach((m) => api.add(m.name)); h.actressTop.forEach((a) => api.add(a.name)); }
const apiList = [...api].filter((t) => t && t.length >= 2).sort((a, b) => b.length - a.length);
const strip = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim();
const mainOf = (html) => strip(html.slice(html.indexOf('<main'), html.indexOf('</main>')));
const removeApi = (text) => { let t = text; for (const s of apiList) if (t.includes(s)) t = t.split(s).join(' '); return t.replace(/\s+/g, ' '); };
const grams = (t) => { const g = new Set(); const x = t.replace(/\s/g, ''); for (let i = 0; i + 4 <= x.length; i += 1) g.add(x.slice(i, i + 4)); return g; };
const jac = (a, b) => { let i = 0; for (const g of a) if (b.has(g)) i += 1; return i / (a.size + b.size - i || 1); };

const pages = [];
for (const file of htmlFiles('dist')) {
  const path = pathOf(file);
  const m = path.match(/^\/(series|actress|debut|hakusho)\/(.+)$/);
  if (!m) continue;
  const text = mainOf(readFileSync(file, 'utf8'));
  const own = removeApi(text);
  const len = text.replace(/\s/g, '').length;
  const ownLen = own.replace(/\s/g, '').length;
  const facts = new Set(own.match(/\d[\d,.]*\s*(?:日|作|本|人|%|年|か月|円|件|社|分|位)/g) ?? []).size;
  let banzuke = null;
  const bz = `${process.env.HOME}/avbanzuke/dist/joyu/${m[2]}.html`;
  if (m[1] === 'actress' && existsSync(bz)) banzuke = jac(grams(own), grams(removeApi(mainOf(readFileSync(bz, 'utf8')))));
  pages.push({ path, type: m[1], apiShare: 1 - ownLen / len, facts, g: grams(own), banzuke, len });
}
const bad = [];
const out = {};
for (const type of ['series', 'actress', 'debut', 'hakusho']) {
  const list = pages.filter((p) => p.type === type);
  if (!list.length) continue;
  let maxSim = 0, pair = '';
  const sims = [];
  for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
    const s = jac(list[i].g, list[j].g); sims.push(s);
    if (s > maxSim) { maxSim = s; pair = `${list[i].path} × ${list[j].path}`; }
  }
  sims.sort((a, b) => a - b);
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  const bzs = list.map((p) => p.banzuke).filter((x) => x != null);
  out[type] = { pages: list.length, apiShare: { median: med(list.map((p) => p.apiShare)).toFixed(2), max: Math.max(...list.map((p) => p.apiShare)).toFixed(2) }, facts: { min: Math.min(...list.map((p) => p.facts)), median: med(list.map((p) => p.facts)) }, sim: { median: sims.length ? sims[Math.floor(sims.length / 2)].toFixed(2) : '-', max: maxSim.toFixed(2), pair }, banzuke: bzs.length ? { n: bzs.length, max: Math.max(...bzs).toFixed(2) } : null, chars: med(list.map((p) => p.len)) };
  for (const p of list) {
    if (p.apiShare > MAX_API) bad.push(`${p.path} API の文字 ${(p.apiShare * 100).toFixed(0)}%`);
    if (p.facts < MIN_FACTS) bad.push(`${p.path} 自前の事実 ${p.facts}`);
  }
  if (maxSim > MAX_SIM) bad.push(`${type} 近すぎる組 ${maxSim.toFixed(2)}（${pair}）`);
}
console.log(JSON.stringify(out, null, 1));
if (process.argv.includes('--report')) process.exit(0);
for (const b of bad.slice(0, 20)) console.error(`originality: ${b}`);
if (bad.length) { console.error(`originality: ${bad.length}件 外れ`); process.exit(1); }
console.log('originality: OK');
