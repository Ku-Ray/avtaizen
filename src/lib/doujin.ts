// 同人の漫画（data/doujin.json・data/doujin_books.json。scripts/doujin.mjs が作る）
import { existsSync, readFileSync } from 'node:fs';
import { SITE } from '../site';
import { ngText } from '../../scripts/lib/comic-api.mjs';
import type { Book } from '../components/BookGrid.astro';

export type DoujinBook = Book & { genres: string[]; authors: { id: string; name: string }[]; samples: string[]; listPrice?: number; campaign?: string; ad?: boolean };
const toSiteId = (url = '') => url.replace(/(af_id|affi_id)=[^&/]+-99\d/, `$1=${SITE.affiliateId}`);
const ok = (book: DoujinBook) => book.image && book.date && !ngText(book.title) && !book.genres.some(ngText);
const fix = (list: DoujinBook[] = []) => list.filter(ok).map((book) => ({ ...book, url: toSiteId(book.url) }));
const file = 'data/doujin.json';
const raw = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
export const doujinAd: DoujinBook[] = fix(raw.ad);
export const doujinAdNew: DoujinBook[] = fix(raw.adNew);
export const doujinRank: DoujinBook[] = fix(raw.rank);
export const doujinFresh: DoujinBook[] = fix(raw.fresh);
export const doujinUpdatedAt: string = raw.updatedAt ?? '';

const booksFile = 'data/doujin_books.json';
const booksRaw: Record<string, DoujinBook> = existsSync(booksFile) ? JSON.parse(readFileSync(booksFile, 'utf8')) : {};
export const doujinBooks: DoujinBook[] = fix(Object.values(booksRaw));
const bookIds = new Set(doujinBooks.map((book) => book.cid));
export const doujinBookPath = (cid: string) => (bookIds.has(cid) ? `/doujin/${cid}` : undefined);
