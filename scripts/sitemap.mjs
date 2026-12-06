// サイトマップを作る：dist の全ページ（noindex・404・検索を除く）。1ファイル4万件まで・sitemap-index.xml にまとめる
// 全ページで「canonical が自分自身」を確かめ、1件でも違えば止める
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { htmlFiles, pathOf } from './lib/walk.mjs';

const HOST = process.env.SITE_URL ?? 'https://avtaizen.com';
const CHUNK = 40000;
const groups = { works: [], actress: [], list: [] };
const errors = [];
for (const file of htmlFiles('dist')) {
  const path = pathOf(file);
  if (path === '/404' || path === '/search') continue;
  const html = readFileSync(file, 'utf8');
  if (/<meta name="robots" content="noindex/.test(html)) continue;
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical !== `${HOST}${path}`) { errors.push(`${path} canonical=${canonical}`); continue; }
  groups[path.startsWith('/works/') ? 'works' : path.startsWith('/actress/') ? 'actress' : 'list'].push(`${HOST}${path}`);
}
for (const old of readdirSync('dist').filter((name) => /^sitemap.*\.xml$/.test(name))) rmSync(`dist/${old}`);
const files = [];
for (const [name, urls] of Object.entries(groups)) {
  urls.sort();
  for (let i = 0; i * CHUNK < urls.length; i += 1) {
    const file = `sitemap-${name}${i ? `-${i + 1}` : ''}.xml`;
    writeFileSync(`dist/${file}`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.slice(i * CHUNK, (i + 1) * CHUNK).map((url) => `<url><loc>${url}</loc></url>`).join('\n')}\n</urlset>\n`);
    files.push(file);
  }
}
writeFileSync('dist/sitemap-index.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((file) => `<sitemap><loc>${HOST}/${file}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
for (const error of errors.slice(0, 20)) console.error(`sitemap: ${error}`);
if (errors.length) { console.error(`sitemap: canonical の外れ ${errors.length}件`); process.exit(1); }
// 作品データの件数と、サイトマップの作品の件数がそろっているか
const data = JSON.parse(readFileSync(process.env.AV_SAMPLE === '1' ? 'scripts/sample/works.json' : 'data/works.json', 'utf8'));
if (groups.works.length !== data.works.length) { console.error(`sitemap: 作品ページ ${groups.works.length}件 ≠ データ ${data.works.length}件`); process.exit(1); }
console.log(`sitemap: ${Object.entries(groups).map(([name, urls]) => `${name} ${urls.length.toLocaleString()}`).join('・')}（${files.length}ファイル）`);
