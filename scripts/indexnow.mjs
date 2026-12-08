// IndexNow：前日からの変更（サイトマップの lastmod）と入口のページを Bing・Yandex などに知らせる（12-08）
// 鍵は公開してよいもの（public/鍵.txt に同じ値）。公開の後に流す：node scripts/indexnow.mjs [dist]
import { readFileSync, readdirSync } from 'node:fs';

const KEY = '6a72e7a6de065abab9565f61903353ea';
const HOST = 'avtaizen.com';
const DIST = process.argv[2] ?? 'dist';
const since = new Date(Date.now() + 9 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
const urls = new Set(['/', '/new', '/upcoming', '/sale', '/ranking', '/cheap'].map((path) => `https://${HOST}${path}`));
for (const file of readdirSync(DIST).filter((name) => /^sitemap-.+\.xml$/.test(name) && name !== 'sitemap-index.xml')) {
  for (const [, loc, lastmod] of readFileSync(`${DIST}/${file}`, 'utf8').matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)) {
    if (lastmod && lastmod.slice(0, 10) >= since) urls.add(loc);
  }
}
const list = [...urls].slice(0, 10_000);
const res = await fetch(process.env.INDEXNOW_ENDPOINT ?? 'https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: list }),
});
console.log(`IndexNow: ${list.length.toLocaleString()}件（${since} 以降の変更）→ ${res.status}`);
if (res.status >= 400) process.exitCode = 1;
