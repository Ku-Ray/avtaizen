// サイト名はここ。広告 ID は src/site.json（scripts/lint-dist.mjs も読む）
import site from './site.json';

export const SITE = {
  name: 'AV大全',
  fullName: 'AV大全 -AV TAIZEN-',
  url: 'https://avtaizen.com',
  description: 'FANZAで配信中・発売予定のAVを品番から探せるカタログ。出演女優・発売日・メーカー・サンプル動画をまとめています。',
  // DMMアフィリエイトのサイト用ID。site.json で差し替える
  affiliateId: site.affiliateId as string,
  // 削除・訂正の依頼の窓口（/contact・送り先は public/request.php）。site.json の contact
  contact: (site as { contact?: string }).contact ?? '',
};
