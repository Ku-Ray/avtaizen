// FANZA に出演者の記載が無い作品の女優名を、ファンの投稿サイト（av-wiki.net）の公開情報から引く（data/identify.json）
//   node --env-file=.env scripts/identify.mjs              … 毎日：前回から更新された投稿だけ（REST API・新しい順に100件ずつ）
//   IDENTIFY_BACKFILL=1 node --env-file=.env scripts/identify.mjs … まとめて：カタログの期間（直近 BACKFILL_DAYS 日）の投稿を全部
//     途中で止まっても store.backfill（after・次のページ）から続ける。終わると done。時間の上限は IDENTIFY_BUDGET_MIN（Actions は workflows/identify.yml）
// 取り方：WordPress の REST API（/wp-json/wp/v2/posts と tags）。robots.txt で禁止されていない。1回ごとに間をあける
//   検索ページを1作品ずつ引くより相手の負担が軽い（100件で1回）
// 載せる条件：投稿の品番（slug）が AV大全の「記載の無い作品」と一致＋タグ（女優名）が DMM 女優検索で実在する
// 取るのは品番と名前の対応だけ（文章・画像は取らない）。削除依頼のあった作品は src/identify_block.json（ここでも引かない）
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { codeOf } from './lib/code.mjs';

const STORE = 'data/identify.json';
const BLOCK = 'src/identify_block.json';
const BASE = 'https://av-wiki.net/wp-json/wp/v2';
const BACKFILL_DAYS = Number(process.env.BACKFILL_DAYS ?? 400);
const TIME_BUDGET_MS = Number(process.env.IDENTIFY_BUDGET_MIN ?? 15) * 60_000; // 毎日の分の上限時間（Actions の中で止まらないように）
const WAIT = 1500;
const UA = 'Mozilla/5.0 (compatible; avtaizen-catalog/1.0; +https://avtaizen.com/about)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const read = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const decode = (text) => String(text).replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim();
export const isPlaceholder = (name) => !name || /[＊*≥≤?？]|不明|unknown|^[-－ー\s]*$/i.test(name);
// 投稿の slug（例 prin-069・prin-069-2）→ 品番の小文字
export const codeFromSlug = (slug) => decodeURIComponent(slug).toLowerCase().replace(/-\d$/, '');

async function getJson(path) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(WAIT);
    try {
      const response = await fetch(`${BASE}${path}`, { headers: { 'User-Agent': UA } });
      if (response.status === 400) return { list: [], pages: 0 }; // ページの終わり
      if (response.status === 403 || response.status === 429) throw new Error(`stop ${response.status}`);
      if (response.ok) return { list: await response.json(), pages: Number(response.headers.get('x-wp-totalpages') ?? 0) };
    } catch (error) {
      if (String(error.message).startsWith('stop')) throw error;
    }
    await sleep(5000 * (attempt + 1));
  }
  throw new Error('stop 取得に3回失敗');
}

// DMM 女優検索 API で名前が一致する女優（「名前（旧名）」の形も名前の部分で一致とみる）
export async function dmmActress(name, cache) {
  if (name in cache) return cache[name];
  const params = new URLSearchParams({ api_id: process.env.DMM_API_ID, affiliate_id: process.env.DMM_AFFILIATE_ID, keyword: name, hits: '20', output: 'json' });
  await sleep(1000);
  const json = await (await fetch(`https://api.dmm.com/affiliate/v3/ActressSearch?${params}`)).json().catch(() => undefined);
  if (!json?.result) return null; // 取れなかったときは覚えない（次の回にもう一度）
  const list = json.result.actress ?? [];
  const hit = list.find((a) => a.name === name) ?? list.find((a) => a.name.split('（')[0] === name);
  cache[name] = hit ? { id: String(hit.id), name: hit.name, ...(hit.ruby ? { ruby: hit.ruby } : {}) } : null;
  return cache[name];
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  const started = Date.now();
  const backfill = process.env.IDENTIFY_BACKFILL === '1';
  const raw = read('data/works.json', { works: [] });
  const store = read(STORE, { updatedAt: '', since: '', works: {}, actresses: {}, tags: {} });
  store.tags ??= {};
  store.actresses ??= {};
  const blocked = new Set(read(BLOCK, []));
  const today = jstDate();
  // 品番の小文字 → 記載の無い作品の content_id
  const targets = new Map(raw.works.filter((w) => w.actresses.length === 0 && !blocked.has(w.cid)).map((w) => [codeOf(w.cid).toLowerCase(), w.cid]));

  if (backfill && (!store.backfill || store.backfill.done)) store.backfill = { after: new Date(Date.now() - BACKFILL_DAYS * 86_400_000).toISOString().slice(0, 19), page: 1, done: false, started: new Date().toISOString() };
  const query = backfill
    ? `orderby=date&order=desc&after=${store.backfill.after}`
    : `orderby=modified&order=desc&modified_after=${(store.since || new Date(Date.now() - 3 * 86_400_000).toISOString()).slice(0, 19)}`;
  const runStart = new Date().toISOString();
  let page = Number(process.env.IDENTIFY_FROM_PAGE ?? (backfill ? store.backfill.page : 1));
  let pages = Infinity;
  let seen = 0;
  let found = 0;
  let complete = false;
  const save = () => {
    store.updatedAt = today;
    if (backfill) store.backfill.page = page;
    writeFileSync(`${STORE}.tmp`, JSON.stringify(store));
    renameSync(`${STORE}.tmp`, STORE);
  };
  try {
    while (page <= pages) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      const { list, pages: total } = await getJson(`/posts?per_page=100&page=${page}&_fields=slug,tags&${query}`);
      pages = total;
      if (!list.length) { complete = true; break; }
      const hits = list.map((post) => ({ cid: targets.get(codeFromSlug(post.slug)), tags: post.tags ?? [] })).filter((row) => row.cid);
      const unknownTags = [...new Set(hits.flatMap((row) => row.tags))].filter((id) => !(id in store.tags));
      for (let i = 0; i < unknownTags.length; i += 100) {
        const { list: tags } = await getJson(`/tags?per_page=100&include=${unknownTags.slice(i, i + 100).join(',')}&_fields=id,name`);
        for (const tag of tags) store.tags[tag.id] = decode(tag.name);
      }
      for (const row of hits) {
        const names = [];
        for (const id of row.tags) {
          const name = store.tags[id];
          if (isPlaceholder(name)) continue;
          const actress = await dmmActress(name, store.actresses);
          if (actress && !names.some((n) => n.id === actress.id)) names.push(actress);
        }
        store.works[row.cid] = { checked: today, names };
        if (names.length) found++;
      }
      seen += list.length;
      if (page % 10 === 0) {
        save();
        console.log(`identify: ${page}/${pages} ページ・投稿 ${seen} 件・名前あり ${found} 件`);
      }
      if (page >= pages) complete = true;
      page++;
      if (backfill) store.backfill.page = page;
    }
  } catch (error) {
    console.log(`identify: 途中で止めました（${error.message}・${page} ページ目）`);
  }
  if (complete && backfill) {
    store.backfill.done = true;
    store.since = store.backfill.started; // 全件を取り始めた時から後の更新は、毎日の分で拾う
  } else if (complete) store.since = runStart; // 最後まで見たときだけ、次の回はここから更新分を見る
  save();
  if (backfill) console.log(`identify: backfill ${store.backfill.done ? '完了' : `続きは ${store.backfill.page} ページ目から`}`);
  console.log(`identify: 投稿 ${seen} 件を確認・名前あり ${found} 件（全体で ${Object.values(store.works).filter((e) => e.names.length).length} 作品）`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
