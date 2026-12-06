// 見本データ（scripts/sample/）を作る：新着100件＋11月以降の人気200件。AV_SAMPLE=1 のビルドで使う（データ全件なしで型を確かめる）
//   node --env-file=.env scripts/make_sample.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { normalize } from './fetch.mjs';
import { slugFor } from './lib/code.mjs';

const { DMM_API_ID, DMM_AFFILIATE_ID } = process.env;
const map = new Map();
for (const [sort, offset, extra] of [['date', 1, ''], ['rank', 1, '&gte_date=2026-11-01T00:00:00'], ['rank', 101, '&gte_date=2026-11-01T00:00:00']]) {
  const response = await fetch(`https://api.dmm.com/affiliate/v3/ItemList?api_id=${DMM_API_ID}&affiliate_id=${DMM_AFFILIATE_ID}&site=FANZA&service=digital&floor=videoa&hits=100&sort=${sort}&offset=${offset}&output=json${extra}`);
  (await response.json()).result.items.forEach((item, index) => map.set(item.content_id, { ...normalize(item), rank: sort === 'rank' ? offset + index : map.get(item.content_id)?.rank }));
}
const works = [...map.values()];
const taken = new Set();
const slugs = {};
for (const work of works) { slugs[work.cid] = slugFor(work.cid, taken); taken.add(slugs[work.cid]); }
mkdirSync('scripts/sample', { recursive: true });
writeFileSync('scripts/sample/works.json', JSON.stringify({ updatedAt: new Date().toISOString(), rankedAt: works[0]?.fetched, works }));
writeFileSync('scripts/sample/slugs.json', JSON.stringify(slugs));
console.log(`見本：${works.length}件`);
