// ライブチャットの導線（12-08）。今は FANZA ライブチャットの AV女優一覧だけ（DMM の案件なので女優名と並べてよい）
// DXLIVE は AV大全用のリンクが届いてから足す。DXLIVE の枠には API の情報（作品名・女優名・画像・品番）を入れない（ウェブサービス利用規約 第9条1項(5)）
import { SITE } from '../site';

const fanza = (landing: string) =>
  `https://al.fanza.co.jp/?lurl=${encodeURIComponent(landing)}&af_id=${SITE.affiliateId}&ch=link_tool&ch_id=text`;

export const FANZA_LIVE = {
  // AV女優で絞った一覧（12-05 時点の表示「登録者 56990人中 1206人ヒット」・Live Get research/fanza_評判_20261205.md）
  url: fanza('https://www.dmm.co.jp/live/chat/-/avlist/'),
  // DMM 公式のアフィリエイト用バナー（pics.dmm.com/af/）
  banner: { src: 'https://pics.dmm.com/af/chat35/300_250.gif', width: 300, height: 250 },
};
