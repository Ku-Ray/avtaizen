// 長く残す台帳（12-17 Ray OK）：毎朝の控え（data/archive・14日で消える）から「前の記録日から変わった所だけ」を data/ledger/ に書き足す
//   data/ledger/works/YYYY-MM-DD.json.gz   最初の日＝base（全作品）・次の日から＝diff（added／changed／removed）
//   data/ledger/actress/YYYY-MM-DD.json.gz 女優プロフィール。同じく最初＝base・次から＝変わった人だけ
// node scripts/ledger.mjs          … まだ無い日を全部作る（直近の日は作り直す）→ 最初から積み直して今日の控えと一致するか確かめる（違えば失敗）
// 控えを消してよいか（fetch.mjs が使う）＝その日と次の記録日の台帳がそろっているときだけ canDrop が true
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const ARCHIVE = 'data/archive';
const WORKS = 'data/ledger/works';
const ACTRESS = 'data/ledger/actress';
const days = (dir) => (existsSync(dir) ? readdirSync(dir).filter((n) => /^\d{4}-\d\d-\d\d\.json\.gz$/.test(n)).map((n) => n.slice(0, 10)).sort() : []);
const read = (dir, day) => JSON.parse(gunzipSync(readFileSync(`${dir}/${day}.json.gz`)));
const write = (dir, day, value) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${day}.tmp`, gzipSync(JSON.stringify(value), { level: 9 }));
  renameSync(`${dir}/${day}.tmp`, `${dir}/${day}.json.gz`);
};
const ref = (r) => (r?.id ? `${r.id}|${r.name}` : null);
const refs = (list) => (list ?? []).map(ref).sort();
// 残す項目（画像・URL は cid から作れる・順位は AV番付の台帳・安い順の価格は prices.sqlite にもある）
const slim = (w) => ({
  title: w.title, date: w.date, minutes: w.minutes ?? null, floor: w.floor ?? null,
  actresses: refs(w.actresses), directors: refs(w.directors), maker: ref(w.maker), label: ref(w.label), series: ref(w.series), genres: refs(w.genres),
  price: w.price ?? null, listPrice: w.listPrice ?? null, deliveries: (w.deliveries ?? []).map((d) => `${d.type}:${d.price}`).sort(),
  subscription: !!w.subscription, reviewCount: w.reviewCount ?? 0, reviewAverage: w.reviewAverage ?? null,
});
const toMap = (works) => Object.fromEntries(works.map((w) => [w.cid, slim(w)]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function diff(before, after) {
  const out = { added: {}, changed: {}, removed: [] };
  for (const [id, now] of Object.entries(after)) {
    const old = before[id];
    if (!old) { out.added[id] = now; continue; }
    const c = {};
    for (const k of new Set([...Object.keys(old), ...Object.keys(now)])) if (!same(old[k] ?? null, now[k] ?? null)) c[k] = now[k] ?? null;
    if (Object.keys(c).length) out.changed[id] = c;
  }
  for (const id of Object.keys(before)) if (!after[id]) out.removed.push(id);
  return out;
}
export function replay(dir, until = '9999') {
  let state = {};
  for (const day of days(dir).filter((d) => d <= until)) {
    const e = read(dir, day);
    if (e.type === 'base') { state = e.items; continue; }
    Object.assign(state, e.added);
    for (const [id, c] of Object.entries(e.changed)) state[id] = { ...state[id], ...c };
    for (const id of e.removed) delete state[id];
  }
  return state;
}
const differ = (a, b) => { const d = diff(a, b); return Object.keys(d.added).length + Object.keys(d.changed).length + d.removed.length; };

// 控えを消してよい日か：その日と、次の記録日の台帳がある
export function canDrop(day) {
  const have = new Set(days(WORKS));
  const next = days(ARCHIVE).find((d) => d > day);
  return have.has(day) && !!next && have.has(next);
}

function main() {
  const archived = days(ARCHIVE);
  if (!archived.length) throw new Error('ledger: 控え（data/archive）がありません');
  const done = new Set(days(WORKS));
  const latest = archived.at(-1);
  let prev = null;
  for (const [i, day] of archived.entries()) {
    const need = !done.has(day) || (day === latest && i > 0);
    if (need) {
      const now = toMap(read(ARCHIVE, day));
      // 前の記録日は台帳を積み直した状態から（控えがもう無くてもつながる）
      const base = !done.size && i === 0;
      if (base) write(WORKS, day, { day, type: 'base', items: now });
      else {
        const earlier = days(WORKS).filter((d) => d < day).at(-1);
        if (!earlier) throw new Error(`ledger: ${day} より前の台帳がありません`);
        prev ??= replay(WORKS, earlier);
        const d = diff(prev, now);
        write(WORKS, day, { day, type: 'diff', from: earlier, ...d });
        console.log(`ledger: ${day} 追加 ${Object.keys(d.added).length}・変化 ${Object.keys(d.changed).length}・なくなった ${d.removed.length}`);
      }
      prev = now;
    } else prev = null;
  }
  const bad = differ(replay(WORKS), toMap(read(ARCHIVE, latest)));
  if (bad) throw new Error(`ledger: 積み直した台帳と ${latest} の控えが ${bad}件違います`);
  // 女優プロフィール（その日の値を、前の台帳と比べる）
  const file = 'data/actresses.json';
  if (existsSync(file)) {
    const now = JSON.parse(readFileSync(file, 'utf8')).actresses ?? {};
    const earlier = days(ACTRESS).filter((d) => d < latest).at(-1);
    if (!earlier) write(ACTRESS, latest, { day: latest, type: 'base', items: now });
    else {
      const d = diff(replay(ACTRESS, earlier), now);
      if (Object.keys(d.added).length + Object.keys(d.changed).length + d.removed.length || days(ACTRESS).includes(latest)) write(ACTRESS, latest, { day: latest, type: 'diff', from: earlier, ...d });
    }
    if (differ(replay(ACTRESS), now)) throw new Error('ledger: 女優の台帳が今の値と違います');
  }
  console.log(`ledger: OK 作品 ${days(WORKS).length}日分（${days(WORKS)[0]}〜${latest}）・女優 ${days(ACTRESS).length}回分・積み直しは控えと一致`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
