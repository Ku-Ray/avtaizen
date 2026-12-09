// FANZA ブックスの漫画（ebook/comic）をジャンルごとに 売れ筋・新作・高評価・発売予定 で取って data/comic.json に置く（/comic・/comic/genre/〜）
//   node --env-file=.env scripts/comic.mjs   … 毎日（ジャンル×4並び＝約60リクエスト）
// 12-09 Ray の追記②「エロ漫画 人妻（7.2万）・ギャル（3.9万）・寝取られ（2.6万）」：上位にアフィリブログ＝一覧で入れる。文は API のデータだけ（一言なし・12-09 Ray）
// 未成年・学校を連想させる作品（題・ジャンル名）は入れない。data/ は公開フォルダの外。1リクエストごとに1秒あける
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { SCHOOL_THEME } from './lib/minor.mjs';
import { COMIC_GENRES } from './lib/comic-genres.mjs';

const ENDPOINT = 'https://api.dmm.com/affiliate/v3/ItemList';
const PER = 40;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const NG = [...SCHOOL_THEME, '妹', 'つるぺた', 'ちっぱい', 'メスガキ', '小柄', 'ミニマム', '園児', '小学', '子ども', '子供'];

async function items(params) {
  const query = new URLSearchParams({ api_id: process.env.DMM_API_ID, affiliate_id: process.env.DMM_AFFILIATE_ID, site: 'FANZA', service: 'ebook', floor: 'comic', hits: '100', output: 'json', ...params });
  for (let attempt = 1; ; attempt += 1) {
    await sleep(1000);
    try {
      const response = await fetch(`${ENDPOINT}?${query}`);
      if (!response.ok) throw new Error(`API ${response.status}`);
      return (await response.json()).result?.items ?? [];
    } catch (error) {
      if (attempt >= 4) throw error;
      await sleep(5000 * attempt);
    }
  }
}
const real = (list) => (list ?? []).filter((ref) => ref.id !== 99999 && !/^[-－ー\s]*$/.test(ref.name)).map((ref) => ({ id: String(ref.id), name: ref.name }));
const normalize = (item) => ({
  cid: item.content_id,
  title: item.title,
  url: item.affiliateURL,
  date: item.date?.slice(0, 10),
  pages: Number(item.volume) || undefined,
  price: Number(String(item.prices?.price ?? '').replace(/\D/g, '')) || undefined,
  authors: real(item.iteminfo?.author),
  series: real(item.iteminfo?.series)[0],
  genres: real(item.iteminfo?.genre).map((genre) => genre.name),
  reviewAverage: item.review ? Number(item.review.average) : undefined,
  reviewCount: item.review?.count ?? 0,
  image: item.imageURL?.large ?? item.imageURL?.small,
  tachiyomi: item.tachiyomi?.affiliateURL,
});
const safe = (book) => book.image && book.date && !NG.some((word) => book.title.includes(word) || book.genres.some((genre) => genre.includes(word)));

async function lists(extra) {
  const today = jstDate();
  // 外した作品で足りないときは次の100件も見る（3ページまで）
  const pick = async (params, filter = () => true) => {
    const out = [];
    for (let offset = 1; offset <= 201 && out.length < PER; offset += 100) {
      const list = await items({ ...params, offset: String(offset) });
      out.push(...list.map(normalize).filter(safe).filter(filter));
      if (list.length < 100) break;
    }
    return out.slice(0, PER);
  };
  const rank = await pick({ ...extra, sort: 'rank' }, (book) => book.date <= today);
  const fresh = await pick({ ...extra, sort: 'date', lte_date: `${today}T23:59:59` });
  const review = await pick({ ...extra, sort: 'review' }, (book) => book.reviewCount >= 5 && book.date <= today);
  const upcoming = (await pick({ ...extra, sort: 'date', gte_date: `${jstDate(Date.now() + 86_400_000)}T00:00:00` })).reverse();
  return { rank, fresh, review, upcoming };
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  mkdirSync('data', { recursive: true });
  const store = { updatedAt: new Date().toISOString(), all: await lists({}), genres: {} };
  for (const genre of COMIC_GENRES) {
    store.genres[genre.slug] = await lists({ article: 'genre', article_id: genre.id });
    const g = store.genres[genre.slug];
    console.log(`comic: ${genre.name} 売れ筋${g.rank.length}・新作${g.fresh.length}・高評価${g.review.length}・予定${g.upcoming.length}`);
  }
  writeFileSync('data/comic.json.tmp', JSON.stringify(store));
  renameSync('data/comic.json.tmp', 'data/comic.json');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
