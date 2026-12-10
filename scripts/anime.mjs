// エロアニメ（FANZA）を data/anime.json に置く（/anime＝新作一覧・/anime/calendar＝発売日カレンダー）
//   node --env-file=.env scripts/anime.mjs   … 毎日（約10リクエスト）
//   配信（service=digital・floor=anime）は発売前が API に出ない（12-09 調べ）→ 発売予定は DVD・Blu-ray（service=mono・floor=anime）から取る
//   実SERP（12-10）：「エロアニメ 新作」＝FANZA の一覧・無料サイト・新作タイトル一覧のブログ／「エロアニメ 発売日・発売予定」＝げっちゅ屋の月別・FANZA の DVD カレンダー
//   無料動画サイトへのリンク・名前は出さない（違法アップロード系・12-09 法務）。文は API のデータだけ
// 未成年・学校を連想させる作品（題・ジャンル名）は入れない（漫画と同じ COMIC_NG＋アニメで見えた伏せ字など）。PC ゲームの DVD（DVD-PG）は入れない
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { comicResult, jstDate, ngText } from './lib/comic-api.mjs';

const ANIME_NG = /女[●○◯〇]+生|J系|ツルペタ|ロ[●○◯〇]リ|DVD-?PG|PCソフト/;
const ng = (text = '') => ngText(text) || ANIME_NG.test(text);
const items = async (params) => (await comicResult({ floor: 'anime', ...params })).items ?? [];
const num = (value) => Number(String(value ?? '').replace(/[^\d].*$/, '')) || undefined;
const real = (list) => (list ?? []).filter((ref) => ref.id !== 99999).map((ref) => ({ id: String(ref.id), name: ref.name }));
// 表示用の題：【アニメ】や版の札を外す（並べたときに読みやすく）
const clean = (title) => title.replace(/^【アニメ】\s*/, '').trim();

function normalize(item, kind) {
  const small = item.imageURL?.small;
  // 配信は pics.dmm の小さい画像と同じものを DMM の画像サーバーの 400px で（作品のカードと同じ）。DVD は 400px が無いので小さい画像のまま
  const image = kind === 'digital' && small?.startsWith('https://pics.dmm.co.jp/') ? `${small.replace('https://pics.dmm.co.jp/', 'https://awsimgsrc.dmm.co.jp/pics_dig/')}?w=400` : small;
  return {
    cid: item.content_id,
    title: clean(item.title),
    url: item.affiliateURL,
    date: item.date?.slice(0, 10),
    minutes: num(item.volume),
    price: num(item.prices?.price),
    image,
    kind,
    authors: real(item.iteminfo?.maker),
    series: real(item.iteminfo?.series)[0],
    genres: real(item.iteminfo?.genre).map((genre) => genre.name).filter((name) => name !== 'ハイビジョン'),
    reviewAverage: item.review ? Number(item.review.average) : undefined,
    reviewCount: item.review?.count ?? 0,
  };
}
const safe = (book) => book.image && book.date && !ng(book.title) && !book.genres.some(ng) && !(book.series && ng(book.series.name));

async function collect(params, kind, max = 1000) {
  const out = [];
  for (let offset = 1; offset <= 901 && out.length < max; offset += 100) {
    const list = await items({ ...params, offset: String(offset) });
    out.push(...list.map((item) => normalize(item, kind)).filter(safe));
    if (list.length < 100) break;
  }
  return out.slice(0, max);
}

// DVD の同じ作品の別版（【FANZA限定】【初回生産限定】の特典つき・Blu-ray）はまとめて1つにする
function dedupeDvd(list) {
  const base = (title) => title.replace(/^【[^】]*】\s*/, '').replace(/\s*[（(](Blu-ray Disc|ブルーレイディスク|BD)[）)]\s*$/i, '').replace(/\s*描き下ろし.*$|\s*オリジナル特製.*$/, '').trim();
  const seen = new Map();
  for (const book of list) {
    const key = `${book.date}|${base(book.title)}`;
    const plain = !/^【(FANZA限定|初回)/.test(book.title) && !/Blu-ray|ブルーレイ/.test(book.title);
    if (!seen.has(key) || plain) seen.set(key, { ...book, title: base(book.title) });
  }
  return [...seen.values()];
}

// 画像がまだ無い作品（pics.dmm が noimage へ転送する＝「NO IMAGE」の板）は外す
async function hasImage(book) {
  const url = book.image.replace('https://awsimgsrc.dmm.co.jp/pics_dig/', 'https://pics.dmm.co.jp/').replace(/\?w=\d+$/, '');
  try {
    const response = await fetch(url, { method: 'HEAD', redirect: 'manual' });
    return response.status === 200;
  } catch {
    return true;
  }
}
async function withImages(list) {
  const out = [];
  for (let i = 0; i < list.length; i += 8) {
    const chunk = list.slice(i, i + 8);
    const ok = await Promise.all(chunk.map(hasImage));
    out.push(...chunk.filter((_, index) => ok[index]));
  }
  return out;
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  mkdirSync('data', { recursive: true });
  const today = jstDate();
  const tomorrow = jstDate(Date.now() + 86_400_000);
  const yearAgo = jstDate(Date.now() - 400 * 86_400_000);
  const upcoming = (await withImages(dedupeDvd(await collect({ service: 'mono', sort: 'date', gte_date: `${tomorrow}T00:00:00` }, 'dvd')))).sort((a, b) => a.date.localeCompare(b.date));
  const released = await withImages(await collect({ service: 'digital', sort: 'date', gte_date: `${yearAgo}T00:00:00`, lte_date: `${today}T23:59:59` }, 'digital'));
  const rank = await withImages(await collect({ service: 'digital', sort: 'rank' }, 'digital', 50));
  const store = { updatedAt: new Date().toISOString(), upcoming, released, rank };
  writeFileSync('data/anime.json.tmp', JSON.stringify(store));
  renameSync('data/anime.json.tmp', 'data/anime.json');
  console.log(`anime: 発売予定（DVD）${upcoming.length}・配信（400日）${released.length}・売れ筋${rank.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
