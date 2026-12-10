// FANZA ブックスの漫画（ebook/comic）を API から取る共通部分（scripts/comic.mjs・scripts/comic_series.mjs）
// 未成年・学校を連想させる作品（題・ジャンル名）は入れない。1リクエストごとに1秒あける
import { SCHOOL_THEME } from './minor.mjs';

const ENDPOINT = 'https://api.dmm.com/affiliate/v3/ItemList';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
export const COMIC_NG = [...SCHOOL_THEME, '妹', 'つるぺた', 'ちっぱい', 'メスガキ', '小柄', 'ミニマム', '園児', '小学', '子ども', '子供', 'お兄ちゃん', 'おにいちゃん', 'お兄さま', 'お兄様',
  // 12-10 同人の広告掲載作品で漏れた部活・学校の設定
  '陸上部', '運動部', '水泳部', '女子部', 'マネージャー', '転校', '同級生', '修学旅行', 'ランドセル', '授業', '教師', '先生'];

export async function comicResult(params) {
  const query = new URLSearchParams({ api_id: process.env.DMM_API_ID, affiliate_id: process.env.DMM_AFFILIATE_ID, site: 'FANZA', service: 'ebook', floor: 'comic', hits: '100', output: 'json', ...params });
  for (let attempt = 1; ; attempt += 1) {
    await sleep(1000);
    try {
      const response = await fetch(`${ENDPOINT}?${query}`);
      if (!response.ok) throw new Error(`API ${response.status}`);
      return (await response.json()).result ?? {};
    } catch (error) {
      if (attempt >= 4) throw error;
      await sleep(5000 * attempt);
    }
  }
}
export const comicItems = async (params) => (await comicResult(params)).items ?? [];
const real = (list) => (list ?? []).filter((ref) => ref.id !== 99999 && !/^[-－ー\s]*$/.test(ref.name)).map((ref) => ({ id: String(ref.id), name: ref.name }));
export const normalizeBook = (item) => ({
  cid: item.content_id,
  title: item.title,
  url: item.affiliateURL,
  date: item.date?.slice(0, 10),
  pages: Number(item.volume) || undefined,
  price: Number(String(item.prices?.price ?? '').replace(/\D/g, '')) || undefined,
  listPrice: Number(String(item.prices?.list_price ?? '').replace(/\D/g, '')) || undefined,
  authors: real(item.iteminfo?.author),
  series: real(item.iteminfo?.series)[0],
  genres: real(item.iteminfo?.genre).map((genre) => genre.name),
  reviewAverage: item.review ? Number(item.review.average) : undefined,
  reviewCount: item.review?.count ?? 0,
  image: item.imageURL?.large ?? item.imageURL?.small,
  tachiyomi: item.tachiyomi?.affiliateURL,
});
export const ngText = (text = '') => COMIC_NG.some((word) => text.includes(word));
export const safeBook = (book) => book.image && book.date && !ngText(book.title) && !book.genres.some(ngText);
