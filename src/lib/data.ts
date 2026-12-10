// 作品データ（data/works.json。scripts/fetch.mjs が作る）を読み、ページに使う形に揃える
// ビルド中は1回だけ読む（モジュールの中に持つ）
import { existsSync, readFileSync } from 'node:fs';
import { SITE } from '../site';
import { codeOf } from '../../scripts/lib/code.mjs';

export interface Ref { id: string; name: string; ruby?: string }
export interface Work {
  cid: string;
  slug: string;
  code: string;
  title: string;
  url: string;
  date: string;
  minutes?: number;
  actresses: Ref[];
  fanSource: string; // 特定済の出どころ（ページに文字で出す）
  fanCast: Ref[]; // FANZA に記載が無い作品で、ファンの投稿サイトの名前が DMM の女優と一致したもの（scripts/identify.mjs）
  directors: Ref[];
  maker?: Ref;
  label?: Ref;
  series?: Ref;
  genres: Ref[];
  price?: number;
  listPrice?: number;
  priceFrom: boolean;
  deliveries: { type: string; price?: number }[];
  sale?: { title: string; begin?: string; end: string };
  subscription?: boolean; // 見放題ch デラックスの対象
  reviewCount: number;
  reviewAverage?: number;
  image: string;
  thumb: string;
  samples: string[];
  movie?: string;
  rank?: number;
  floor?: string; // 素人は 'videoc'（動画 videoa は無し）
  amateurRank?: number; // 素人の中の人気の順位（動画の rank とは別の並び）
  fetched: string;
}

const SAMPLE = process.env.AV_SAMPLE === '1';
const read = (file: string, fallback: unknown) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const raw = read(SAMPLE ? 'scripts/sample/works.json' : 'data/works.json', { updatedAt: '', works: [] });
const slugs: Record<string, string> = read(SAMPLE ? 'scripts/sample/slugs.json' : 'data/slugs.json', {});
const identifyStore = read(SAMPLE ? 'scripts/sample/identify.json' : 'data/identify.json', { works: {} });
const identified: Record<string, { names: Ref[] }> = identifyStore.works ?? {};
const identifiedWiki: Record<string, { names: Ref[] }> = identifyStore.seesaa ?? {}; // av-wiki に無い作品の2つ目の出どころ（scripts/identify_seesaa.mjs）
// 特定済の名前と出どころ：av-wiki を先に、無ければ seesaa の wiki
const fanOf = (cid: string): { cast: Ref[]; source: string } => {
  if (identified[cid]?.names?.length) return { cast: identified[cid].names, source: 'av-wiki.net' };
  if (identifiedWiki[cid]?.names?.length) return { cast: identifiedWiki[cid].names, source: 'seesaawiki.jp の AV女優の名前特定wiki' };
  return { cast: [], source: '' };
};
export interface ActressProfile { name: string; ruby?: string; bust?: string; cup?: string; waist?: string; hip?: string; height?: string; birthday?: string; blood?: string; hobby?: string; pref?: string; image?: string }
// 女優のプロフィール（DMM 女優検索 API・scripts/actresses.mjs）
export const actressProfiles: Record<string, ActressProfile> = read(SAMPLE ? 'scripts/sample/actresses.json' : 'data/actresses.json', { actresses: {} }).actresses ?? {};
const identifyBlock = new Set<string>(read('src/identify_block.json', [])); // 削除依頼のあった作品（content_id）
// フォーム（/contact → public/request.php）の「名前の削除」：サーバーの remove.txt を daily が data/ に持ってくる（品番の小文字）
const identifyRemoved = new Set<string>(existsSync('data/identify_remove.txt') ? readFileSync('data/identify_remove.txt', 'utf8').split('\n').map((line) => line.trim().toLowerCase()).filter(Boolean) : []);

// API のリンクは API 用 ID（末尾 -990〜-999）で返るので、サイト用 ID に付け替える
const toSiteId = (url = '') => url.replace(/(af_id|affi_id)=[^&/]+-99\d/, `$1=${SITE.affiliateId}`);

const named = (ref?: Ref) => (ref && !/^[-－ー\s]*$/.test(ref.name) ? ref : undefined);
export const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
export const updatedAt: string = raw.updatedAt;
export const rankedAt: string = raw.rankedAt ?? '';

export const works: Work[] = (raw.works as Work[])
  .map((work) => ({
    ...work,
    slug: slugs[work.cid] ?? work.cid,
    code: codeOf(work.cid),
    url: toSiteId(work.url),
    // 「----」は API の空の印。名前の無いレーベル・シリーズは無いものとして扱う
    maker: named(work.maker),
    label: named(work.label),
    series: named(work.series),
    movie: work.movie ? toSiteId(work.movie) : undefined,
    ...(() => {
      const removed = identifyBlock.has(work.cid) || identifyRemoved.has(codeOf(work.cid).toLowerCase()) || identifyRemoved.has((slugs[work.cid] ?? '').toLowerCase());
      const fan = work.actresses.length === 0 && !removed ? fanOf(work.cid) : { cast: [], source: '' };
      return { fanCast: fan.cast, fanSource: fan.source };
    })(),
  }))
  .sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code));

export const isAmateur = (work: Work) => work.floor === 'videoc';
export const byAmateurRank = (a: Work, b: Work) => (a.amateurRank ?? 1e9) - (b.amateurRank ?? 1e9) || b.date.localeCompare(a.date);
export const byCid = new Map(works.map((work) => [work.cid, work]));
export const isUpcoming = (work: Work) => work.date > today;
export const byRank = (a: Work, b: Work) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.date.localeCompare(a.date);

// 作品の束（女優・メーカー・レーベル・シリーズ・ジャンル・監督）
export interface Group { id: string; name: string; ruby?: string; works: Work[] }
function groupBy(pick: (work: Work) => Ref[] | Ref | undefined): Map<string, Group> {
  const map = new Map<string, Group>();
  for (const work of works) {
    const value = pick(work);
    for (const ref of Array.isArray(value) ? value : value ? [value] : []) {
      let group = map.get(ref.id);
      if (!group) map.set(ref.id, (group = { id: ref.id, name: ref.name, ruby: ref.ruby, works: [] }));
      group.works.push(work);
    }
  }
  return map;
}
// 女優ページの作品＝FANZA に名前のある作品＋ファンの投稿サイトで名前が分かった作品（素人名義など）
export const actresses = groupBy((work) => [...work.actresses, ...work.fanCast]);
export const castOf = (work: Work) => (work.actresses.length ? work.actresses : work.fanCast);
export const isFanCast = (work: Work) => work.actresses.length === 0 && work.fanCast.length > 0;
export const makers = groupBy((work) => work.maker);
export const labels = groupBy((work) => work.label);
export const seriesMap = groupBy((work) => work.series);
export const genres = groupBy((work) => work.genres);

// ページを作る束の条件。レーベル・シリーズは作品が2本以上のときだけページにする（1本だけなら作品ページと同じ中身になる）
export const hasLabelPage = (id?: string) => !!id && (labels.get(id)?.works.length ?? 0) >= 2;
export const hasSeriesPage = (id?: string) => !!id && (seriesMap.get(id)?.works.length ?? 0) >= 2;

// 人気の点数：FANZA の人気順で上位1,000本に入った発売済みの作品を、順位が高いほど大きい点数にして束ごとに足す
export const RANK_TOP = 1000;
export const popularity = (group: Group) => {
  const hits = group.works.filter((work) => !isUpcoming(work) && work.rank !== undefined && work.rank <= RANK_TOP).sort(byRank);
  return { hits, score: hits.reduce((sum, work) => sum + (RANK_TOP + 1 - work.rank!), 0) };
};
// 束の一覧の並び：人気の点数が高い順 → 作品の多い順
export const byPopularity = <T extends Group>(list: T[]) =>
  list.map((group) => ({ group, ...popularity(group) })).sort((a, b) => b.score - a.score || b.group.works.length - a.group.works.length);
// 直近7日に発売した作品
export const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
export const isThisWeek = (work: Work) => work.date >= weekAgo && work.date <= today;

// 画質・形式・収録時間などの印のジャンル（ジャンル別の入口では数えない）
export const isFormatGenre = (name: string) => /^(ハイビジョン|単体作品|独占配信|4K|4時間以上作品|VR専用|ハイクオリティVR|8KVR|サンプル動画|期間限定セール|FANZA配信限定|デジモ)$/.test(name);
// 作品の束ごとの本数（2本以上・多い順）
export const tallyRefs = (list: Work[], pick: (work: Work) => Ref[]) => {
  const map = new Map<string, { id: string; name: string; n: number }>();
  for (const work of list) for (const ref of pick(work)) {
    const entry = map.get(ref.id) ?? { id: ref.id, name: ref.name, n: 0 };
    entry.n += 1;
    map.set(ref.id, entry);
  }
  return [...map.values()].filter((entry) => entry.n >= 2).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
};

// 一覧の1ページの件数と、作るページ数の上限（それより古い作品は発売日のページからたどれる）
export const PER_PAGE = 60;
export const MAX_PAGES = { maker: 20, label: 20, series: 20, genre: 10 } as const;

export const byDate = new Map<string, Work[]>();
for (const work of works) {
  const list = byDate.get(work.date) ?? [];
  list.push(work);
  byDate.set(work.date, list);
}

// 表示の整形
export const jpDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  return `${y}年${m}月${d}日`;
};
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
export const weekday = (date: string) => WEEK[new Date(`${date}T00:00:00Z`).getUTCDay()];
export const yen = (value?: number) => (value === undefined ? '' : `${value.toLocaleString('ja-JP')}円`);
export const smallSample = (url: string) => url.replace(/jp-(\d+)\.jpg$/, '-$1.jpg');
export const castText = (work: Work, max = 3) => {
  const names = castOf(work).map((actress) => actress.name);
  return names.length > max ? `${names.slice(0, max).join('、')} ほか` : names.join('、');
};
export const workPath = (work: Work) => `/works/${work.slug}`;
// カードの画像：pics.dmm の小さい画像（147px）と同じものを、DMM の画像サーバーの 400px で出す
export const cardImage = (work: Work) =>
  work.thumb.startsWith('https://pics.dmm.co.jp/') ? `${work.thumb.replace('https://pics.dmm.co.jp/', 'https://awsimgsrc.dmm.co.jp/pics_dig/')}?w=400` : work.thumb;
// 割引率（定価があり、セールが終わっていないとき）
export const offOf = (work: Work) =>
  work.listPrice && work.price !== undefined && work.listPrice > work.price && !saleOver(work) ? Math.round((1 - work.price / work.listPrice) * 100) : 0;
// セールの終了（API の日時は JST）
export const saleEndIso = (work: Work) => (work.sale?.end ? `${work.sale.end.replace(' ', 'T')}+09:00` : undefined);
export const saleOver = (work: Work) => {
  const end = saleEndIso(work);
  return Boolean(end && Date.parse(end) <= Date.now());
};
export const priceText = (work: Work) => (work.price !== undefined ? `${yen(work.price)}${work.priceFrom ? '〜' : ''}` : '');
export const isVR = (work: Work) => /【VR】/.test(work.title) || work.genres.some((genre) => genre.id === '6793');
export const pageList = (list: Work[], max: number) => {
  const pages = Math.min(max, Math.ceil(list.length / PER_PAGE));
  return Array.from({ length: pages }, (_, index) => ({ page: index + 1, items: list.slice(index * PER_PAGE, (index + 1) * PER_PAGE), pages }));
};

// 説明文に作品名を入れるとき：長ければ … を付けてから『』を閉じる（途中で切れて見えないように）
export const q = (title: string, n = 24) => `『${title.length > n ? `${title.slice(0, n).trim()}…` : title}』`;
