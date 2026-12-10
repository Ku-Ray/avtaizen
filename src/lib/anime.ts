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
