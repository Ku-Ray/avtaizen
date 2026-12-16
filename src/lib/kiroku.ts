// data/kiroku.json（scripts/kiroku.mjs が計算した記録）を読む。ページはここの値を並べるだけ
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE } from '../site';
// @ts-ignore 品番（検索される形）
import { codeOf } from '../../scripts/lib/code.mjs';
// @ts-ignore
import { SCHOOL_RE, schoolish } from '../../scripts/lib/kiroku.mjs';
// メーカー名などの表示用：学校を連想させる語を含むときは出さない
export const safe = (text = ''): string => (schoolish(text) ? '' : text);
// 学校を連想させる文字（JK など）を含む品番は出さない（lint-dist と同じ式）
export const code = (cid: string): string => { const c = codeOf(cid); return SCHOOL_RE.test(c) ? '品番は省略' : c; };

export interface Row {
  cid: string; title: string; date: string; maker: string; label: string;
  actresses: { id: string; name: string }[]; directors: string[];
  image?: string; thumb?: string; movie?: string; price?: number; listPrice?: number; sale?: string;
  subscription: boolean; star: number | null; reviews: number; rank: number | null; minutes: number | null; vr: boolean; comp: boolean; school?: boolean; ord?: number; samples?: string[];
}
export interface Counted { name: string; n: number; id?: string }
export interface Series {
  reviewRank?: number;
  reviewPool?: number;
  id: string; name: string; members: { id: string; name: string; n: number }[];
  total: number; main: number; comps: number; first: string; last: string | null; next: string | null; upcoming: number;
  spanDays: number; gapAvg: number | null; gapMax: number | null; sinceLast: number | null;
  byYear: { year: string; n: number }[]; actressCount: number; actresses: Counted[]; noActress: number;
  directorCount: number; directors: Counted[]; makers: Counted[]; vr: number; star: { average: number; count: number } | null;
  subscription: number; hero: Row | null; picks: Row[]; rows: Row[]; popularity: number;
}
export interface YearRow { year: string; n: number; solo: number; makerCount: number; makers: Counted[] }
export interface Actress {
  reviewRank?: number;
  reviewPool?: number;
  id: string; name: string; ruby: string; old: string[];
  profile: { height?: string; cup?: string; birthday?: string; image?: string };
  total: number; main: number; comps: number; solo: number; vr: number;
  debut: Row; debutTagged: Row | null; first: string; last: string | null; next: Row | null; upcoming: number; nextDate: string | null;
  sinceLast: number | null; spanDays: number; byYear: YearRow[]; peak: { year: string; n: number } | null;
  eras: { maker: string; from: string; to: string; n: number; makers: number }[]; makerCount: number;
  costars: Counted[]; series: Counted[]; directors: Counted[]; star: { average: number; count: number } | null;
  subscription: number; latest: Row | null; rows: Row[]; popularity: number;
}
export interface DebutRow extends Row { actress: { id: string; name: string; height?: string; cup?: string }; after: number; nextDate: string | null }
export interface DebutMonth { month: string; count: number; prev: number | null; makers: Counted[]; hero: string | null; rows: DebutRow[] }
export interface Hakusho {
  month: string; total: number; main: number; comps: number; vr: number; solo: number; noActress: number; debut: number;
  makers: Counted[]; makerCount: number; priceMedian: number | null; minutesMedian: number | null; subscription: number;
  star: { average: number; count: number } | null; top: Row[]; actressTop: Counted[];
  prev: { total: number; main: number; vr: number; debut: number; priceMedian: number | null } | null;
}

const data = JSON.parse(readFileSync(join(process.cwd(), 'data/kiroku.json'), 'utf8')) as {
  today: string; dataSince: string; series: Series[]; actresses: Actress[]; debut: DebutMonth[]; hakusho: Hakusho[];
  monthly: { month: string; total: number; vr: number; debut: number }[];
};

// 最初の公開は小さく（ブリーフ §7：100前後で確かめてから増やす）。数は環境変数で変えられる
const SERIES_LIMIT = Number(process.env.KIROKU_SERIES ?? 40);
const ACTRESS_LIMIT = Number(process.env.KIROKU_ACTRESSES ?? 40);

// 「独自でないページは出さない」（ブリーフ §4）：計算した事実が足りないものは作らない
const seriesOk = (s: Series) => s.main >= 8 && s.byYear.length >= 2 && s.gapAvg != null;
const actressOk = (a: Actress) => a.main >= 10 && a.byYear.length >= 2;

export const TODAY = data.today;
export const series = data.series.filter(seriesOk).slice(0, SERIES_LIMIT);
export const actresses = data.actresses.filter(actressOk).slice(0, ACTRESS_LIMIT);
export const debutMonths = data.debut.filter((m) => m.count >= 10);
export const hakusho = data.hakusho;
export const monthly = data.monthly;
// 累計レビュー件数の歴代ランキング（記録している全部から・ページの無いものは名前だけ）
export const seriesByReviews = data.series.filter((x) => x.reviewRank).sort((a, b) => a.reviewRank! - b.reviewRank!);
export const actressesByReviews = data.actresses.filter((x) => x.reviewRank).sort((a, b) => a.reviewRank! - b.reviewRank!);
// 女優のプロフィール写真（DMM の女優検索の画像・pics.dmm.co.jp）。無い・NOW PRINTING は出さない
const profilePhotos: Record<string, Record<string, string>> = (() => {
  try { return JSON.parse(readFileSync(join(process.cwd(), 'data/actresses.json'), 'utf8')).actresses ?? {}; } catch { return {}; }
})();
// プロフィール（DMM 女優検索 API のまま。空の項目は持っていない）
export interface Profile { ruby?: string; bust?: string; cup?: string; waist?: string; hip?: string; height?: string; birthday?: string; blood?: string; hobby?: string; pref?: string; image?: string }
export const profileOf = (id?: string | null): Profile => (id ? (profilePhotos[id] as Profile) ?? {} : {});
export const photoOf = (id?: string | null) => {
  const img = id ? profilePhotos[id]?.image : undefined;
  return img && !/nowprinting|printing/i.test(img) ? img : undefined;
};
export const seriesById = new Map(series.map((s) => [s.id, s]));
export const actressById = new Map(actresses.map((a) => [a.id, a]));

// ---- FANZA へのリンク（専用 ID が出るまでは ID 無し＝FANZA の URL そのまま）
const wrap = (url: string) =>
  SITE.affiliateId ? `https://al.fanza.co.jp/?lurl=${encodeURIComponent(url)}&af_id=${SITE.affiliateId}&ch=link_tool&ch_id=link` : url;
export const workUrl = (cid: string) => wrap(`https://video.dmm.co.jp/av/content/?id=${cid}`);
export const actressListUrl = (id: string) => wrap(`https://video.dmm.co.jp/av/list/?actress=${id}`);
export const seriesListUrl = (id: string) => wrap(`https://video.dmm.co.jp/av/list/?series=${id}`);
// サンプル動画（DMM のプレイヤー）：API 用の ID を外し、サイト用 ID があれば付ける
export const sampleUrl = (movie?: string) => {
  if (!movie) return '';
  const base = movie.replace(/affi_id=[^/]+\/?/, '');
  return SITE.affiliateId ? `${base.replace(/\/?$/, '/')}affi_id=${SITE.affiliateId}/` : base;
};
export const FANZA_LIVE = wrap('https://www.dmm.co.jp/live/chat/-/avlist/');

// ---- 表示
const pad = (n: number) => String(n);
export const jp = (date?: string | null) => (date ? `${date.slice(0, 4)}年${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日` : '－');
export const ym = (month: string) => `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月`;
export const span = (d: number) => {
  if (d < 31) return `${d}日`;
  const months = Math.round(d / 30.44);
  return months < 12 ? `${months}か月` : `${Math.floor(months / 12)}年${months % 12 ? `${months % 12}か月` : ''}`;
};
export const num = (n?: number | null) => (n == null ? '－' : n.toLocaleString('ja-JP'));
export const diff = (now: number, prev?: number | null) => {
  if (prev == null || prev === 0) return '';
  const d = now - prev;
  const pct = Math.round((d / prev) * 1000) / 10;
  return `${d >= 0 ? '+' : ''}${d.toLocaleString('ja-JP')}（${d >= 0 ? '+' : ''}${pct}%）`;
};
export const isFuture = (date?: string | null) => !!date && date > TODAY;
export const age = (birthday?: string) => (birthday ? pad(Math.floor((Date.parse(TODAY) - Date.parse(birthday)) / (365.25 * 86_400_000))) : '');
export const short = (title: string, max = 48) => (title.length > max ? `${title.slice(0, max)}…` : title);
