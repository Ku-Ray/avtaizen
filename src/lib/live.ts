// ライブチャットの導線（12-08）。今は FANZA ライブチャットの AV女優一覧だけ（DMM の案件なので女優名と並べてよい）
// DXLIVE は AV大全用のリンクが届いてから足す。DXLIVE の枠には API の情報（作品名・女優名・画像・品番）を入れない（ウェブサービス利用規約 第9条1項(5)）
import { SITE } from '../site';

const fanza = (landing: string) =>
  `https://al.fanza.co.jp/?lurl=${encodeURIComponent(landing)}&af_id=${SITE.affiliateId}&ch=link_tool&ch_id=text`;

// オファーの数字（12-05 に公式で確認・Live Get research/fanza_評判_20261205.md と同じ事実）
//  AV女優一覧の表示「登録者 56990人中 1206人」・初回の無料体験クーポン1,000円分（クレジットカード登録・発行翌日末まで）・待機のぞき無料・パーティ100pt/分〜
export const LIVE_FACTS = { avCount: '1,206', allCount: '5.7', coupon: '1,000', checkedAt: '2026年12月5日' };

export const FANZA_LIVE = {
  // AV女優で絞った一覧（12-05 時点の表示「登録者 56990人中 1206人ヒット」・Live Get research/fanza_評判_20261205.md）
  url: fanza('https://www.dmm.co.jp/live/chat/-/avlist/'),
  // DMM 公式のアフィリエイト用バナー（pics.dmm.com/af/）
  banner: { src: 'https://pics.dmm.com/af/chat35/300_250.gif', width: 300, height: 250 },
};

// DMM 公式のバナー（12-08 Ray 指定のウィジェット 1209・1481 が出すものと同じリンクと画像。行き先は AV女優の配信イベント）
// ウィジェットの script は読み込まず、同じ <a><img> を静的に書く（速さ・レイアウトのずれ無し・lint で検査できる）
const banner = (id: string, src: string) => ({
  url: `https://al.fanza.co.jp/?lurl=${encodeURIComponent('https://www.dmm.co.jp/live/chat/-/avevent/')}&ch=banner&ch_id=${id}&af_id=${SITE.affiliateId}`,
  src, width: 640, height: 200,
});
export const LIVE_BANNERS = {
  avNama: banner('1481_640_200', 'https://pics.dmm.com/af/chat21/640_200.jpg'), // 「AV女優 生配信」
  av1000: banner('1209_640_200', 'https://pics.dmm.com/af/chat_event001/640_200.jpg'), // 「出演したAV女優1,000人以上」
};
