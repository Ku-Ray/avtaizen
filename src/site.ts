// サイト名はここ。広告 ID は src/site.json（scripts/lint-dist.mjs も読む）
// 12-12〜「つながりと記録」：DMM のサイト登録をやり直し、AV大全専用の ID が出るまでは ID 無し（affiliateId が空）で公開する
import site from './site.json';

export const SITE = {
  name: 'AV大全',
  fullName: 'AV大全 -AV TAIZEN-',
  url: 'https://avtaizen.com',
  description: 'AVのシリーズの系譜・女優の活動の記録・月別の新人デビュー・毎月の白書。FANZAの作品データから計算した記録と図でまとめています。',
  affiliateId: (site.affiliateId as string) ?? '',
};
