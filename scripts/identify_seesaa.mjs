// FANZA に出演者の記載が無く、av-wiki.net でも名前の無い作品を、もう1つのファンの wiki（seesaawiki.jp/av_name）の作品ページで引く（data/identify.json の seesaa）
//   node --env-file=.env scripts/identify_seesaa.mjs   … 時間の上限は IDENTIFY_SEESAA_MIN（既定 15 分。Actions の全件は workflows/identify.yml で 240）
// 取り方：作品ページ /av_name/d/品番 を1件ずつ（robots.txt で禁止されていない所）。2秒あける。取るのは og:description の「名前は、A・B。」の名前だけ
// 載せる条件は av-wiki と同じ：名前が DMM 女優検索で実在する。削除依頼のあった作品（src/identify_block.json）は引かない
// 引き直し：名前が無かった作品は、発売から90日以内なら14日おきにもう一度見る（後から特定されることがある）
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { codeOf } from './lib/code.mjs';
import { dmmActress, isPlaceholder } from './identify.mjs';

const STORE = 'data/identify.json';
const BLOCK = 'src/identify_block.json';
const BASE = 'https://seesaawiki.jp/av_name/d/';
const TIME_BUDGET_MS = Number(process.env.IDENTIFY_SEESAA_MIN ?? 15) * 60_000;
const WAIT = 2000;
const RECHECK_DAYS = 14;
const RECENT_DAYS = 90;
const UA = 'Mozilla/5.0 (compatible; avtaizen-catalog/1.0; +https://avtaizen.com/about)';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const read = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const daysAgo = (date) => (Date.now() - new Date(`${date}T00:00:00+09:00`).getTime()) / 86_400_000;

// 作品ページの og:description から名前の列を取る（「品番に出てるAV女優の名前は、A・B。」／未特定なら []）
export function namesFromPage(html, code) {
  const meta = html.match(/<meta property="og:description" content="([^"]*)"/)?.[1] ?? '';
  const match = meta.match(/に出てるAV女優の名前は、(.+?)。/);
  if (!meta.startsWith(code) || !match) return [];
  return match[1].split('・').map((name) => name.trim()).filter((name) => !isPlaceholder(name) && !/未特定/.test(name));
}

async function getPage(code) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(WAIT);
    try {
      const response = await fetch(`${BASE}${encodeURIComponent(code)}`, { headers: { 'User-Agent': UA } });
      if (response.status === 404) return '';
      if (response.status === 403 || response.status === 429) throw new Error(`stop ${response.status}`);
      if (response.ok) return new TextDecoder('euc-jp').decode(await response.arrayBuffer());
    } catch (error) {
      if (String(error.message).startsWith('stop')) throw error;
    }
    await sleep(5000 * (attempt + 1));
  }
  throw new Error('stop 取得に3回失敗');
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  const started = Date.now();
  const today = jstDate();
  const raw = read('data/works.json', { works: [] });
  const store = read(STORE, { works: {}, actresses: {}, tags: {} });
  store.seesaa ??= {};
  store.actresses ??= {};
  const blocked = new Set(read(BLOCK, []));
  const due = (work) => {
    const seen = store.seesaa[work.cid];
    if (!seen) return true;
    return seen.names.length === 0 && daysAgo(work.date) <= RECENT_DAYS && daysAgo(seen.checked) >= RECHECK_DAYS;
  };
  // 記載が無い・av-wiki に名前が無い・まだ見ていないか引き直しの時期の作品。新しい作品から
  const targets = raw.works
    .filter((w) => w.actresses.length === 0 && !blocked.has(w.cid) && !store.works?.[w.cid]?.names?.length && due(w))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  let seen = 0;
  let found = 0;
  const save = () => {
    store.seesaaPending = targets.length - seen;
    writeFileSync(`${STORE}.tmp`, JSON.stringify(store));
    renameSync(`${STORE}.tmp`, STORE);
  };
  try {
    for (const work of targets) {
      if (Date.now() - started > TIME_BUDGET_MS) break;
      const code = codeOf(work.cid);
      const html = await getPage(code);
      const names = [];
      for (const name of namesFromPage(html, code)) {
        const actress = await dmmActress(name, store.actresses);
        if (actress && !names.some((n) => n.id === actress.id)) names.push(actress);
      }
      store.seesaa[work.cid] = { checked: today, names };
      seen++;
      if (names.length) found++;
      if (seen % 100 === 0) {
        save();
        console.log(`identify_seesaa: ${seen}/${targets.length} 件・名前あり ${found} 件`);
      }
    }
  } catch (error) {
    console.log(`identify_seesaa: 途中で止めました（${error.message}）`);
  }
  save();
  console.log(`identify_seesaa: ${seen} 件を確認・名前あり ${found} 件・残り ${store.seesaaPending} 件（全体で ${Object.values(store.seesaa).filter((e) => e.names.length).length} 作品）`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
