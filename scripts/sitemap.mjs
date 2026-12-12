// サイトマップ（12-12〜「つながりと記録」）：dist の全ページ（noindex・404 を除く）を種類ごとのファイルに
// 全ページで「canonical が自分自身」を確かめ、1件でも違えば止める
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { htmlFiles, pathOf } from './lib/walk.mjs';

const HOST = process.env.SITE_URL ?? 'https://avtaizen.com';
const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const groups = { series: [], actress: [], debut: [], hakusho: [], list: [] };
const errors = [];
for (const file of htmlFiles('dist')) {
  const path = pathOf(file);
  if (path === '/404') continue;
  const html = readFileSync(file, 'utf8');
  if (/<meta name="robots" content="noindex/.test(html)) continue;
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical !== `${HOST}${path}`) { errors.push(`${path} canonical=${canonical}`); continue; }
  const kind = path.match(/^\/(series|actress|debut|hakusho)\/./)?.[1] ?? 'list';
  groups[kind].push({ loc: `${HOST}${path}`, lastmod: today });
}
for (const old of readdirSync('dist').filter((name) => /^sitemap.*\.xml$/.test(name))) rmSync(`dist/${old}`);
const files = [];
for (const [name, urls] of Object.entries(groups)) {
  if (!urls.length) continue;
  urls.sort((a, b) => a.loc.localeCompare(b.loc));
  const file = `sitemap-${name}.xml`;
  writeFileSync(`dist/${file}`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((url) => `<url><loc>${url.loc}</loc><lastmod>${url.lastmod}</lastmod></url>`).join('\n')}\n</urlset>\n`);
  files.push(file);
}
writeFileSync('dist/sitemap-index.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((file) => `<sitemap><loc>${HOST}/${file}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${HOST}/sitemap-index.xml\n`);
for (const error of errors.slice(0, 20)) console.error(`sitemap: ${error}`);
if (errors.length) { console.error(`sitemap: canonical の外れ ${errors.length}件`); process.exit(1); }
console.log(`sitemap: ${Object.entries(groups).map(([name, urls]) => `${name} ${urls.length}`).join('・')}`);
