// FANZA に出演者の記載が無い作品の女優名を、ファンの投稿サイトの公開情報から引く（data/identify.json）
//   node --env-file=.env scripts/identify.mjs            … 毎日の分（新しい作品と、見つからなかった作品の見直し）
//   IDENTIFY_MAX=20000 node --env-file=.env scripts/identify.mjs … まとめて（初回）
// 載せる条件：投稿サイトの作品の行に名前がある＋その名前が DMM の女優に実在する（女優検索 API で名前が一致）
// 取るのは名前と品番の対応だけ（文章・画像は取らない）。AV大全にある作品の品番だけを、1件ずつ間をあけて引く
// 削除依頼のあった作品は src/identify_block.json に入れる（ビルドで外す・ここでも引かない）
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { codeOf } from './lib/code.mjs';

const STORE = 'data/identify.json';
const BLOCK = 'src/identify_block.json';
const MAX = Number(process.env.IDENTIFY_MAX ?? 400);
const RECHECK_DAYS = 7; // 見つからなかった作品を見直す間隔
const RECHECK_UNTIL_DAYS = 120; // 発売からこの日数までは見直す（投稿は発売の後から増える）
const WAIT_SITE = 1500;
const WAIT_API = 1000;
const UA = 'Mozilla/5.0 (compatible; avtaizen-catalog/1.0; +https://avtaizen.com/about)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const daysAgo = (days) => jstDate(Date.now() - days * 86_400_000);
const read = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const decode = (text) => text.replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim();
const isPlaceholder = (name) => !name || /[＊*≥≤?？]|不明|unknown|^[-－ー\s]*$/i.test(name);

// 投稿サイトの検索結果から、品番（content_id）が一致する行の女優名を取る
export function namesFromSearch(html, cid) {
  for (const block of html.split('<article class="archive-list">').slice(1)) {
    if (!block.includes(`/${cid}/`)) continue;
    const li = block.match(/<li class="actress-name">([\s\S]*?)<\/li>/);
    if (!li) return [];
    return [...li[1].matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => decode(m[1])).filter((name) => !isPlaceholder(name));
  }
  return [];
}

async function fetchText(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': UA } });
      if (response.status === 404) return '';
      if (response.ok) return await response.text();
      if (response.status === 403 || response.status === 429) throw new Error(`stop ${response.status}`);
    } catch (error) {
      if (String(error.message).startsWith('stop')) throw error;
    }
    await sleep(5000 * (attempt + 1));
  }
  return '';
}

// DMM 女優検索 API で名前が一致する女優（「名前（旧名）」の形も名前の部分で一致とみる）
async function dmmActress(name, cache) {
  if (name in cache) return cache[name];
  const params = new URLSearchParams({ api_id: process.env.DMM_API_ID, affiliate_id: process.env.DMM_AFFILIATE_ID, keyword: name, hits: '20', output: 'json' });
  await sleep(WAIT_API);
  const json = await (await fetch(`https://api.dmm.com/affiliate/v3/ActressSearch?${params}`)).json().catch(() => ({}));
  const list = json?.result?.actress ?? [];
  const hit = list.find((a) => a.name === name) ?? list.find((a) => a.name.split('（')[0] === name);
  cache[name] = hit ? { id: String(hit.id), name: hit.name, ...(hit.ruby ? { ruby: hit.ruby } : {}) } : null;
  return cache[name];
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  const raw = read('data/works.json', { works: [] });
  const store = read(STORE, { updatedAt: '', works: {}, actresses: {} });
  const blocked = new Set(read(BLOCK, []));
  const today = jstDate();
  const recheckBefore = daysAgo(RECHECK_DAYS);
  const recentFrom = daysAgo(RECHECK_UNTIL_DAYS);

  const targets = raw.works
    .filter((work) => work.actresses.length === 0 && !blocked.has(work.cid) && work.date <= today)
    .filter((work) => {
      const entry = store.works[work.cid];
      if (!entry) return true;
      return entry.names.length === 0 && entry.checked < recheckBefore && work.date >= recentFrom;
    })
    .sort((a, b) => (store.works[a.cid] ? 1 : 0) - (store.works[b.cid] ? 1 : 0) || (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.date.localeCompare(a.date))
    .slice(0, MAX);

  let found = 0;
  let checked = 0;
  const save = () => {
    store.updatedAt = today;
    writeFileSync(`${STORE}.tmp`, JSON.stringify(store));
    renameSync(`${STORE}.tmp`, STORE);
  };
  try {
    for (const work of targets) {
      await sleep(WAIT_SITE);
      const html = await fetchText(`https://av-wiki.net/?s=${encodeURIComponent(codeOf(work.cid))}`);
      const names = [];
      for (const name of namesFromSearch(html, work.cid)) {
        const actress = await dmmActress(name, store.actresses);
        if (actress && !names.some((n) => n.id === actress.id)) names.push(actress);
      }
      store.works[work.cid] = { checked: today, names };
      checked++;
      if (names.length) found++;
      if (checked % 50 === 0) {
        save();
        console.log(`identify: ${checked}/${targets.length} 件を確認・${found} 件で名前あり`);
      }
    }
  } catch (error) {
    console.log(`identify: 途中で止めました（${error.message}）`);
  }
  save();
  console.log(`identify: ${checked} 件を確認・${found} 件で名前あり（全体で ${Object.values(store.works).filter((e) => e.names.length).length} 件）`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
