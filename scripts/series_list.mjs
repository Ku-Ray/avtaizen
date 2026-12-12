// FANZA 動画（videoa）のシリーズ名の全件（SeriesSearch）→ data/history/series_all.json
// 名寄せで、直近1年に出ていない古い ID も同じ束に入れるため（12-12）
import { mkdirSync, writeFileSync } from 'node:fs';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const { DMM_API_ID: apiId, DMM_AFFILIATE_ID: affiliateId } = process.env;
const all = [];
for (let offset = 1; ; offset += 500) {
  const params = new URLSearchParams({ api_id: apiId, affiliate_id: affiliateId, floor_id: '43', hits: '500', offset: String(offset), output: 'json' });
  const response = await fetch(`https://api.dmm.com/affiliate/v3/SeriesSearch?${params}`);
  if (!response.ok) throw new Error(`API ${response.status}`);
  const { result } = await response.json();
  const rows = result.series ?? [];
  all.push(...rows.map((row) => ({ id: String(row.series_id), name: row.name, ruby: row.ruby })));
  if (rows.length < 500 || all.length >= Number(result.total_count)) break;
  await sleep(1000);
}
mkdirSync('data/history', { recursive: true });
writeFileSync('data/history/series_all.json', JSON.stringify(all));
console.log(`シリーズ ${all.length}`);
