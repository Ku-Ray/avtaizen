// サイトマップを作る：dist の全ページ（noindex・404・検索を除く）。1ファイル4万件まで・sitemap-index.xml にまとめる
// 作品は「発売前」「直近30日の新作」「それ以外」に分ける（新しい物から読ませる・GSC で種類ごとに読み込み数を見る）
// 作品の lastmod は実際に中身が変わった日：最初に記録した日・発売日（発売前→発売済みで中身が変わる）・最後に価格が変わった日
// 全ページで「canonical が自分自身」を確かめ、1件でも違えば止める
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { htmlFiles, pathOf } from './lib/walk.mjs';

const HOST = process.env.SITE_URL ?? 'https://avtaizen.com';
const CHUNK = 40000;
const SAMPLE = process.env.AV_SAMPLE === '1';
const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const newSince = new Date(Date.now() + 9 * 3_600_000 - 30 * 86_400_000).toISOString().slice(0, 10);
const data = JSON.parse(readFileSync(SAMPLE ? 'scripts/sample/works.json' : 'data/works.json', 'utf8'));
const slugs = JSON.parse(readFileSync(SAMPLE ? 'scripts/sample/slugs.json' : 'data/slugs.json', 'utf8'));
// 価格の記録：作品ごとの最初の記録日と、最後に値が変わった日
const firstSeen = new Map();
const lastChange = new Map();
const DB = SAMPLE ? 'scripts/sample/prices.sqlite' : 'data/prices.sqlite';
if (existsSync(DB)) {
  const db = new (await import('node:sqlite')).DatabaseSync(DB, { readOnly: true });
  for (const row of db.prepare('SELECT cid, MIN(start) first, MAX(start) last FROM price_runs GROUP BY cid').all()) {
    firstSeen.set(row.cid, row.first);
    lastChange.set(row.cid, row.last);
  }
  db.close();
}
const workInfo = new Map();
for (const work of data.works) {
  const dates = [firstSeen.get(work.cid), lastChange.get(work.cid), work.date <= today ? work.date : undefined].filter(Boolean);
  const kind = work.date > today ? 'works-upcoming' : work.date >= newSince ? 'works-new' : 'works';
  workInfo.set(`/works/${slugs[work.cid] ?? work.cid}`, { kind, lastmod: dates.sort().at(-1) });
}
// ジャンル拡大（漫画・同人・アニメ・12-10 点検 S5）：別のファイルにして GSC で読み込み数を分けて見る。作品ページの lastmod＝最初に載せた日か発売日の新しい方、一覧は毎日変わるので今日
const genreInfo = new Map();
for (const [prefix, file] of [['/comic/', 'data/comic_books.json'], ['/doujin/', 'data/doujin_books.json'], ['/anime/', 'data/anime_works.json']]) {
  if (SAMPLE || !existsSync(file)) continue;
  for (const item of Object.values(JSON.parse(readFileSync(file, 'utf8')))) {
    genreInfo.set(`${prefix}${item.cid}`, [item.firstSeen, item.date <= today ? item.date : undefined].filter(Boolean).sort().at(-1));
  }
}
const isGenre = (path) => /^\/(comic|doujin|anime)(\/|$)/.test(path);
const groups = { 'works-upcoming': [], 'works-new': [], works: [], actress: [], genre: [], list: [] };
const errors = [];
for (const file of htmlFiles('dist')) {
  const path = pathOf(file);
  if (path === '/404' || path === '/search') continue;
  const html = readFileSync(file, 'utf8');
  if (/<meta name="robots" content="noindex/.test(html)) continue;
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical !== `${HOST}${path}`) { errors.push(`${path} canonical=${canonical}`); continue; }
  const info = workInfo.get(path);
  if (path.startsWith('/works/') && !info) { errors.push(`${path} データに無い作品`); continue; }
  if (!info && isGenre(path)) { groups.genre.push({ loc: `${HOST}${path}`, lastmod: genreInfo.get(path) ?? (/\/series\/\d/.test(path) ? undefined : today) }); continue; }
  groups[info ? info.kind : path.startsWith('/actress/') ? 'actress' : 'list'].push({ loc: `${HOST}${path}`, lastmod: info?.lastmod });
}
for (const old of readdirSync('dist').filter((name) => /^sitemap.*\.xml$/.test(name))) rmSync(`dist/${old}`);
const files = [];
for (const [name, urls] of Object.entries(groups)) {
  if (!urls.length) continue;
  urls.sort((a, b) => (b.lastmod ?? '').localeCompare(a.lastmod ?? '') || a.loc.localeCompare(b.loc));
  for (let i = 0; i * CHUNK < urls.length; i += 1) {
    const file = `sitemap-${name}${i ? `-${i + 1}` : ''}.xml`;
    writeFileSync(`dist/${file}`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.slice(i * CHUNK, (i + 1) * CHUNK).map((url) => `<url><loc>${url.loc}</loc>${url.lastmod ? `<lastmod>${url.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
    files.push(file);
  }
}
writeFileSync('dist/sitemap-index.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${files.map((file) => `<sitemap><loc>${HOST}/${file}</loc></sitemap>`).join('\n')}\n</sitemapindex>\n`);
for (const error of errors.slice(0, 20)) console.error(`sitemap: ${error}`);
if (errors.length) { console.error(`sitemap: canonical の外れ ${errors.length}件`); process.exit(1); }
// 作品データの件数と、サイトマップの作品の件数がそろっているか
const workCount = groups.works.length + groups['works-new'].length + groups['works-upcoming'].length;
if (workCount !== data.works.length) { console.error(`sitemap: 作品ページ ${workCount}件 ≠ データ ${data.works.length}件`); process.exit(1); }
console.log(`sitemap: ${Object.entries(groups).map(([name, urls]) => `${name} ${urls.length.toLocaleString()}`).join('・')}（${files.length}ファイル）`);
