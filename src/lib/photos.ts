// FANZA の写真集（data/photos.json。scripts/photos.mjs が作る）。女優ページの「写真集」の欄と /photo/actress に使う
// 女優 ID は動画と同じ番号。AV大全に女優ページのある人だけ出す（新しいページは作らない）
import { existsSync, readFileSync } from 'node:fs';
import { SITE } from '../site';
import { actresses, today } from './data';

export interface Photo { cid: string; title: string; url: string; date: string; pages?: number; price?: number; actresses: { id: string; name: string }[]; series?: { id: string; name: string }; image: string; thumb: string; tachiyomi?: string }
const SAMPLE = process.env.AV_SAMPLE === '1';
const file = SAMPLE ? 'scripts/sample/photos.json' : 'data/photos.json';
const toSiteId = (url = '') => url.replace(/(af_id|affi_id)=[^&/]+-99\d/, `$1=${SITE.affiliateId}`);
const all: Photo[] = (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).works ?? [] : []).map((photo: Photo) => ({ ...photo, url: toSiteId(photo.url), tachiyomi: photo.tachiyomi ? toSiteId(photo.tachiyomi) : undefined }));

// 女優 ID → 写真集（新しい順）
export const photosByActress = new Map<string, Photo[]>();
for (const photo of all) for (const actress of photo.actresses) {
  if (!actresses.has(actress.id)) continue;
  const list = photosByActress.get(actress.id) ?? [];
  list.push(photo);
  photosByActress.set(actress.id, list);
}
export const photos = all.filter((photo) => photo.actresses.some((actress) => actresses.has(actress.id)));
export const isPhotoUpcoming = (photo: Photo) => photo.date > today;
