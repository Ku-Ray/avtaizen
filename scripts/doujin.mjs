// FANZA 同人の漫画（service=doujin・floor=digital_doujin・画像が /digital/comic/ のものだけ＝CG・ゲーム・音声は入れない）を data/doujin.json に置く
//   node --env-file=.env scripts/doujin.mjs   … 毎日（約10リクエスト）
//   ad   = 「広告掲載作品」（genre 160244）全部・売れ筋順 → /doujin/koukoku（狙う語「広告で見たエロ漫画」・実SERP 12-10＝1位 FANZA 公式の一覧・ほかはまとめブログ）
//   rank = 同人の漫画 売れ筋100・fresh = 新作40 → /doujin
//   一覧に出た作品は data/doujin_books.json にためる（作品ページ /doujin/{品番}・消さない）
// NG は漫画と同じ COMIC_NG（未成年・学校・部活を連想させる題・ジャンル名は入れない）。1リクエストごとに1秒あける
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { comicItems, jstDate, normalizeBook, safeBook } from './lib/comic-api.mjs';

const DOUJIN = { service: 'doujin', floor: 'digital_doujin' };
const AD_GENRE = '160244';
const items = (params) => comicItems({ ...DOUJIN, ...params });
const normalize = (item) => {
  const book = normalizeBook(item);
  return {
    ...book,
    authors: (item.iteminfo?.maker ?? []).map((ref) => ({ id: String(ref.id), name: ref.name })),
    genres: book.genres.filter((name) => !['男性向け', '成人向け', '広告掲載作品'].includes(name)),
    listPrice: Number(String(item.prices?.list_price ?? '').replace(/\D/g, '')) || undefined,
    samples: (item.sampleImageURL?.sample_l?.image ?? item.sampleImageURL?.sample_s?.image ?? []).slice(0, 20),
    campaign: item.campaign?.[0]?.title,
  };
};
const isComic = (item) => (item.imageURL?.large ?? '').includes('/digital/comic/');

async function pick(params, max, filter = () => true) {
  const out = [];
  for (let offset = 1; offset <= 901 && out.length < max; offset += 100) {
    const list = await items({ ...params, offset: String(offset) });
    out.push(...list.filter(isComic).map(normalize).filter(safeBook).filter(filter));
    if (list.length < 100) break;
  }
  return out.slice(0, max);
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  mkdirSync('data', { recursive: true });
  const today = jstDate();
  const ad = await pick({ article: 'genre', article_id: AD_GENRE, sort: 'rank' }, 1000);
  const adNew = await pick({ article: 'genre', article_id: AD_GENRE, sort: 'date', lte_date: `${today}T23:59:59` }, 24);
  const rank = await pick({ sort: 'rank' }, 100, (book) => book.date <= today);
  const fresh = await pick({ sort: 'date', lte_date: `${today}T23:59:59` }, 40);
  const store = { updatedAt: new Date().toISOString(), ad, adNew, rank, fresh };
  writeFileSync('data/doujin.json.tmp', JSON.stringify(store));
  renameSync('data/doujin.json.tmp', 'data/doujin.json');
  console.log(`doujin: 広告掲載${ad.length}・広告の新作${adNew.length}・売れ筋${rank.length}・新作${fresh.length}`);
  const booksFile = 'data/doujin_books.json';
  const books = existsSync(booksFile) ? JSON.parse(readFileSync(booksFile, 'utf8')) : {};
  const adIds = new Set(ad.map((book) => book.cid));
  for (const list of [ad, adNew, rank, fresh]) {
    for (const book of list) books[book.cid] = { ...book, ad: adIds.has(book.cid) || books[book.cid]?.ad || false, firstSeen: books[book.cid]?.firstSeen ?? today, seenAt: today };
  }
  writeFileSync(`${booksFile}.tmp`, JSON.stringify(books));
  renameSync(`${booksFile}.tmp`, booksFile);
  console.log(`doujin: 作品ページの元 ${Object.keys(books).length}本`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
