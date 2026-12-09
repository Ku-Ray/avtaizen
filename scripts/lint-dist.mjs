// ビルド結果の検査（全ページ）。1件でも外れたら止める
//  ・フッター：PR表記・18歳未満のお断り・FANZA Webサービスのクレジット
//  ・画像は DMM の画像サーバー（pics.dmm.co.jp・カードの 400px は awsimgsrc.dmm.co.jp/pics_dig/・公式のアフィリエイト用バナー pics.dmm.com/af/・写真集の表紙 ebook-assets.dmm.co.jp/digital/e-book/＝API の画像 URL のまま 12-09・同人の表紙とサンプル doujin-assets.dmm.co.jp/digital/comic/ 12-10）と自前のロゴ /logo.png だけ
//  ・外へのリンクは FANZA の広告リンク（al.fanza.co.jp・サイト用 ID）と DMM の画像・クレジットだけ
//    （12-08：他社の広告は置いてよい＝DMM FAQ 44020。ただし API の情報を他社の広告に使わない＝第9条1項(5)。DXLIVE を足すときはここに広告のドメインと、その枠に API の情報が無いかの検査を足す）
//  ・DMM の売り場への直リンク0本（成果がつかない）・広告リンクの rel
//  ・サンプル動画の埋め込み先は DMM・サイト用 ID
import { readFileSync } from 'node:fs';
import { htmlFiles } from './lib/walk.mjs';

const DIST = process.argv[2] ?? 'dist';
const { affiliateId } = JSON.parse(readFileSync(new URL('../src/site.json', import.meta.url), 'utf8'));
const ALLOWED_LINK_HOSTS = new Set(['al.fanza.co.jp', 'pics.dmm.co.jp', 'affiliate.dmm.com']);
let failed = 0;
let checked = 0;
for (const file of htmlFiles(DIST)) {
  const html = readFileSync(file, 'utf8');
  const errors = [];
  checked += 1;
  if (!html.includes('PR｜当サイトはアフィリエイト広告を利用しています')) errors.push('PR表記がない');
  if (!html.includes('18歳未満のかたはご利用いただけません')) errors.push('18歳未満のお断りの一文がない');
  if (!html.includes('Powered by FANZA Webサービス')) errors.push('FANZA Webサービスのクレジットがない');
  for (const [, src] of html.matchAll(/<img[^>]+src="([^"]+)"/g)) {
    if (!src.startsWith('https://pics.dmm.co.jp/') && !src.startsWith('https://awsimgsrc.dmm.co.jp/pics_dig/') && !src.startsWith('https://pics.dmm.com/af/') && !src.startsWith('https://ebook-assets.dmm.co.jp/digital/e-book/') && !src.startsWith('https://doujin-assets.dmm.co.jp/digital/comic/') && src !== '/logo.png') errors.push(`許可外の画像：${src.slice(0, 80)}`);
  }
  for (const [tag, href] of html.matchAll(/<a\b[^>]*?\bhref="(https?:\/\/[^"]+)"[^>]*>/g)) {
    let url;
    try { url = new URL(href.replace(/&amp;/g, '&')); } catch { errors.push(`壊れたリンク：${href.slice(0, 60)}`); continue; }
    if (!ALLOWED_LINK_HOSTS.has(url.hostname)) errors.push(`許可外の外部リンク：${href.slice(0, 80)}`);
    if (url.hostname === 'al.fanza.co.jp') {
      if (url.searchParams.get('af_id') !== affiliateId) errors.push(`広告リンクの ID がサイト用でない：${url.searchParams.get('af_id')}`);
      if (!/rel="sponsored nofollow noopener"/.test(tag)) errors.push('広告リンクの rel がない');
    }
  }
  // モーダルで開くサンプル（動画は DMM のプレイヤー・画像は pics.dmm だけ）
  for (const [, list] of html.matchAll(/data-sample-images="([^"]*)"/g)) {
    for (const src of list.split(' ').filter(Boolean)) if (!src.startsWith('https://pics.dmm.co.jp/')) errors.push(`許可外のサンプル画像：${src.slice(0, 80)}`);
  }
  for (const [, base] of html.matchAll(/data-sample-base="([^"]*)"/g)) if (!base.startsWith('https://pics.dmm.co.jp/')) errors.push(`許可外のサンプル画像：${base.slice(0, 80)}`);
  for (const [, src] of html.matchAll(/data-(?:sample-)?src="([^"]+)"/g)) {
    const url = new URL(src.replace(/&amp;/g, '&'));
    if (!/(^|\.)dmm\.co\.jp$/.test(url.hostname)) errors.push(`サンプル動画の埋め込み先が DMM でない：${src.slice(0, 60)}`);
    if (/affi_id=/.test(src) && !src.includes(`affi_id=${affiliateId}`)) errors.push('サンプル動画の ID がサイト用でない');
  }
  if (/-99\d(&|\/|")/.test(html) && /af(fi)?_id=[^"&/]+-99\d/.test(html)) errors.push('API 用の ID（-990〜）がページに出ている');
  if (/<iframe/i.test(html)) errors.push('iframe が最初から入っている（サンプル動画はクリックで読み込む）');
  for (const error of errors) console.error(`${file}: ${error}`);
  if (errors.length) failed += 1;
  if (failed > 50) break;
}
if (failed) { console.error(`lint-dist: ${failed}ページで外れ`); process.exit(1); }
console.log(`lint-dist: OK（${checked.toLocaleString()}ページ）`);
