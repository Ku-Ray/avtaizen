// 漫画のジャンル一覧（data/comic.json。scripts/comic.mjs が作る）
import { existsSync, readFileSync } from 'node:fs';
import { SITE } from '../site';
import { COMIC_GENRES } from '../../scripts/lib/comic-genres.mjs';
import { ngText } from '../../scripts/lib/comic-api.mjs';
import type { Book } from '../components/BookGrid.astro';

export interface ComicLists { rank: Book[]; fresh: Book[]; review: Book[]; upcoming: Book[] }
const file = process.env.AV_SAMPLE === '1' ? 'scripts/sample/comic.json' : 'data/comic.json';
const raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { all: { rank: [], fresh: [], review: [], upcoming: [] }, genres: {} };
const toSiteId = (url = '') => url.replace(/(af_id|affi_id)=[^&/]+-99\d/, `$1=${SITE.affiliateId}`);
const fix = (lists: ComicLists): ComicLists => Object.fromEntries(Object.entries(lists).map(([key, books]) => [key, (books as Book[]).filter((book) => !ngText(book.title)).map((book) => ({ ...book, url: toSiteId(book.url), tachiyomi: book.tachiyomi ? toSiteId(book.tachiyomi) : undefined }))])) as unknown as ComicLists;
export const comicAll: ComicLists = fix(raw.all);
export const comicGenres = COMIC_GENRES.filter((genre) => raw.genres?.[genre.slug]?.rank?.length).map((genre) => ({ ...genre, lists: fix(raw.genres[genre.slug]) }));
export const comicUpdatedAt: string = raw.updatedAt ?? '';

// シリーズ（data/comic_series.json。scripts/comic_series.mjs が作る）。ページは2冊以上あるシリーズだけ
export interface ComicSeries { id: string; name: string; total: number; books: (Book & { genres?: string[] })[]; unit: string; latest?: Book; next?: Book }
const seriesFile = process.env.AV_SAMPLE === '1' ? 'scripts/sample/comic_series.json' : 'data/comic_series.json';
const seriesRaw = existsSync(seriesFile) ? JSON.parse(readFileSync(seriesFile, 'utf8')) : { series: {} };
const todayJst = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const unitOf = (books: Book[]) => (books.some((book) => /\d+\s*話|単話|タテヨミ/.test(book.title)) ? '話' : books.some((book) => /月号|vol\.?\s*\d+|\d+号/i.test(book.title)) ? '号' : '巻');
export const comicSeries: ComicSeries[] = Object.values(seriesRaw.series as Record<string, { id: string; name: string; total: number; books?: Book[] }>)
  .filter((entry) => (entry.books?.length ?? 0) >= 2 && !ngText(entry.name) && !entry.books!.some((book) => ngText(book.title)))
  .map((entry) => {
    const books = entry.books!.map((book) => ({ ...book, url: toSiteId(book.url), tachiyomi: book.tachiyomi ? toSiteId(book.tachiyomi) : undefined })).sort((a, b) => b.date.localeCompare(a.date));
    const released = books.filter((book) => book.date <= todayJst);
    const upcoming = books.filter((book) => book.date > todayJst);
    return { id: entry.id, name: cleanSeriesName(entry.name), total: Math.max(entry.total, books.length), books, unit: unitOf(books), latest: released[0], next: upcoming[upcoming.length - 1] };
  });
// 表示用のシリーズ名：【モザイク版】【FANZA限定】などの版の札と（単話）（単行本）を外す（同じ札の重なりも消える）
function cleanSeriesName(name: string) {
  const cleaned = name.replace(/【[^】]*】/g, '').replace(/[（(](単話|単行本|分冊版|タテヨミ)[）)]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned || name;
}
const seriesById = new Map(comicSeries.map((series) => [series.id, series]));
export const seriesOf = (book: { series?: { id: string } }) => (book.series ? seriesById.get(book.series.id) : undefined);

// 作品ページ（/comic/{品番}）：data/comic_books.json（comic.mjs が一覧に出た本をためる）
export type ComicBook = Book & { genres: string[]; authors: { id: string; name: string }[]; series?: { id: string; name: string } };
const booksFile = process.env.AV_SAMPLE === '1' ? 'scripts/sample/comic_books.json' : 'data/comic_books.json';
const booksRaw: Record<string, ComicBook> = existsSync(booksFile) ? JSON.parse(readFileSync(booksFile, 'utf8')) : {};
export const comicBooks: ComicBook[] = Object.values(booksRaw)
  .filter((book) => book.image && book.date && !ngText(book.title) && !book.genres.some(ngText))
  .map((book) => ({ ...book, url: toSiteId(book.url), tachiyomi: book.tachiyomi ? toSiteId(book.tachiyomi) : undefined }));
const bookIds = new Set(comicBooks.map((book) => book.cid));
export const comicBookPath = (cid: string) => (bookIds.has(cid) ? `/comic/${cid}` : undefined);
