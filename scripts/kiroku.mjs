// 記録を計算して data/kiroku.json に書く（AV大全「つながりと記録」12-12）
//   node scripts/kiroku.mjs
// 入力：data/works.json（直近1年＋予約）・data/history/{actress,series}/*.json（全期間）・data/history/series_all.json・data/actresses.json・data/subscription.json
// 出力のページ：シリーズの系譜・女優の活動の記録・月別の新人デビュー・毎月の白書。作品ページは作らない（AV番付と分ける）
// 文は書かない。ここで作るのは「計算した事実」だけ（ページ側で数字を並べる）
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { schoolish, seriesExcluded } from './lib/kiroku.mjs';
import { MINOR_NG } from './lib/minor.mjs';

const DAY = 86_400_000;
const today = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const load = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
// 総集編・ベストと、AIリマスター（昔の作品の出し直し）は「出演作」の数・デビュー・年表に入れない
const isComp = (w) => w.genres?.some((g) => g.id === '6003' || g.id === '6608') || /総集編|ベスト|BEST|時間SP|コンプリート|リマスター/i.test(w.title) || /ai$/.test(w.cid) || /リマスター/.test(w.series?.name ?? '');
const isVR = (w) => w.genres?.some((g) => g.id === '6793');
const isDebutGenre = (w) => w.genres?.some((g) => g.id === '6006');
// 学校・未成年を連想させる題（伏せ字の「●学」「○等学」なども）：数には入れるが、題を載せない・主役にしない
const minorTitle = (w) => MINOR_NG.some((word) => w.title.includes(word)) || schoolish(w.title);
const year = (d) => d.slice(0, 4);
const month = (d) => d.slice(0, 7);
const countBy = (list, key) => {
  const map = new Map();
  for (const item of list) {
    const k = key(item);
    if (k == null) continue;
    for (const one of Array.isArray(k) ? k : [k]) {
      const id = typeof one === 'object' ? one.id : one;
      const entry = map.get(id) ?? { ...(typeof one === 'object' ? one : { id }), n: 0 };
      entry.n += 1;
      map.set(id, entry);
    }
  }
  return [...map.values()].sort((a, b) => b.n - a.n);
};
const weightedStar = (list) => {
  let sum = 0;
  let count = 0;
  for (const w of list) if (w.reviewAverage && w.reviewCount) { sum += w.reviewAverage * w.reviewCount; count += w.reviewCount; }
  return count ? { average: Math.round((sum / count) * 100) / 100, count } : null;
};
// 作品の行（ページに出す値だけ）
const row = (w, samples = 0) => ({
  ...(samples && sampleMap.get(w.cid)?.length ? { samples: sampleMap.get(w.cid).slice(0, samples) } : {}),
  cid: w.cid, title: w.title, date: w.date, maker: w.maker?.name ?? '', label: w.label?.name ?? '',
  actresses: (w.actresses ?? []).map((a) => ({ id: a.id, name: a.name })), directors: (w.directors ?? []).map((d) => d.name),
  image: w.image, thumb: w.thumb, movie: w.movie, price: w.price, listPrice: w.listPrice, sale: w.sale?.end ? w.sale.end.slice(0, 10) : undefined,
  subscription: !!w.subscription, star: w.reviewAverage ?? null, reviews: w.reviewCount ?? 0, rank: w.rank ?? null, minutes: w.minutes ?? null,
  vr: isVR(w), comp: isComp(w), school: minorTitle(w),
});

// ---- 作品をまとめる（works.json を優先：人気の順位・見放題・価格が今の値）
const store = load('data/works.json', { works: [] });
const subscription = new Set(load('data/subscription.json', { cids: [] }).cids);
// サンプル画像（pics.dmm.co.jp）：works.json の作品だけ持っている。主役の作品の帯に使う
const sampleMap = new Map(store.works.filter((w) => w.samples?.length).map((w) => [w.cid, w.samples]));
const all = new Map();
const addWork = (w) => {
  if (!w?.cid || !w.date || w.floor) return;
  const prev = all.get(w.cid);
  all.set(w.cid, prev ? { ...w, ...prev } : { ...w, subscription: w.subscription || subscription.has(w.cid) });
};
for (const w of store.works) addWork(w);
const readDir = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => load(`${dir}/${f}`, null)).filter(Boolean) : []);
const actressFiles = readDir('data/history/actress');
const seriesFiles = readDir('data/history/series');
for (const file of [...actressFiles, ...seriesFiles]) for (const w of file.works) addWork(w);
const works = [...all.values()].sort((a, b) => a.date.localeCompare(b.date) || a.cid.localeCompare(b.cid));
const profiles = load('data/actresses.json', { actresses: {} }).actresses;

// ---- シリーズの名寄せ（束ねる規則：名前を整え、短い方の名前が長い方に含まれていれば同じ束。5文字以上だけ）
const norm = (name) =>
  name.normalize('NFKC').replace(/[（(][^）)]*[）)]$/, '').replace(/[\s・!！?？、。「」『』【】~〜\-－]/g, '').replace(/[〇○◯]/g, '○').toLowerCase();
const seriesAll = load('data/history/series_all.json', []);
const seriesName = new Map(seriesAll.map((s) => [s.id, s.name]));
const fetchedSeries = new Map(seriesFiles.map((f) => [String(f.id), f]));
for (const w of works) if (w.series && !seriesName.has(w.series.id)) seriesName.set(w.series.id, w.series.name);
// 同じ会社のメーカー（名寄せで「同じメーカー」とみなす。公式の会社の系列だけ）
const MAKER_GROUPS = [['SODクリエイト', 'サディスティックヴィレッジ', 'サディヴィレナウ！', 'SOD Prime', 'SODVR']];
const makerKey = (name) => {
  const head = String(name ?? '').split('/')[0];
  const group = MAKER_GROUPS.findIndex((g) => g.includes(head));
  return group >= 0 ? `group${group}` : head;
};
const seriesMakers = new Map();
for (const w of works) if (w.series && w.maker) (seriesMakers.get(w.series.id) ?? seriesMakers.set(w.series.id, new Set()).get(w.series.id)).add(makerKey(w.maker.name));
// 核（束の代表の名前）：取った系列の中で、ほかの名前に含まれる最も短い名前
const cores = [...fetchedSeries.keys()].map((id) => ({ id, name: seriesName.get(id) ?? '', key: norm(seriesName.get(id) ?? '') })).filter((c) => c.key.length >= 5 && !seriesExcluded(c.name));
cores.sort((a, b) => a.key.length - b.key.length);
const bundleOf = new Map(); // series id → 束の代表 id
const bundles = new Map(); // 代表 id → { ids:Set }
const candidates = new Set(); // 名前は合うが作品をまだ取っていない ID（history.mjs series-id で取る）
for (const core of cores) {
  if (bundleOf.has(core.id)) continue;
  const ids = new Set([core.id]);
  const coreMakers = seriesMakers.get(core.id) ?? new Set();
  for (const [id, name] of seriesName) {
    if (id === core.id || bundleOf.has(id) || seriesExcluded(name)) continue;
    if (!norm(name).includes(core.key)) continue;
    // 名前が合っても、メーカー（同じ会社を含む）が重ならなければ別の企画
    const makers = seriesMakers.get(id);
    if (!makers) { candidates.add(id); continue; }
    if ([...makers].some((m) => coreMakers.has(m))) ids.add(id);
  }
  for (const id of ids) bundleOf.set(id, core.id);
  bundles.set(core.id, { ids });
}
writeFileSync('data/history/series_candidates.txt', [...candidates].join('\n'));

// ---- シリーズのページ
const seriesPages = [];
for (const [mainId, { ids }] of bundles) {
  const list = works.filter((w) => w.series && ids.has(w.series.id));
  const main = list.filter((w) => !isComp(w));
  if (main.length < 8) continue;
  const past = main.filter((w) => w.date <= today);
  const upcoming = main.filter((w) => w.date > today);
  const dates = [...new Set(past.map((w) => w.date))];
  const gaps = dates.slice(1).map((d, i) => days(dates[i], d));
  const byYear = countBy(main, (w) => year(w.date)).sort((a, b) => a.id.localeCompare(b.id));
  const actresses = countBy(main, (w) => w.actresses);
  const directors = countBy(main, (w) => w.directors);
  const makers = countBy(main, (w) => w.maker);
  const members = [...ids].map((id) => ({ id, name: seriesName.get(id) ?? id, n: list.filter((w) => w.series.id === id).length })).filter((m) => m.n).sort((a, b) => b.n - a.n);
  const ordinal = new Map(main.map((w, i) => [w.cid, i + 1]));
  // ヒーロー＝レビュー件数×平均が一番（同点は新しい方）
  const hero = past.filter((w) => !minorTitle(w)).sort((a, b) => (b.reviewCount ?? 0) * (b.reviewAverage ?? 0) - (a.reviewCount ?? 0) * (a.reviewAverage ?? 0) || b.date.localeCompare(a.date))[0];
  const popularity = main.reduce((s, w) => s + (w.rank ? 1 / Math.sqrt(w.rank) : 0), 0);
  seriesPages.push({
    id: mainId,
    name: members[0] && members.find((m) => m.id === mainId) ? seriesName.get(mainId) : members[0]?.name,
    members,
    total: list.length, main: main.length, comps: list.length - main.length,
    first: main[0].date, last: past.at(-1)?.date ?? null, next: upcoming[0]?.date ?? null, upcoming: upcoming.length,
    spanDays: past.length ? days(main[0].date, past.at(-1).date) : 0,
    gapAvg: gaps.length ? Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length) : null,
    gapMax: gaps.length ? Math.max(...gaps) : null,
    sinceLast: past.length ? days(past.at(-1).date, today) : null,
    byYear: byYear.map((y) => ({ year: y.id, n: y.n })),
    actressCount: actresses.length, actresses: actresses.slice(0, 12).map(({ id, name, n }) => ({ id, name, n })),
    noActress: main.filter((w) => !w.actresses?.length).length,
    directorCount: directors.length, directors: directors.slice(0, 6).map(({ name, n }) => ({ name, n })),
    makers: makers.slice(0, 4).map(({ name, n }) => ({ name, n })),
    vr: main.filter(isVR).length,
    star: weightedStar(main),
    subscription: main.filter((w) => w.subscription).length,
    hero: hero ? { ...row(hero, 8), ord: ordinal.get(hero.cid) } : null,
    // まず見るならこの6本：レビュー件数×平均の上位（学校を連想させる題は除く）
    picks: past.filter((w) => !minorTitle(w)).sort((a, b) => (b.reviewCount ?? 0) * (b.reviewAverage ?? 0) - (a.reviewCount ?? 0) * (a.reviewAverage ?? 0) || b.date.localeCompare(a.date)).slice(0, 6).map((w) => ({ ...row(w), ord: ordinal.get(w.cid) })),
    rows: main.filter((w) => !minorTitle(w)).map((w) => ({ ...row(w), ord: ordinal.get(w.cid) })),
    popularity,
  });
}
seriesPages.sort((a, b) => b.popularity - a.popularity);

// ---- 女優のページ
const nameParts = (name) => {
  const m = name.match(/^(.+?)（(.+)）$/);
  return m ? { name: m[1], old: m[2].split(/[、,]/) } : { name, old: [] };
};
const actressPages = [];
const seriesPageOf = new Map(seriesPages.map((s) => [s.id, s]));
for (const file of actressFiles) {
  const id = String(file.id);
  const list = works.filter((w) => w.actresses?.some((a) => a.id === id));
  const main = list.filter((w) => !isComp(w));
  if (main.length < 5) continue;
  const raw = list.find((w) => w.actresses.some((a) => a.id === id)).actresses.find((a) => a.id === id);
  const { name, old } = nameParts(raw.name);
  const past = main.filter((w) => w.date <= today);
  const upcoming = main.filter((w) => w.date > today);
  const solo = main.filter((w) => w.actresses.length === 1);
  const debut = main[0];
  const debutTagged = main.find(isDebutGenre);
  const byYear = [...new Set(main.map((w) => year(w.date)))].sort().map((y) => {
    const inYear = main.filter((w) => year(w.date) === y);
    const soloYear = inYear.filter((w) => w.actresses.length === 1);
    return { year: y, n: inYear.length, solo: soloYear.length, makerCount: countBy(soloYear.length ? soloYear : inYear, (w) => w.maker).length, makers: countBy(soloYear.length ? soloYear : inYear, (w) => w.maker).slice(0, 3).map(({ name: m, n }) => ({ name: m, n })) };
  });
  // メーカーの移り変わり：年ごとの単体作品で一番多いメーカーが同じ年をつなげた区間
  const eras = [];
  for (const y of byYear.filter((y) => y.year <= year(today))) {
    const top = y.makers[0];
    if (!top) continue;
    const base = y.solo || y.n;
    // 一番多いメーカーが単体の半分以上ならそのメーカー、そうでなければ「複数のメーカー」（専属かどうかは言わない・数だけ）
    const maker = top.n * 2 >= base ? top.name : '';
    const last = eras.at(-1);
    if (last && last.maker === maker) { last.to = y.year; last.n += base; last.makers = Math.max(last.makers, y.makerCount); } else eras.push({ maker, from: y.year, to: y.year, n: base, makers: y.makerCount });
  }
  const mergedEras = eras;
  const costars = countBy(main, (w) => w.actresses.filter((a) => a.id !== id).map((a) => ({ id: a.id, name: nameParts(a.name).name }))).slice(0, 8);
  const series = countBy(main.filter((w) => w.series && !seriesExcluded(w.series.name)), (w) => {
    const b = bundleOf.get(w.series.id);
    return { id: b ?? w.series.id, name: b ? seriesName.get(b) : w.series.name };
  }).slice(0, 6).map((s) => ({ id: s.id, name: s.name, n: s.n }));
  const directors = countBy(main, (w) => w.directors).slice(0, 6).map(({ name: d, n }) => ({ name: d, n }));
  const peak = [...byYear].sort((a, b) => b.n - a.n)[0];
  const profile = profiles[id] ?? {};
  const popularity = main.reduce((s, w) => s + (w.rank ? 1 / Math.sqrt(w.rank) : 0), 0);
  actressPages.push({
    id, name, ruby: raw.ruby ?? profile.ruby ?? '', old,
    profile: { height: profile.height, cup: profile.cup, birthday: profile.birthday, image: profile.image },
    total: list.length, main: main.length, comps: list.length - main.length, solo: solo.length, vr: main.filter(isVR).length,
    debut: row(debut, 8), debutTagged: debutTagged && debutTagged.cid !== debut.cid ? row(debutTagged) : null,
    first: debut.date, last: past.at(-1)?.date ?? null, next: upcoming.find((w) => !minorTitle(w)) ? row(upcoming.find((w) => !minorTitle(w)), 8) : null, upcoming: upcoming.length, nextDate: upcoming[0]?.date ?? null,
    sinceLast: past.length ? days(past.at(-1).date, today) : null,
    spanDays: past.length ? days(debut.date, past.at(-1).date) : 0,
    byYear, peak: peak ? { year: peak.year, n: peak.n } : null,
    eras: mergedEras, makerCount: countBy(main, (w) => w.maker).length,
    costars: costars.map(({ id: cid, name: cname, n }) => ({ id: cid, name: cname, n })),
    series, directors,
    star: weightedStar(main),
    subscription: main.filter((w) => w.subscription).length,
    latest: past.filter((w) => !minorTitle(w)).at(-1) ? row(past.filter((w) => !minorTitle(w)).at(-1), 8) : null,
    rows: main.filter((w) => !minorTitle(w)).map(row),
    popularity,
  });
}
actressPages.sort((a, b) => b.popularity - a.popularity);

// ---- 月別の新人デビュー（デビュー作品のジャンル＋その女優の記録上いちばん古い出演作）
const firstSeen = new Map();
for (const w of works) if (!isComp(w)) for (const a of w.actresses ?? []) if (!firstSeen.has(a.id)) firstSeen.set(a.id, w.date);
const actressWorks = new Map();
for (const w of works) if (!isComp(w)) for (const a of w.actresses ?? []) (actressWorks.get(a.id) ?? actressWorks.set(a.id, []).get(a.id)).push(w);
const debutsByMonth = new Map();
for (const w of works) {
  if (!isDebutGenre(w) || w.actresses?.length !== 1 || isComp(w)) continue;
  const a = w.actresses[0];
  if (firstSeen.get(a.id) !== w.date) continue;
  const mine = actressWorks.get(a.id) ?? [];
  const after = mine.filter((x) => x.date > w.date);
  const p = profiles[a.id] ?? {};
  const entry = { ...row(w), actress: { id: a.id, name: nameParts(a.name).name, height: p.height, cup: p.cup }, after: after.filter((x) => x.date <= today).length, nextDate: after.find((x) => x.date > today)?.date ?? null };
  (debutsByMonth.get(month(w.date)) ?? debutsByMonth.set(month(w.date), []).get(month(w.date))).push(entry);
}
const dataSince = store.works.filter((w) => !w.floor).map((w) => w.date).sort()[0] ?? '2025-12-10';
const debutPages = [...debutsByMonth.entries()]
  .filter(([m]) => m > month(dataSince))
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([m, list]) => {
    list.sort((a, b) => a.date.localeCompare(b.date) || (a.rank ?? 1e9) - (b.rank ?? 1e9));
    const hero = [...list].filter((x) => !x.school).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9))[0] ?? null;
    return { month: m, count: list.length, makers: countBy(list, (x) => x.maker).map(({ id: name, n }) => ({ name, n })), hero: hero?.cid ?? null, rows: list };
  });
debutPages.forEach((p, i) => { p.prev = debutPages[i - 1]?.count ?? null; });

// ---- 毎月の白書（その月に発売された作品・取得時点で配信中のもの）
const current = store.works.filter((w) => !w.floor);
const months = [...new Set(current.map((w) => month(w.date)))].filter((m) => m > month(dataSince) && m < month(today)).sort();
const debutCount = new Map(debutPages.map((p) => [p.month, p.count]));
const hakusho = months.map((m) => {
  const list = current.filter((w) => month(w.date) === m);
  const main = list.filter((w) => !isComp(w));
  const hdPrice = (w) => w.deliveries?.find((d) => d.type === 'hd')?.price ?? w.deliveries?.find((d) => d.type === 'download')?.price;
  const priced = main.filter(hdPrice);
  const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
  return {
    month: m, total: list.length, main: main.length, comps: list.length - main.length,
    vr: list.filter(isVR).length, solo: main.filter((w) => w.actresses?.length === 1).length, noActress: main.filter((w) => !w.actresses?.length).length,
    debut: debutCount.get(m) ?? 0,
    makers: countBy(list, (w) => w.maker).slice(0, 15).map(({ name, n }) => ({ name, n })), makerCount: countBy(list, (w) => w.maker).length,
    priceMedian: median(priced.map(hdPrice)), minutesMedian: median(main.filter((w) => w.minutes).map((w) => w.minutes)),
    subscription: list.filter((w) => subscription.has(w.cid)).length,
    star: weightedStar(main),
    top: [...main].filter((w) => w.rank && !minorTitle(w)).sort((a, b) => a.rank - b.rank).slice(0, 10).map(row),
    actressTop: countBy(main, (w) => w.actresses).slice(0, 10).map(({ id, name, n }) => ({ id, name: nameParts(name).name, n })),
  };
});
hakusho.forEach((h, i) => { h.prev = hakusho[i - 1] ? { total: hakusho[i - 1].total, main: hakusho[i - 1].main, vr: hakusho[i - 1].vr, debut: hakusho[i - 1].debut, priceMedian: hakusho[i - 1].priceMedian } : null; });
const monthly = hakusho.map((h) => ({ month: h.month, total: h.total, vr: h.vr, debut: h.debut }));

// 累計レビュー件数の順位（12-12 部門会議）：AV大全が全期間を記録している女優・シリーズの中での順位。
// 売上ではない（FANZA は売上の数を出していない）。レビュー件数＝FANZA に実際に付いたレビューの数の合計（総集編を除く）
const rankBy = (list) => {
  const sorted = [...list].filter((x) => x.star?.count).sort((a, b) => b.star.count - a.star.count);
  sorted.forEach((x, i) => { x.reviewRank = i + 1; });
  list.forEach((x) => { x.reviewPool = sorted.length; });
};
rankBy(seriesPages);
rankBy(actressPages);
writeFileSync('data/kiroku.json', JSON.stringify({ today, dataSince, series: seriesPages, actresses: actressPages, debut: debutPages, hakusho, monthly }));
console.log(`kiroku：シリーズ ${seriesPages.length}（束 ${bundles.size}）・女優 ${actressPages.length}・デビュー ${debutPages.length}か月・白書 ${hakusho.length}か月`);
