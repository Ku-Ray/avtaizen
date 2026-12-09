// FANZA の写真集（ebook/photo）のうち、DMM の女優が付いている作品を data/photos.json に貯める（女優ページの「写真集」の欄・/photo/actress）
//   node --env-file=.env scripts/photos.mjs        … 毎日：直近60日＋発売予定。7日おき（または空のとき）に PHOTO_YEARS 年分を月ごとに全部
// 女優 ID は動画（videoa）と同じ番号（12-09 確認）。新しいページは作らない（1冊1ページは「Part」の分割版が多く薄い・inode）
// data/ は公開フォルダの外（DMM API 規約 第9条1項(8)）。1リクエストごとに1秒あける
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { MINOR_NG } from './lib/minor.mjs';

const ENDPOINT = 'https://api.dmm.com/affiliate/v3/ItemList';
const STORE = 'data/photos.json';
const YEARS = Number(process.env.PHOTO_YEARS ?? 6);
const FULL_EVERY_DAYS = 7;
const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchRange(from, to) {
  const items = [];
  for (let offset = 1; offset <= 50000; offset += 100) {
    const params = new URLSearchParams({ api_id: process.env.DMM_API_ID, affiliate_id: process.env.DMM_AFFILIATE_ID, site: 'FANZA', service: 'ebook', floor: 'photo', sort: 'date', hits: '100', offset: String(offset), output: 'json', gte_date: `${from}T00:00:00` });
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
        await sleep(5000 * attempt);
      }
    }
    items.push(...(result.items ?? []));
    await sleep(1000);
    if ((result.items ?? []).length < 100 || items.length >= Number(result.total_count ?? 0)) break;
  }
  return items;
}

const real = (list) => (list ?? []).filter((ref) => ref.id !== 99999 && !/^[-－ー\s]*$|^企画女優$|^素人$/.test(ref.name)).map((ref) => ({ id: String(ref.id), name: ref.name }));
// 「女優名 写真集」で探す人の答えになる本だけ：題に写真集・PHOTO BOOK・グラビアとあり、女優が2人まで。
// フロアの大半は動画の場面を切り出した本（Part.1・Scene.2 など）と雑誌（月刊〇〇 号）なので外す（12-09 確認：波多野結衣 506冊の多くがそれ）
export const isPhotobook = (work) => work.actresses.length >= 1 && work.actresses.length <= 2 && /写真集|フォトブック|photo ?book|グラビア/i.test(work.title) && !/月刊|週刊[^実]|\d+年\d+月号|増刊/.test(work.title.replace(/週刊実話デジタル写真集/, ''));
const normalize = (item) => ({
  cid: item.content_id,
  title: item.title,
  url: item.affiliateURL,
  date: item.date?.slice(0, 10),
  pages: Number(item.volume) || undefined,
  price: Number(String(item.prices?.price ?? '').replace(/\D/g, '')) || undefined,
  actresses: real(item.iteminfo?.actress),
  series: real(item.iteminfo?.series)[0],
  image: item.imageURL?.large ?? item.imageURL?.small,
  thumb: item.imageURL?.small ?? item.imageURL?.large,
  tachiyomi: item.tachiyomi?.affiliateURL,
});

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  mkdirSync('data', { recursive: true });
  const store = existsSync(STORE) ? JSON.parse(readFileSync(STORE, 'utf8')) : { fullAt: '', works: [] };
  const byCid = new Map(store.works.filter(isPhotobook).map((work) => [work.cid, work]));
  const today = jstDate();
  const full = !store.fullAt || Date.parse(today) - Date.parse(store.fullAt) >= FULL_EVERY_DAYS * 86_400_000 || process.argv[2] === 'full';
  const spans = [];
  if (full) {
    // 月ごと（1か月は API の上限5万に届かない）。古い方から
    const start = new Date(`${Number(today.slice(0, 4)) - YEARS}-01-01T00:00:00Z`);
    for (const d = start; d.toISOString().slice(0, 10) <= today; d.setUTCMonth(d.getUTCMonth() + 1, 1)) {
      spans.push([d.toISOString().slice(0, 10), new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10)]);
    }
    spans.push([jstDate(Date.now() + 86_400_000), undefined]);
  } else spans.push([jstDate(Date.now() - 60 * 86_400_000), undefined]);
  let seen = 0;
  for (const [from, to] of spans) {
    const items = await fetchRange(from, to);
    seen += items.length;
    for (const item of items) {
      const work = normalize(item);
      // 女優の付いた作品だけ・画像のある作品だけ・未成年を連想させる語の題は入れない
      if (!isPhotobook(work)) continue;
      if (!work.actresses.length || !work.image || !work.date || MINOR_NG.some((word) => work.title.includes(word))) continue;
      byCid.set(work.cid, work);
    }
    if (full && from.endsWith('-01') && from.slice(5, 7) === '01') console.log(`photos: ${from.slice(0, 4)}年〜 ${byCid.size}冊`);
  }
  if (full) store.fullAt = today;
  store.works = [...byCid.values()].sort((a, b) => b.date.localeCompare(a.date));
  store.updatedAt = new Date().toISOString();
  writeFileSync(`${STORE}.tmp`, JSON.stringify(store));
  renameSync(`${STORE}.tmp`, STORE);
  console.log(`photos: ${full ? '全部' : '直近'}・API ${seen}件を確認・女優つき ${store.works.length}冊`);
}

if (process.argv[1]?.endsWith('photos.mjs')) main().catch((error) => {
  console.error(error);
  process.exit(1);
});
