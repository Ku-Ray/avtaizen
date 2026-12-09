// 漫画のジャンル一覧（data/comic.json。scripts/comic.mjs が作る）
import { existsSync, readFileSync } from 'node:fs';
import { SITE } from '../site';
import { COMIC_GENRES } from '../../scripts/lib/comic-genres.mjs';
import type { Book } from '../components/BookGrid.astro';

export interface ComicLists { rank: Book[]; fresh: Book[]; review: Book[]; upcoming: Book[] }
const file = process.env.AV_SAMPLE === '1' ? 'scripts/sample/comic.json' : 'data/comic.json';
const raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { all: { rank: [], fresh: [], review: [], upcoming: [] }, genres: {} };
const toSiteId = (url = '') => url.replace(/(af_id|affi_id)=[^&/]+-99\d/, `$1=${SITE.affiliateId}`);
const fix = (lists: ComicLists): ComicLists => Object.fromEntries(Object.entries(lists).map(([key, books]) => [key, (books as Book[]).map((book) => ({ ...book, url: toSiteId(book.url), tachiyomi: book.tachiyomi ? toSiteId(book.tachiyomi) : undefined }))])) as unknown as ComicLists;
export const comicAll: ComicLists = fix(raw.all);
export const comicGenres = COMIC_GENRES.filter((genre) => raw.genres?.[genre.slug]?.rank?.length).map((genre) => ({ ...genre, lists: fix(raw.genres[genre.slug]) }));
export const comicUpdatedAt: string = raw.updatedAt ?? '';
