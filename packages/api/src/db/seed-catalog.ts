// シードの固定値（サブネット・インターフェース・名前・所属など）。名前・所属・自己紹介は日本語の架空のもの（data-model §4.2）
// 並び順に意味がある（サブネット内の位置でつながりを作るため）。変更する場合は seed-data.test.ts で条件を確かめる
import type { InterfaceCategory } from './schema';

export const SUBNETS = ['熊本ヴォルターズ', '日本の自治体', 'IT', 'パブリック', 'トライアル'] as const;
export type Subnet = (typeof SUBNETS)[number];

/** サブネットごとの「らしい」インターフェース。思い・技術・活動を2つずつ持ち、5サブネットで30個（すべて異なる名前） */
export const THEME_INTERFACES: Record<Subnet, { category: InterfaceCategory; name: string }[]> = {
  熊本ヴォルターズ: [
    { category: 'thought', name: '地域スポーツを盛り上げたい' },
    { category: 'thought', name: '子どもの夢を応援したい' },
    { category: 'skill', name: 'イベント運営' },
    { category: 'skill', name: '写真撮影' },
    { category: 'activity', name: '試合観戦' },
    { category: 'activity', name: '試合運営ボランティア' },
  ],
  日本の自治体: [
    { category: 'thought', name: '住みよいまちをつくりたい' },
    { category: 'thought', name: '行政をもっと身近にしたい' },
    { category: 'skill', name: '政策立案' },
    { category: 'skill', name: '補助金申請' },
    { category: 'activity', name: '地域づくり協議会' },
    { category: 'activity', name: '防災訓練' },
  ],
  IT: [
    { category: 'thought', name: '技術で社会課題を解きたい' },
    { category: 'thought', name: '学び続けたい' },
    { category: 'skill', name: 'Webアプリ開発' },
    { category: 'skill', name: 'データ分析' },
    { category: 'activity', name: '勉強会運営' },
    { category: 'activity', name: 'オープンソース活動' },
  ],
  パブリック: [
    { category: 'thought', name: '誰も取り残さない社会にしたい' },
    { category: 'thought', name: '対話でつながりたい' },
    { category: 'skill', name: 'ファシリテーション' },
    { category: 'skill', name: '広報・情報発信' },
    { category: 'activity', name: 'NPO活動' },
    { category: 'activity', name: 'まちづくりワークショップ' },
  ],
  トライアル: [
    { category: 'thought', name: '新しいことに挑戦したい' },
    { category: 'thought', name: '失敗から学びたい' },
    { category: 'skill', name: '企画・試作' },
    { category: 'skill', name: '資金調達' },
    { category: 'activity', name: '実証実験' },
    { category: 'activity', name: 'ハッカソン' },
  ],
};

/** サブネットごとのピア名（各10人）。先頭（位置0）がサブネット間をつなぐ「横ぐし」役 */
export const PEER_NAMES: Record<Subnet, string[]> = {
  熊本ヴォルターズ: [
    '中村 健太',
    '小林 美咲',
    '加藤 翔',
    '吉田 優花',
    '山口 大輔',
    '松本 彩',
    '井上 拓也',
    '木村 真由',
    '林 亮介',
    '清水 千尋',
  ],
  日本の自治体: [
    '山崎 誠',
    '森 由美',
    '池田 和也',
    '橋本 さくら',
    '阿部 浩二',
    '石川 奈々',
    '前田 智也',
    '藤田 恵',
    '岡田 直樹',
    '後藤 芽衣',
  ],
  IT: [
    '山田 太郎',
    '鈴木 一郎',
    '佐藤 花子',
    '高橋 涼',
    '田中 陽子',
    '伊藤 蓮',
    '渡辺 葵',
    '斎藤 悠斗',
    '近藤 美穂',
    '坂本 航',
  ],
  パブリック: [
    '遠藤 京子',
    '青木 修',
    '藤井 結衣',
    '西村 隆',
    '福田 早紀',
    '太田 学',
    '三浦 愛',
    '岡本 拓海',
    '松田 理恵',
    '中川 剛',
  ],
  トライアル: [
    '原田 颯太',
    '小野 菜摘',
    '竹内 慎吾',
    '金子 舞',
    '和田 光',
    '中島 杏',
    '石井 大和',
    '村上 詩織',
    '上田 将',
    '森田 楓',
  ],
};

/** サブネットごとの架空の所属 */
export const AFFILIATIONS: Record<Subnet, string[]> = {
  熊本ヴォルターズ: ['ブースター有志の会', '応援クラブ', 'スクール保護者会', '試合運営ボランティア団'],
  日本の自治体: ['みどり市 企画課', 'あおば町 総務課', 'ひなた村 地域振興課', 'さくら市 防災課'],
  IT: ['ひかりソフト株式会社', 'そらデータ合同会社', 'フリーランス', 'こもれびラボ'],
  パブリック: ['NPO法人 つなぐ手', '市民活動センター', 'まちづくり協議会', '一般社団法人 ひだまり'],
  トライアル: ['新規事業推進室', '実証実験プロジェクト', '学生起業サークル', 'スタートアップ準備室'],
};

export const AREAS = ['熊本市', '合志市', '菊陽町', '八代市', '天草市', '阿蘇市'];

/** デモの主役（Sprint 1 のログイン初期候補） */
export const DEMO_MAIN_PEER = '山田 太郎';
/** デモの申請相手（Sprint 4 の E2E で山田 太郎から申請する。未接続・2ホップ先・共通のインターフェース2つ以上） */
export const DEMO_REQUEST_TARGET = '佐藤 花子';
