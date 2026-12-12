// ビルド結果の検査（全ページ）。1件でも外れたら止める（12-12〜「つながりと記録」）
//  ・フッター：PR表記・18歳未満のお断り・FANZA Webサービスのクレジット
//  ・画像は DMM の画像サーバー（pics.dmm.co.jp・awsimgsrc.dmm.co.jp/pics_dig/）だけ＋自前の図（SVG はページの中）
//  ・外へのリンク：FANZA（ID 無しの間は video.dmm.co.jp / www.dmm.co.jp の URL そのまま、専用 ID が出たら al.fanza.co.jp＋その ID だけ）・AV番付は1ページ1本まで
//  ・raykudo-001・API 用の ID（-99x）がページに出ていない
//  ・「独自でないページは出さない」（ブリーフ §4）：記録のページ（/series/・/actress/・/debut/・/hakusho/{x}）は自前の図が1枚以上・事実の欄がある・広告の作品リンクは20本まで
//  ・iframe を最初から入れない（サンプルは押したときに読み込む）
import { readFileSync } from 'node:fs';
import { htmlFiles, pathOf } from './lib/walk.mjs';
import { schoolish } from './lib/kiroku.mjs';

const DIST = process.argv[2] ?? 'dist';
const { affiliateId } = JSON.parse(readFileSync(new URL('../src/site.json', import.meta.url), 'utf8'));
const FANZA_HOSTS = affiliateId ? new Set(['al.fanza.co.jp']) : new Set(['video.dmm.co.jp', 'www.dmm.co.jp']);
const OTHER_HOSTS = new Set(['affiliate.dmm.com', 'avbanzuke.com']);
const MAX_WORK_LINKS = 20;
let failed = 0;
let checked = 0;
for (const file of htmlFiles(DIST)) {
  const html = readFileSync(file, 'utf8');
  const path = pathOf(file);
  const errors = [];
  checked += 1;
  if (!html.includes('PR｜当サイトはアフィリエイト広告を利用しています')) errors.push('PR表記がない');
  if (!html.includes('18歳未満のかたはご利用いただけません')) errors.push('18歳未満のお断りの一文がない');
  if (!html.includes('Powered by FANZA Webサービス')) errors.push('FANZA Webサービスのクレジットがない');
  for (const [, src] of html.matchAll(/<img[^>]+src="([^"]+)"/g)) {
    if (!src.startsWith('https://pics.dmm.co.jp/') && !src.startsWith('https://awsimgsrc.dmm.co.jp/pics_dig/')) errors.push(`許可外の画像：${src.slice(0, 80)}`);
  }
  const workLinks = new Set();
  let banzuke = 0;
  for (const [tag, href] of html.matchAll(/<a\b[^>]*?\bhref="(https?:\/\/[^"]+)"[^>]*>/g)) {
    let url;
    try { url = new URL(href.replace(/&amp;/g, '&')); } catch { errors.push(`壊れたリンク：${href.slice(0, 60)}`); continue; }
    if (url.hostname === 'avbanzuke.com') { banzuke += 1; continue; }
    if (OTHER_HOSTS.has(url.hostname)) continue;
    if (!FANZA_HOSTS.has(url.hostname)) { errors.push(`許可外の外部リンク：${href.slice(0, 80)}`); continue; }
    if (affiliateId && url.searchParams.get('af_id') !== affiliateId) errors.push(`広告リンクの ID が専用でない：${url.searchParams.get('af_id')}`);
    if (!/rel="sponsored nofollow noopener"/.test(tag)) errors.push('FANZA へのリンクの rel がない');
    const landing = affiliateId ? url.searchParams.get('lurl') ?? '' : url.href;
    const cid = landing.match(/content\/\?id=([^&]+)/)?.[1];
    if (cid) workLinks.add(cid);
  }
  if (banzuke > 1) errors.push(`AV番付へのリンクが${banzuke}本（1本まで）`);
  if (workLinks.size > MAX_WORK_LINKS) errors.push(`作品へのリンクが${workLinks.size}本（${MAX_WORK_LINKS}本まで）`);
  for (const [, src] of html.matchAll(/data-sample-src="([^"]+)"/g)) {
    const url = new URL(src.replace(/&amp;/g, '&'));
    if (!/(^|\.)dmm\.co\.jp$/.test(url.hostname)) errors.push(`サンプル動画の埋め込み先が DMM でない：${src.slice(0, 60)}`);
    if (/affi_id=/.test(src) && !(affiliateId && src.includes(`affi_id=${affiliateId}`))) errors.push('サンプル動画に専用でない ID');
  }
  if (/raykudo-001|raykudo-99\d/.test(html)) errors.push('専用でない ID（raykudo-001 / API 用）がページに出ている');
  if (/<iframe/i.test(html)) errors.push('iframe が最初から入っている');
  // 学校・未成年を連想させる語が、題・名前・属性（サンプルの題）に出ていない（18歳未満のお断りの一文は除く）
  const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/18歳未満/g, '');
  const hit = text.match(/.{0,20}(?:[○●〇◯×][学校]|[○●〇◯×]等|高校|商業|女子[○●〇◯×]生|生徒|部活|放課後|在学|卒業|体育着|スク水|ブルマ|ランドセル|JK|ＪＫ|女子校生|女子高生|制服|学園|少女|ロリ).{0,10}/);
  if (hit && schoolish(hit[0])) errors.push(`学校を連想させる語：${hit[0].replace(/<[^>]+>/g, '')}`);
  if (/^\/(series|actress|debut|hakusho)\/./.test(path)) {
    if (!/data-chart/.test(html)) errors.push('自前の図が無い');
    if (!/class="facts"|<table/.test(html)) errors.push('事実の欄が無い');
  }
  for (const error of errors) console.error(`${path}: ${error}`);
  if (errors.length) failed += 1;
  if (failed > 50) break;
}
if (failed) { console.error(`lint-dist: ${failed}ページで外れ`); process.exit(1); }
console.log(`lint-dist: OK（${checked.toLocaleString()}ページ）`);
