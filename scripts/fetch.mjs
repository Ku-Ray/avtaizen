// DMM Webサービス API から作品を取って data/works.json に貯める（AV大全）
//   全件：node --env-file=.env scripts/fetch.mjs full    … 直近 DAYS 日＋発売前を人気順で全部（人気の順位もここで付く）
//   毎日：node --env-file=.env scripts/fetch.mjs daily   … full と同じく全部取る（価格の記録を全作品で毎日つけるため）。見放題の一覧は7日おき
//   手早く：node --env-file=.env scripts/fetch.mjs quick … 直近45日＋発売前を新しい順で取り直す＋古い月を1つずつ回して取り直す（価格の記録は取れた作品だけ）
// data/ は gitignore・公開フォルダの外（DMM API 規約 第9条1項(8)：取得データを公開の場所に置かない）
// 1リクエストごとに1秒あける
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { slugFor } from './lib/code.mjs';
import { openPrices, recordPrices } from './lib/prices.mjs';
import { canDrop } from './ledger.mjs';

const ENDPOINT = 'https://api.dmm.com/affiliate/v3/ItemList';
const HITS = 100;
const MAX_OFFSET = 50000; // API の offset の上限
const DAYS = Number(process.env.CATALOG_DAYS ?? 365); // カタログに入れる過去の日数（inode の予算で決める。README）
// 素人（videoc）：品番の検索が「誰が出てる？」で今の作品ページと同じ形（12-09 部門会議）。inode を見て直近180日から
const AMATEUR = 'videoc';
const AMATEUR_DAYS = Number(process.env.AMATEUR_DAYS ?? 180);
const STORE = 'data/works.json';
const SLUGS = 'data/slugs.json';
const SUBSCRIPTION = 'data/subscription.json'; // 見放題ch デラックス（monthly/premium）に入っている作品の content_id
const SUBSCRIPTION_DAYS = 7; // 見放題の一覧を取り直す間隔

const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const number = (value) => {
  const match = String(value ?? '').replaceAll(',', '').match(/\d+/);
  return match ? Number(match[0]) : undefined;
};
const minutes = (volume) => {
  const text = String(volume ?? '');
  const clock = text.match(/^(\d+):(\d+)/);
  return clock ? Number(clock[1]) * 60 + Number(clock[2]) : number(text);
};
const ref = (list) => (list?.[0] ? { id: String(list[0].id), name: list[0].name } : undefined);
const refs = (list) => (list ?? []).map((entry) => ({ id: String(entry.id), name: entry.name, ...(entry.ruby ? { ruby: entry.ruby } : {}) }));

export function normalize(item, now = new Date(), subscription = new Set(), floor = 'videoa') {
  const info = item.iteminfo ?? {};
  const sample = item.sampleMovieURL ?? {};
  const campaign = (item.campaign ?? []).find((row) => new Date(row.date_begin) <= now && now <= new Date(row.date_end));
  return {
    cid: item.content_id,
    title: item.title,
    url: item.affiliateURL,
    date: item.date?.slice(0, 10),
    minutes: minutes(item.volume),
    actresses: refs(info.actress),
    directors: refs(info.director),
    maker: ref(info.maker),
    label: ref(info.label),
    series: ref(info.series),
    genres: refs(info.genre).map(({ id, name }) => ({ id, name })),
    price: number(item.prices?.price),
    listPrice: number(item.prices?.list_price),
    priceFrom: /[~〜]/.test(String(item.prices?.price ?? '')),
    deliveries: (item.prices?.deliveries?.delivery ?? []).map((row) => ({ type: row.type, price: number(row.price) })),
    sale: campaign ? { title: campaign.title, begin: campaign.date_begin, end: campaign.date_end } : undefined,
    subscription: subscription.has(item.content_id),
    reviewCount: item.review?.count ?? 0,
    reviewAverage: item.review ? Number(item.review.average) : undefined,
    image: item.imageURL?.large ?? item.imageURL?.small,
    thumb: item.imageURL?.small ?? item.imageURL?.large,
    samples: item.sampleImageURL?.sample_l?.image ?? item.sampleImageURL?.sample_s?.image ?? [],
    movie: sample.size_720_480 ?? sample.size_644_414 ?? sample.size_560_360 ?? sample.size_476_306,
    fetched: jstDate(now.getTime()),
    ...(floor !== 'videoa' ? { floor } : {}),
  };
}

async function fetchRange({ sort, from, to, service = 'digital', floor = 'videoa' }) {
  const { DMM_API_ID: apiId, DMM_AFFILIATE_ID: affiliateId } = process.env;
  if (!apiId || !affiliateId) throw new Error('.env に DMM_API_ID と DMM_AFFILIATE_ID がありません');
  const items = [];
  let total = 0;
  for (let offset = 1; offset <= MAX_OFFSET; offset += HITS) {
    const params = new URLSearchParams({ api_id: apiId, affiliate_id: affiliateId, site: 'FANZA', service, floor, sort, hits: String(HITS), offset: String(offset), output: 'json' });
    if (from) params.set('gte_date', `${from}T00:00:00`);
    if (to) params.set('lte_date', `${to}T23:59:59`);
    let result;
    for (let attempt = 1; ; attempt += 1) {
      try {
        const response = await fetch(`${ENDPOINT}?${params}`);
        if (!response.ok) throw new Error(`API ${response.status}`);
        ({ result } = await response.json());
        break;
      } catch (error) {
        if (attempt >= 4) throw error;
        await new Promise((resolve) => setTimeout(resolve, 5000 * attempt));
      }
    }
    total = Number(result.total_count ?? 0);
    items.push(...(result.items ?? []));
    if ((result.items ?? []).length < HITS || items.length >= total) break;
    if (offset % 2000 === 1) console.log(`  ${sort} ${from ?? ''}〜${to ?? ''}：${items.length}/${total}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  return { items, total };
}

// since〜today を月ごとの [from, to] に分ける
const monthSpans = (since, today) => {
  const spans = [];
  for (let d = new Date(`${since.slice(0, 7)}-01T00:00:00Z`); d.toISOString().slice(0, 10) <= today; d.setUTCMonth(d.getUTCMonth() + 1, 1)) {
    const first = d.toISOString().slice(0, 10);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    spans.push([first < since ? since : first, last]);
  }
  return spans;
};
const load = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const save = (file, data) => {
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
};

async function main() {
  const mode = process.argv[2] ?? 'daily';
  mkdirSync('data/archive', { recursive: true });
  const store = load(STORE, { updatedAt: '', rankedAt: '', works: [] });
  // 保管データを取れずに空のまま毎日の取得をすると、少ない件数で上書きしてしまう → 空なら full だけ許す
  if (mode !== 'full' && store.works.length === 0) throw new Error('data/works.json が空です。サーバーの保管データ（~/avtaizen-data）を取ってから流すか、full で取り直してください');
  const byCid = new Map(store.works.map((work) => [work.cid, work]));
  const slugs = load(SLUGS, {});
  const now = new Date();
  const today = jstDate();
  const since = jstDate(Date.now() - DAYS * 86_400_000);
  const sinceAmateur = jstDate(Date.now() - AMATEUR_DAYS * 86_400_000);
  // 見放題の一覧（7日おき。取れなかったら前の一覧のまま）
  const sub = load(SUBSCRIPTION, { fetched: '', cids: [] });
  if (mode !== 'quick' && (!sub.fetched || Date.parse(today) - Date.parse(sub.fetched) >= SUBSCRIPTION_DAYS * 86_400_000)) {
    try {
      // 1年分は API の offset の上限（5万）を超えるので、月ごとに取る
      const items = [];
      for (const [from, to] of monthSpans(since, today)) items.push(...(await fetchRange({ sort: 'date', from, to, service: 'monthly', floor: 'premium' })).items);
      if (items.length >= sub.cids.length * 0.8) Object.assign(sub, { fetched: today, cids: [...new Set(items.map((item) => item.content_id))] });
      save(SUBSCRIPTION, sub);
      console.log(`見放題：${sub.cids.length}件`);
    } catch (error) {
      console.error('見放題の一覧を取れませんでした（前の一覧を使います）', error);
    }
  }
  const subscription = new Set(sub.cids);
  let fetched = 0;
  const fetchedCids = new Set();
  const put = (item, extra = {}, floor = 'videoa') => {
    if (!item.imageURL?.large && !item.imageURL?.small) return;
    const work = normalize(item, now, subscription, floor);
    fetchedCids.add(work.cid);
    const old = byCid.get(work.cid);
    // 人気の順位：動画（videoa）は rank、素人は amateurRank（並びが別なので混ぜない）
    byCid.set(work.cid, { ...work, ...(floor === 'videoa' ? { rank: old?.rank } : { amateurRank: old?.amateurRank }), ...extra });
    fetched += 1;
  };

  if (mode === 'full' || mode === 'daily') {
    // 人気順で全部。順位（rank）はこの取得の並び。途中で並びが動いて漏れた作品は、続けて新しい順で月ごとに拾う
    const { items, total } = await fetchRange({ sort: 'rank', from: since });
    items.forEach((item, index) => put(item, { rank: index + 1 }));
    const ranked = new Set(items.map((item) => item.content_id));
    for (const work of byCid.values()) if (!ranked.has(work.cid) && !work.floor) work.rank = undefined;
    store.rankedAt = today;
    console.log(`人気順：${items.length}件（API の総数 ${total}）`);
    // 人気順で総数に届かなかったとき（取得中に並びが動いた）だけ、月ごとに新しい順でも取って漏れを埋める
    const months = [];
    if (ranked.size < total) for (let d = new Date(`${since}T00:00:00Z`); jstDate(d.getTime()) <= today; d.setUTCMonth(d.getUTCMonth() + 1, 1)) months.push(d.toISOString().slice(0, 7));
    for (const month of months) {
      const [y, m] = month.split('-').map(Number);
      const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      const { items: monthItems } = await fetchRange({ sort: 'date', from: month === since.slice(0, 7) ? since : `${month}-01`, to: last });
      monthItems.forEach((item) => put(item));
    }
    const { items: upcoming } = await fetchRange({ sort: 'date', from: jstDate(Date.now() + 86_400_000) });
    upcoming.forEach((item) => put(item));
    // 素人：直近 AMATEUR_DAYS 日＋発売前を人気順で全部（数千件なので月ごとに分けなくてよい）
    const amateur = await fetchRange({ sort: 'rank', from: sinceAmateur, floor: AMATEUR });
    amateur.items.forEach((item, index) => put(item, { amateurRank: index + 1 }, AMATEUR));
    const rankedAmateur = new Set(amateur.items.map((item) => item.content_id));
    for (const work of byCid.values()) if (work.floor === AMATEUR && !rankedAmateur.has(work.cid)) work.amateurRank = undefined;
    if (rankedAmateur.size < amateur.total) (await fetchRange({ sort: 'date', from: sinceAmateur, floor: AMATEUR })).items.forEach((item) => put(item, {}, AMATEUR));
    console.log(`素人：${amateur.items.length}件（API の総数 ${amateur.total}）`);
  } else {
    // 毎日：直近45日と発売前
    const { items } = await fetchRange({ sort: 'date', from: jstDate(Date.now() - 45 * 86_400_000) });
    items.forEach((item) => put(item));
    (await fetchRange({ sort: 'date', from: jstDate(Date.now() - 45 * 86_400_000), floor: AMATEUR })).items.forEach((item) => put(item, {}, AMATEUR));
    // 古い月を1日1つずつ取り直す（価格・セール・新しく増えた作品。12か月を約12日で一周）
    const index = Math.floor(Date.now() / 86_400_000) % 12;
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - 2 - index, 1);
    const month = d.toISOString().slice(0, 7);
    if (`${month}-31` >= since) {
      const [y, m] = month.split('-').map(Number);
      const { items: monthItems } = await fetchRange({ sort: 'date', from: `${month}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) });
      monthItems.forEach((item) => put(item));
      console.log(`取り直した月：${month}（${monthItems.length}件）`);
    }
  }

  // カタログの期間より古くなった作品は外す（ページは消える。URL は slugs.json に残すので戻ってきても同じ）
  const works = [...byCid.values()].filter((work) => work.date && work.date >= (work.floor === AMATEUR ? sinceAmateur : since));
  if (works.length < store.works.length * 0.9) throw new Error(`件数が1割以上減った（${store.works.length}→${works.length}）。保存せずに止めます`);
  // URL（品番）は一度決めたら変えない
  const taken = new Set(Object.values(slugs));
  for (const work of works.sort((a, b) => a.date.localeCompare(b.date) || a.cid.localeCompare(b.cid))) {
    if (slugs[work.cid]) continue;
    slugs[work.cid] = slugFor(work.cid, taken);
    taken.add(slugs[work.cid]);
  }
  store.works = works;
  store.updatedAt = now.toISOString();
  save(STORE, store);
  save(SLUGS, slugs);
  // 価格の記録（その日に取れた作品だけ）
  const prices = openPrices();
  const changed = recordPrices(prices, works.filter((work) => fetchedCids.has(work.cid)), today);
  prices.close();
  console.log(`価格の記録：${fetchedCids.size}件・値が変わった ${changed}件`);
  // その日のデータの控え。14日分だけ残す（サーバーの容量）。長く残す台帳（ledger.mjs）に写していない日は消さない
  writeFileSync(`data/archive/${today}.json.gz`, gzipSync(JSON.stringify(works)));
  for (const file of readdirSync('data/archive').filter((name) => name.endsWith('.json.gz')).sort().slice(0, -14)) if (canDrop(file.slice(0, 10))) rmSync(`data/archive/${file}`);
  console.log(`${mode}：取得 ${fetched}件・保存 ${works.length}件（${since}〜）`);
}

// 部品として読み込んだときは動かさない（直接実行したときだけ取得する）
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
