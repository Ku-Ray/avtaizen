// FANZA ブックスの漫画（ebook/comic）をジャンルごとに 売れ筋・新作・高評価・発売予定 で取って data/comic.json に置く（/comic・/comic/genre/〜）
//   node --env-file=.env scripts/comic.mjs   … 毎日（ジャンル×4並び＝約60リクエスト）。全体は100冊ずつ（/comic/ranking）
//   一覧に出た本は data/comic_books.json にためる（作品ページ /comic/{品番}）
// 12-09 Ray の追記②「エロ漫画 人妻（7.2万）・ギャル（3.9万）・寝取られ（2.6万）」：上位にアフィリブログ＝一覧で入れる。文は API のデータだけ（一言なし・12-09 Ray）
// 未成年・学校を連想させる作品（題・ジャンル名）は入れない。data/ は公開フォルダの外。1リクエストごとに1秒あける
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { COMIC_GENRES } from './lib/comic-genres.mjs';
import { comicItems as items, jstDate, normalizeBook as normalize, safeBook as safe } from './lib/comic-api.mjs';

async function lists(extra, PER = 40) {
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
  const store = { updatedAt: new Date().toISOString(), all: await lists({}, 100), genres: {} };
  for (const genre of COMIC_GENRES) {
    store.genres[genre.slug] = await lists({ article: 'genre', article_id: genre.id });
    const g = store.genres[genre.slug];
    console.log(`comic: ${genre.name} 売れ筋${g.rank.length}・新作${g.fresh.length}・高評価${g.review.length}・予定${g.upcoming.length}`);
  }
  writeFileSync('data/comic.json.tmp', JSON.stringify(store));
  renameSync('data/comic.json.tmp', 'data/comic.json');
  // 作品ページ（/comic/{品番}）の元：一度でも一覧に出た本をためる（順位が動いても URL を消さないため）。見えた日は seenAt
  const booksFile = 'data/comic_books.json';
  const books = existsSync(booksFile) ? JSON.parse(readFileSync(booksFile, 'utf8')) : {};
  const day = jstDate();
  for (const group of [store.all, ...Object.values(store.genres)]) {
    for (const list of Object.values(group)) for (const book of list) books[book.cid] = { ...book, firstSeen: books[book.cid]?.firstSeen ?? day, seenAt: day };
  }
  writeFileSync(`${booksFile}.tmp`, JSON.stringify(books));
  renameSync(`${booksFile}.tmp`, booksFile);
  console.log(`comic: 作品ページの元 ${Object.keys(books).length}冊`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
