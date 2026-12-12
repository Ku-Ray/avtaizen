// 過去分の取得（AV大全「つながりと記録」12-12）
//   女優：node --env-file=.env scripts/history.mjs actress [人数=300]
//   シリーズ：node --env-file=.env scripts/history.mjs series [本数=400]
//   ID を指定：node --env-file=.env scripts/history.mjs actress-id 1234 5678 / series-id 2704
// works.json（直近1年）の人気で上から選び、ItemList の article=actress|series で全期間を取る。
// data/history/{actress|series}/{id}.json に保存（data/ は公開フォルダの外・規約 第9条1項(8)）。7日以内に取ったものは飛ばす。
// 1リクエストごとに1秒あける
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { normalize } from './fetch.mjs';
import { seriesExcluded } from './lib/kiroku.mjs';

const ENDPOINT = 'https://api.dmm.com/affiliate/v3/ItemList';
const HITS = 100;
const MAX_OFFSET = 50000;
const FRESH_DAYS = 7;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchArticle(article, id) {
  const { DMM_API_ID: apiId, DMM_AFFILIATE_ID: affiliateId } = process.env;
  if (!apiId || !affiliateId) throw new Error('.env に DMM_API_ID と DMM_AFFILIATE_ID がありません');
  const items = [];
  for (let offset = 1; offset <= MAX_OFFSET; offset += HITS) {
    const params = new URLSearchParams({ api_id: apiId, affiliate_id: affiliateId, site: 'FANZA', service: 'digital', floor: 'videoa', sort: 'date', article, article_id: String(id), hits: String(HITS), offset: String(offset), output: 'json' });
    let result;
    for (let attempt = 1; ; attempt += 1) {
      try {
        const response = await fetch(`${ENDPOINT}?${params}`, { signal: AbortSignal.timeout(60_000) });
        if (!response.ok) throw new Error(`API ${response.status}`);
        ({ result } = await response.json());
        break;
      } catch (error) {
        if (attempt >= 4) throw error;
        await sleep(5000 * attempt);
      }
    }
    const got = result.items ?? [];
    items.push(...got);
    await sleep(1000);
    if (got.length < HITS || items.length >= Number(result.total_count ?? 0)) break;
  }
  return items;
}

// 記録に要る値だけ残す（説明文は元から無い・サンプル画像は持たない）
const slim = (item, now) => {
  const { samples, url, deliveries, fetched, ...rest } = normalize(item, now);
  return rest;
};

const score = (rank) => 1 / Math.sqrt(rank ?? 30000);

function pickActresses(works, count) {
  const map = new Map();
  for (const work of works) {
    if (work.floor) continue;
    for (const actress of work.actresses) map.set(actress.id, (map.get(actress.id) ?? 0) + score(work.rank));
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([id]) => id);
}

function pickSeries(works, count) {
  const map = new Map();
  for (const work of works) {
    if (work.floor || !work.series || seriesExcluded(work.series.name)) continue;
    map.set(work.series.id, (map.get(work.series.id) ?? 0) + score(work.rank));
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([id]) => id);
}

async function main() {
  const [mode = 'actress', ...args] = process.argv.slice(2);
  const article = mode.startsWith('series') ? 'series' : 'actress';
  let ids;
  if (mode.endsWith('-id')) ids = args;
  else {
    const { works } = JSON.parse(readFileSync('data/works.json', 'utf8'));
    const count = Number(args[0] ?? (article === 'series' ? 400 : 300));
    ids = article === 'series' ? pickSeries(works, count) : pickActresses(works, count);
  }
  const dir = `data/history/${article}`;
  mkdirSync(dir, { recursive: true });
  let done = 0;
  let skipped = 0;
  let total = 0;
  for (const id of ids) {
    const file = `${dir}/${id}.json`;
    if (existsSync(file) && Date.now() - statSync(file).mtimeMs < FRESH_DAYS * 86_400_000) {
      skipped += 1;
      continue;
    }
    try {
      const now = new Date();
      const items = (await fetchArticle(article, id)).map((item) => slim(item, now));
      writeFileSync(`${file}.tmp`, JSON.stringify({ id, fetched: now.toISOString().slice(0, 10), works: items }));
      renameSync(`${file}.tmp`, file);
      done += 1;
      total += items.length;
      if (done % 20 === 0) console.log(`  ${article} ${done + skipped}/${ids.length}（作品 ${total}）`);
    } catch (error) {
      console.error(`${article} ${id} を取れませんでした`, error.message);
    }
  }
  console.log(`${article}：取得 ${done}・飛ばした ${skipped}・作品 ${total}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
