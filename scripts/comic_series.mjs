// 漫画のシリーズ（/comic/series/{id}）：巻の一覧・最新刊・次の巻の発売日。data/comic.json に出てくるシリーズを API（article=series）で引いて data/comic_series.json に置く
//   node --env-file=.env scripts/comic_series.mjs   … 毎日（comic.mjs の後）
// 狙う語＝「{シリーズ名} 最新刊／最新巻 発売日」「{シリーズ名} 続き」（12-09 実SERP：書店・ベルアラート・FANZA の作品ページが上位）
// ページを作るのは2冊以上あるシリーズだけ（FANZA は特典版・単行本ごとに別シリーズのことが多く、1冊だと巻の一覧にならない）
// 取る順：初めてのシリーズ → 2冊以上（古い確認から）→ 1冊で7日以上たったもの。1回の上限 BUDGET_MIN 分
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { comicResult, jstDate, ngText, normalizeBook, safeBook } from './lib/comic-api.mjs';

const BUDGET_MIN = Number(process.env.SERIES_BUDGET_MIN ?? 25);
const FILE = 'data/comic_series.json';
const DAY = 86_400_000;

function seen() {
  const comic = JSON.parse(readFileSync('data/comic.json', 'utf8'));
  const out = new Map();
  for (const lists of [comic.all, ...Object.values(comic.genres ?? {})]) {
    for (const books of Object.values(lists)) for (const book of books) if (book.series && !ngText(book.series.name)) out.set(book.series.id, book.series.name);
  }
  return out;
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  const store = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { series: {} };
  const now = Date.now();
  for (const [id, name] of seen()) if (!store.series[id]) store.series[id] = { id, name, total: 0, checkedAt: '' };
  const age = (entry) => (entry.checkedAt ? now - Date.parse(entry.checkedAt) : Infinity);
  const queue = Object.values(store.series)
    .filter((entry) => !entry.checkedAt || entry.books?.length >= 2 ? age(entry) > DAY / 2 : age(entry) > 7 * DAY)
    .sort((a, b) => (!a.checkedAt ? -1 : !b.checkedAt ? 1 : 0) || (b.books?.length >= 2) - (a.books?.length >= 2) || age(b) - age(a));
  const deadline = now + BUDGET_MIN * 60_000;
  let done = 0;
  for (const entry of queue) {
    if (Date.now() > deadline) break;
    const result = await comicResult({ article: 'series', article_id: entry.id, sort: 'date' });
    const books = (result.items ?? []).map(normalizeBook).filter(safeBook).filter((book) => book.series?.id === entry.id);
    entry.total = Number(result.total_count) || books.length;
    entry.books = books.map(({ series, ...book }) => book);
    if (books[0]?.series?.name) entry.name = books[0].series.name;
    entry.checkedAt = new Date().toISOString();
    done += 1;
    if (done % 50 === 0) writeFileSync(FILE, JSON.stringify(store));
  }
  store.updatedAt = new Date().toISOString();
  writeFileSync(`${FILE}.tmp`, JSON.stringify(store));
  renameSync(`${FILE}.tmp`, FILE);
  const all = Object.values(store.series);
  const today = jstDate();
  console.log(`comic_series: 今回 ${done}/${queue.length} 件・全 ${all.length}・2冊以上 ${all.filter((s) => s.books?.length >= 2).length}・次の巻が決まっている ${all.filter((s) => s.books?.some((b) => b.date > today)).length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
