// AV大全「つながりと記録」の共通の決まり（12-12）
import { SCHOOL_THEME } from './minor.mjs';

// シリーズのページにしないもの：ベスト・総集編・リマスター・VR の器・デビューの器（企画として系譜が無い）と、学校の設定
const NOT_LINEAGE = [/BEST|ベスト|総集編|リマスター|福袋|セット|パック|コレクション|COLLECTION|お買い得|長尺|2枚組|4時間|8時間/i, /^(.*VR|.*8KVR)$/i, /デビュ|DEBUT|専属|新人NO\.1|初生中解禁|SODSTAR/i];

// 12-17 転校・スクール（カースト）・制服などを足した（おすすめの表紙に学校の設定が出ていた）
// 学校・未成年を連想させる語（伏せ字の「●学」「○等学」も）。作品の題・シリーズ名に当たれば、数には入れても題・名前をページに出さない。lint-dist でも同じ式で検査する
export const SCHOOL_RE = /[○●〇◯×][学校]|[○●〇◯×]等|高校|商業|女子[○●〇◯×]生|生徒|部活|放課後|在学|卒業|体育着|スク水|ブルマ|ランドセル|JK|ＪＫ|転校|スクール|制服|校長|担任|修学旅行|新入生|学園|登校|下校|保健室|文化祭|体育祭/;
export const schoolish = (text = '') => SCHOOL_THEME.some((word) => text.includes(word)) || SCHOOL_RE.test(text);
export const seriesExcluded = (name = '') => NOT_LINEAGE.some((re) => re.test(name)) || schoolish(name);
