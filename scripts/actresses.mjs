// DMM 女優検索 API から、AV大全に出てくる女優のプロフィール（サイズ・生年月日・写真など）を data/actresses.json に貯める
//   node --env-file=.env scripts/actresses.mjs        … 7日おきに全件（約610回・1秒おき）、ほかの日は足りない女優だけ1人ずつ（最大200人）
//   ACTRESS_FULL=1 node --env-file=.env scripts/actresses.mjs … 今すぐ全件
// 対象＝data/works.json の出演者＋data/identify.json の特定済の女優。項目は API のまま（空・「----」は持たない）
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

const STORE = 'data/actresses.json';
const ENDPOINT = 'https://api.dmm.com/affiliate/v3/ActressSearch';
const FULL_DAYS = 7;
const MISSING_MAX = 200;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jstDate = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const read = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
const value = (text) => (text && !/^[-－ー\s]*$/.test(String(text)) ? String(text) : undefined);

export function profile(a) {
  const entry = {
    name: a.name,
    ruby: value(a.ruby),
    bust: value(a.bust),
    cup: value(a.cup),
    waist: value(a.waist),
    hip: value(a.hip),
    height: value(a.height),
    birthday: value(a.birthday),
    blood: value(a.blood_type),
    hobby: value(a.hobby),
    pref: value(a.prefectures),
    image: a.imageURL?.large?.replace(/^http:/, 'https:'),
  };
  return Object.fromEntries(Object.entries(entry).filter(([, v]) => v !== undefined));
}

async function call(params) {
  const query = new URLSearchParams({ api_id: process.env.DMM_API_ID, affiliate_id: process.env.DMM_AFFILIATE_ID, output: 'json', ...params });
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(1000);
    try {
      const json = await (await fetch(`${ENDPOINT}?${query}`)).json();
      if (json?.result) return json.result;
    } catch {}
    await sleep(3000 * (attempt + 1));
  }
  return { actress: [], total_count: 0 };
}

async function main() {
  if (!process.env.DMM_API_ID) throw new Error('DMM_API_ID がありません');
  const works = read('data/works.json', { works: [] }).works;
  const identify = read('data/identify.json', { works: {} }).works ?? {};
  const wanted = new Set([...works.flatMap((w) => w.actresses.map((a) => a.id)), ...Object.values(identify).flatMap((e) => e.names.map((a) => a.id))]);
  const store = read(STORE, { full: '', actresses: {} });
  const today = jstDate();
  const fullDue = process.env.ACTRESS_FULL === '1' || !store.full || store.full <= jstDate(Date.now() - FULL_DAYS * 86_400_000);

  if (fullDue) {
    const next = {};
    let total = Infinity;
    for (let offset = 1; offset <= total && offset <= 100_000; offset += 100) {
      const result = await call({ hits: '100', offset: String(offset) });
      total = Number(result.total_count ?? 0);
      for (const a of result.actress ?? []) if (wanted.has(String(a.id))) next[String(a.id)] = profile(a);
      if (!(result.actress ?? []).length) break;
    }
    if (Object.keys(next).length > Object.keys(store.actresses).length * 0.8) {
      store.actresses = next;
      store.full = today;
    } else console.log('actresses: 全件の取得が少なすぎるので前のデータを残します');
  }
  const missing = [...wanted].filter((id) => !store.actresses[id]).slice(0, MISSING_MAX);
  for (const id of missing) {
    const result = await call({ actress_id: id });
    const a = (result.actress ?? [])[0];
    if (a) store.actresses[id] = profile(a);
  }
  writeFileSync(`${STORE}.tmp`, JSON.stringify(store));
  renameSync(`${STORE}.tmp`, STORE);
  console.log(`actresses: ${Object.keys(store.actresses).length} 人（対象 ${wanted.size} 人・${fullDue ? '全件' : `足りない分 ${missing.length} 人`}）`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
