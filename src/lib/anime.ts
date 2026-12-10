// エロアニメ（data/anime.json。scripts/anime.mjs が作る）。upcoming＝DVD・Blu-ray の発売予定・released＝配信（FANZA動画）の新作・rank＝配信の売れ筋
import { existsSync, readFileSync } from 'node:fs';
import { SITE } from '../site';
import type { Book } from '../components/BookGrid.astro';

export type AnimeWork = Book & { kind: 'dvd' | 'digital'; minutes?: number; genres: string[]; authors: { id: string; name: string }[] };
const toSiteId = (url = '') => url.replace(/(af_id|affi_id)=[^&/]+-99\d/, `$1=${SITE.affiliateId}`);
const fix = (list: AnimeWork[] = []) => list.map((work) => ({ ...work, url: toSiteId(work.url) }));
const file = 'data/anime.json';
const raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
export const animeUpcoming: AnimeWork[] = fix(raw.upcoming);
export const animeReleased: AnimeWork[] = fix(raw.released);
export const animeRank: AnimeWork[] = fix(raw.rank);
export const animeUpdatedAt: string = raw.updatedAt ?? '';

// 月ごと・日ごとに分ける（新しい順 or 古い順はそのまま）
export const monthKey = (date: string) => date.slice(0, 7);
export const monthLabel = (key: string) => `${Number(key.slice(0, 4))}年${Number(key.slice(5, 7))}月`;
export function groupBy<T>(list: T[], keyOf: (item: T) => string) {
  const out = new Map<string, T[]>();
  for (const item of list) out.set(keyOf(item), [...(out.get(keyOf(item)) ?? []), item]);
  return [...out.entries()];
}

// 作品ページ（/anime/{品番}・12-10 点検 S1）：data/anime_works.json（配信の全作品＋DVD の発売予定をためたもの）
export type AnimeFull = AnimeWork & { large?: string; samples: string[]; movie?: string; series?: { id: string; name: string } };
const worksFile = 'data/anime_works.json';
const worksRaw: Record<string, AnimeFull> = existsSync(worksFile) ? JSON.parse(readFileSync(worksFile, 'utf8')) : {};
const siteMovie = (url?: string) => (url ? toSiteId(url) : undefined);
export const animeWorks: AnimeFull[] = Object.values(worksRaw).map((work) => ({ ...work, url: toSiteId(work.url), movie: siteMovie(work.movie) }));
const workIds = new Set(animeWorks.map((work) => work.cid));
export const animeWorkPath = (cid: string) => (workIds.has(cid) ? `/anime/${cid}` : undefined);
// シリーズ：「The Motion Anime」のようなレーベル名のシリーズ（中身が別の話）は外す。2本以上だけ
const bySeries = new Map<string, AnimeFull[]>();
for (const work of animeWorks) if (work.series && !/Motion Anime|ApaMotion/i.test(work.series.name)) bySeries.set(work.series.id, [...(bySeries.get(work.series.id) ?? []), work]);
export const seriesWorks = (work: AnimeFull) => {
  const list = work.series ? bySeries.get(work.series.id) ?? [] : [];
  return list.length >= 2 && list.length <= 40 ? [...list].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'ja')) : [];
};
