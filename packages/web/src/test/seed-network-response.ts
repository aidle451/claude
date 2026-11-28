// 実シードの network の応答（山田 太郎 中心・depth 3）をそのまま写した固定の応答（Sprint 6。受入条件 S2-3-01・S2-3-04・S2-3-10・S2-3-16〜S2-3-18・S2-3-88、
// T6-2）。id は db:seed の固定の id（packages/api/src/db/seed-data.ts が固定の種と名前から作る uuid。API が返す id）にそろえた
// （sprint-6.md の前提のデータ「シード」の id の項。ネットワーク表示の配置は id から最初の位置を作るので、画面・E2E・S2-3-95 の記録と同じ数になる）。
// 2026-11-20 に起動中の api の GET /peers/{山田 太郎}/network?depth=3 と GET /peers の応答から作った（データは変えていない）。
// サブネット（SEED_SUBNET）は応答に無いので、GET /peers の subnet から作った（S2-3-16。応答には足さない）。
// シードの人・id・インターフェース・つながりを変えた時は作り直し、graph-style.md §18.9 の数と S2-3-16・S2-3-18 を計算し直す
import type { Network } from '@scb/shared';

/** 山田 太郎（中心・ログインする人） */
export const SEED_YAMADA_ID = '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f';

export const SEED_NETWORK: Network = {
  center: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
  depth: 3,
  nodes: [
    {
      id: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      name: '山田 太郎',
      hop: 0,
      degree: 7,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'skill',
          name: 'データ分析',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: '9418ee50-8420-466e-8b7a-4117bcad1237',
      name: '中村 健太',
      hop: 1,
      degree: 7,
      interfaces: [
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: '385a199d-5734-415f-bf1a-0c18390884fe',
      name: '原田 颯太',
      hop: 1,
      degree: 6,
      interfaces: [
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'skill',
          name: '企画・試作',
        },
        {
          category: 'skill',
          name: '資金調達',
        },
      ],
    },
    {
      id: '84bb1e69-ac14-45e4-ad2a-34681ef0a7f2',
      name: '坂本 航',
      hop: 1,
      degree: 5,
      interfaces: [
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'skill',
          name: 'ファシリテーション',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      name: '山崎 誠',
      hop: 1,
      degree: 6,
      interfaces: [
        {
          category: 'thought',
          name: '住みよいまちをつくりたい',
        },
        {
          category: 'thought',
          name: '学び続けたい',
        },
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'activity',
          name: '地域づくり協議会',
        },
      ],
    },
    {
      id: 'e18518af-d1a3-4841-8e81-37540f5816d5',
      name: '田中 陽子',
      hop: 1,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '学び続けたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'activity',
          name: 'オープンソース活動',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      name: '遠藤 京子',
      hop: 1,
      degree: 8,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
      ],
    },
    {
      id: '0f8936f3-c405-4d11-a8f2-7593642bd2c4',
      name: '鈴木 一郎',
      hop: 1,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'skill',
          name: 'データ分析',
        },
        {
          category: 'activity',
          name: 'オープンソース活動',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: '2e6f0f11-7f82-4dba-9833-b50276e11361',
      name: '中川 剛',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'skill',
          name: 'ファシリテーション',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
      ],
    },
    {
      id: 'c62fcd78-adfe-4bc1-8f47-268af66903d0',
      name: '伊藤 蓮',
      hop: 2,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '学び続けたい',
        },
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: '9777ba27-c930-4823-b2d0-00511869da2e',
      name: '佐藤 花子',
      hop: 2,
      degree: 5,
      interfaces: [
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'データ分析',
        },
        {
          category: 'activity',
          name: 'オープンソース活動',
        },
      ],
    },
    {
      id: '118ac7f1-d23f-48df-810f-c8e611f426a8',
      name: '小林 美咲',
      hop: 2,
      degree: 5,
      interfaces: [
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
      ],
    },
    {
      id: '3b0fad7d-216d-4b06-b6bd-e871980982fa',
      name: '小野 菜摘',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '失敗から学びたい',
        },
        {
          category: 'skill',
          name: '資金調達',
        },
        {
          category: 'activity',
          name: 'ハッカソン',
        },
      ],
    },
    {
      id: 'aa374f4d-b0fb-41fd-9959-fc4b995696df',
      name: '山口 大輔',
      hop: 2,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '住みよいまちをつくりたい',
        },
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: '91649ff0-0db6-4d21-86a6-e17d18cd348d',
      name: '岡本 拓海',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'thought',
          name: '誰も取り残さない社会にしたい',
        },
        {
          category: 'skill',
          name: 'ファシリテーション',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: '469a2248-8880-400b-b3ff-f3e5d3050cf5',
      name: '後藤 芽衣',
      hop: 2,
      degree: 5,
      interfaces: [
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '政策立案',
        },
        {
          category: 'activity',
          name: '地域づくり協議会',
        },
      ],
    },
    {
      id: '7342eec8-fb05-412e-ad0e-7373317ca6d5',
      name: '斎藤 悠斗',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'activity',
          name: 'オープンソース活動',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
      ],
    },
    {
      id: 'd31f870a-a968-49bc-9464-05c284053460',
      name: '木村 真由',
      hop: 2,
      degree: 5,
      interfaces: [
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: '6a243cc2-6a0b-431e-b6b1-39c6e3f51ab5',
      name: '村上 詩織',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '失敗から学びたい',
        },
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'activity',
          name: '実証実験',
        },
      ],
    },
    {
      id: '4c628e5c-1123-4861-9eb1-3d90303a260d',
      name: '森 由美',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'skill',
          name: '補助金申請',
        },
        {
          category: 'activity',
          name: '地域づくり協議会',
        },
        {
          category: 'activity',
          name: '防災訓練',
        },
      ],
    },
    {
      id: 'da00b6d8-2632-4b38-b2a3-1642e0f340c0',
      name: '森田 楓',
      hop: 2,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '失敗から学びたい',
        },
        {
          category: 'thought',
          name: '学び続けたい',
        },
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'skill',
          name: '企画・試作',
        },
        {
          category: 'skill',
          name: '資金調達',
        },
      ],
    },
    {
      id: 'd0f48b66-4313-4a8a-869c-c622bac6d62e',
      name: '清水 千尋',
      hop: 2,
      degree: 4,
      interfaces: [
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: '952811d8-a04d-4549-8f7c-67023d56dc52',
      name: '渡辺 葵',
      hop: 2,
      degree: 5,
      interfaces: [
        {
          category: 'thought',
          name: '学び続けたい',
        },
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: 'fbb02a90-be56-4e24-a88e-d6f1b980ba37',
      name: '福田 早紀',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'thought',
          name: '誰も取り残さない社会にしたい',
        },
        {
          category: 'skill',
          name: 'ファシリテーション',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
      ],
    },
    {
      id: '4b0d1d3c-f862-449b-ac69-2419ff7ff18e',
      name: '藤田 恵',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '住みよいまちをつくりたい',
        },
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '政策立案',
        },
        {
          category: 'activity',
          name: '地域づくり協議会',
        },
      ],
    },
    {
      id: '8203d904-ebc4-4c42-a555-2b2514235fea',
      name: '西村 隆',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '誰も取り残さない社会にしたい',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
      ],
    },
    {
      id: 'd8735cf3-2879-4f33-9a99-22a16c43705a',
      name: '近藤 美穂',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '学び続けたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'skill',
          name: 'データ分析',
        },
        {
          category: 'activity',
          name: 'オープンソース活動',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: 'bcc3355b-6dd1-42e4-9a70-1ea431ec2b11',
      name: '青木 修',
      hop: 2,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'thought',
          name: '誰も取り残さない社会にしたい',
        },
        {
          category: 'skill',
          name: 'ファシリテーション',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
      ],
    },
    {
      id: 'b6ae7aa7-6118-476a-9941-a5b123d7257b',
      name: '高橋 涼',
      hop: 2,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'Webアプリ開発',
        },
        {
          category: 'skill',
          name: 'データ分析',
        },
        {
          category: 'activity',
          name: 'オープンソース活動',
        },
        {
          category: 'activity',
          name: '勉強会運営',
        },
      ],
    },
    {
      id: '428bed20-9365-4d52-ba14-5794802bc7bc',
      name: '三浦 愛',
      hop: 3,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
      ],
    },
    {
      id: '8702da15-2697-4cfd-b1d8-be1a6d8c5f3a',
      name: '上田 将',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'skill',
          name: '資金調達',
        },
        {
          category: 'activity',
          name: 'ハッカソン',
        },
        {
          category: 'activity',
          name: '実証実験',
        },
      ],
    },
    {
      id: '5914e441-a41c-4075-8296-b9381ef687ac',
      name: '中島 杏',
      hop: 3,
      degree: 5,
      interfaces: [
        {
          category: 'skill',
          name: '企画・試作',
        },
        {
          category: 'skill',
          name: '資金調達',
        },
        {
          category: 'activity',
          name: 'ハッカソン',
        },
        {
          category: 'activity',
          name: '実証実験',
        },
      ],
    },
    {
      id: 'ca1ea642-d144-455c-8a84-f665c61001b3',
      name: '井上 拓也',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: '54078788-99f1-47cf-b91f-26e89fa18cad',
      name: '前田 智也',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '住みよいまちをつくりたい',
        },
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '政策立案',
        },
        {
          category: 'skill',
          name: '補助金申請',
        },
        {
          category: 'activity',
          name: '防災訓練',
        },
      ],
    },
    {
      id: 'e678b3cc-7071-4a08-86d9-b93c0275456a',
      name: '加藤 翔',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: 'ff2f6734-b8e0-45ba-892a-160068e4586c',
      name: '吉田 優花',
      hop: 3,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: '7491a410-cd92-4fcf-9e31-a7edb1f36207',
      name: '太田 学',
      hop: 3,
      degree: 5,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
      ],
    },
    {
      id: '8be317bd-b3e5-4a39-90a2-e1b1c5d0087b',
      name: '岡田 直樹',
      hop: 3,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '住みよいまちをつくりたい',
        },
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '補助金申請',
        },
        {
          category: 'activity',
          name: '地域づくり協議会',
        },
      ],
    },
    {
      id: '9868801d-d766-44e4-b2d5-133beb148722',
      name: '松本 彩',
      hop: 3,
      degree: 6,
      interfaces: [
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
      ],
    },
    {
      id: 'a502a7e5-269e-4b71-8696-6d4e3720cf38',
      name: '松田 理恵',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'thought',
          name: '誰も取り残さない社会にしたい',
        },
        {
          category: 'skill',
          name: 'ファシリテーション',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
      ],
    },
    {
      id: '68b395a7-b60d-4eed-8f0c-44d19cdeadc0',
      name: '林 亮介',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: '76ed90a7-d2a2-4540-a3b8-694263a3a811',
      name: '池田 和也',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '補助金申請',
        },
        {
          category: 'activity',
          name: '地域づくり協議会',
        },
      ],
    },
    {
      id: '651aa925-17d2-413e-bafa-d597e932388e',
      name: '石井 大和',
      hop: 3,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'skill',
          name: '企画・試作',
        },
        {
          category: 'activity',
          name: 'ハッカソン',
        },
        {
          category: 'activity',
          name: '実証実験',
        },
      ],
    },
    {
      id: '623f55ef-5c2a-4a09-aa8d-0399d42c988d',
      name: '石川 奈々',
      hop: 3,
      degree: 6,
      interfaces: [
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '政策立案',
        },
        {
          category: 'skill',
          name: '補助金申請',
        },
        {
          category: 'activity',
          name: '防災訓練',
        },
      ],
    },
    {
      id: '06de8632-dbee-4882-b450-40dae4b0b004',
      name: '竹内 慎吾',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'skill',
          name: '資金調達',
        },
        {
          category: 'activity',
          name: '実証実験',
        },
      ],
    },
    {
      id: '886e038e-c1c2-488c-a773-69fae8c349de',
      name: '藤井 結衣',
      hop: 3,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '対話でつながりたい',
        },
        {
          category: 'thought',
          name: '誰も取り残さない社会にしたい',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
      ],
    },
    {
      id: '620f63f7-740c-4d60-b90d-df2b9fdc9b8f',
      name: '金子 舞',
      hop: 3,
      degree: 4,
      interfaces: [
        {
          category: 'thought',
          name: '失敗から学びたい',
        },
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'activity',
          name: '実証実験',
        },
        {
          category: 'activity',
          name: '試合観戦',
        },
      ],
    },
    {
      id: 'c59a264c-5dfe-40af-943b-d70fb1dfb8b2',
      name: '阿部 浩二',
      hop: 3,
      degree: 3,
      interfaces: [
        {
          category: 'thought',
          name: '住みよいまちをつくりたい',
        },
        {
          category: 'thought',
          name: '行政をもっと身近にしたい',
        },
        {
          category: 'skill',
          name: '補助金申請',
        },
        {
          category: 'activity',
          name: '防災訓練',
        },
      ],
    },
  ],
  edges: [
    {
      source: '06de8632-dbee-4882-b450-40dae4b0b004',
      target: '3b0fad7d-216d-4b06-b6bd-e871980982fa',
      strength: 0.2,
    },
    {
      source: '06de8632-dbee-4882-b450-40dae4b0b004',
      target: '5914e441-a41c-4075-8296-b9381ef687ac',
      strength: 0.4,
    },
    {
      source: '06de8632-dbee-4882-b450-40dae4b0b004',
      target: '620f63f7-740c-4d60-b90d-df2b9fdc9b8f',
      strength: 0.4,
    },
    {
      source: '06de8632-dbee-4882-b450-40dae4b0b004',
      target: '8702da15-2697-4cfd-b1d8-be1a6d8c5f3a',
      strength: 0.75,
    },
    {
      source: '0f8936f3-c405-4d11-a8f2-7593642bd2c4',
      target: '7342eec8-fb05-412e-ad0e-7373317ca6d5',
      strength: 0.5,
    },
    {
      source: '0f8936f3-c405-4d11-a8f2-7593642bd2c4',
      target: '9777ba27-c930-4823-b2d0-00511869da2e',
      strength: 0.6,
    },
    {
      source: '0f8936f3-c405-4d11-a8f2-7593642bd2c4',
      target: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      strength: 0.6666666666666666,
    },
    {
      source: '0f8936f3-c405-4d11-a8f2-7593642bd2c4',
      target: 'e18518af-d1a3-4841-8e81-37540f5816d5',
      strength: 0.5,
    },
    {
      source: '118ac7f1-d23f-48df-810f-c8e611f426a8',
      target: '68b395a7-b60d-4eed-8f0c-44d19cdeadc0',
      strength: 0.6,
    },
    {
      source: '118ac7f1-d23f-48df-810f-c8e611f426a8',
      target: '9418ee50-8420-466e-8b7a-4117bcad1237',
      strength: 0.3333333333333333,
    },
    {
      source: '118ac7f1-d23f-48df-810f-c8e611f426a8',
      target: '9868801d-d766-44e4-b2d5-133beb148722',
      strength: 0.6666666666666666,
    },
    {
      source: '118ac7f1-d23f-48df-810f-c8e611f426a8',
      target: 'd31f870a-a968-49bc-9464-05c284053460',
      strength: 0.3333333333333333,
    },
    {
      source: '118ac7f1-d23f-48df-810f-c8e611f426a8',
      target: 'e678b3cc-7071-4a08-86d9-b93c0275456a',
      strength: 0.3333333333333333,
    },
    {
      source: '2e6f0f11-7f82-4dba-9833-b50276e11361',
      target: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      strength: 0.6,
    },
    {
      source: '2e6f0f11-7f82-4dba-9833-b50276e11361',
      target: '428bed20-9365-4d52-ba14-5794802bc7bc',
      strength: 0.3333333333333333,
    },
    {
      source: '2e6f0f11-7f82-4dba-9833-b50276e11361',
      target: 'a502a7e5-269e-4b71-8696-6d4e3720cf38',
      strength: 0.5,
    },
    {
      source: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      target: '385a199d-5734-415f-bf1a-0c18390884fe',
      strength: 0,
    },
    {
      source: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      target: '8203d904-ebc4-4c42-a555-2b2514235fea',
      strength: 0.4,
    },
    {
      source: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      target: '91649ff0-0db6-4d21-86a6-e17d18cd348d',
      strength: 0.2857142857142857,
    },
    {
      source: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      target: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      strength: 0.125,
    },
    {
      source: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      target: 'bcc3355b-6dd1-42e4-9a70-1ea431ec2b11',
      strength: 0.5,
    },
    {
      source: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      target: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      strength: 0,
    },
    {
      source: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      target: 'fbb02a90-be56-4e24-a88e-d6f1b980ba37',
      strength: 0.5,
    },
    {
      source: '385a199d-5734-415f-bf1a-0c18390884fe',
      target: '3b0fad7d-216d-4b06-b6bd-e871980982fa',
      strength: 0.2,
    },
    {
      source: '385a199d-5734-415f-bf1a-0c18390884fe',
      target: '6a243cc2-6a0b-431e-b6b1-39c6e3f51ab5',
      strength: 0.16666666666666666,
    },
    {
      source: '385a199d-5734-415f-bf1a-0c18390884fe',
      target: '9418ee50-8420-466e-8b7a-4117bcad1237',
      strength: 0,
    },
    {
      source: '385a199d-5734-415f-bf1a-0c18390884fe',
      target: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      strength: 0,
    },
    {
      source: '385a199d-5734-415f-bf1a-0c18390884fe',
      target: 'da00b6d8-2632-4b38-b2a3-1642e0f340c0',
      strength: 0.6,
    },
    {
      source: '3b0fad7d-216d-4b06-b6bd-e871980982fa',
      target: '8702da15-2697-4cfd-b1d8-be1a6d8c5f3a',
      strength: 0.4,
    },
    {
      source: '428bed20-9365-4d52-ba14-5794802bc7bc',
      target: '7491a410-cd92-4fcf-9e31-a7edb1f36207',
      strength: 0.3333333333333333,
    },
    {
      source: '428bed20-9365-4d52-ba14-5794802bc7bc',
      target: '91649ff0-0db6-4d21-86a6-e17d18cd348d',
      strength: 0.125,
    },
    {
      source: '469a2248-8880-400b-b3ff-f3e5d3050cf5',
      target: '54078788-99f1-47cf-b91f-26e89fa18cad',
      strength: 0.3333333333333333,
    },
    {
      source: '469a2248-8880-400b-b3ff-f3e5d3050cf5',
      target: '623f55ef-5c2a-4a09-aa8d-0399d42c988d',
      strength: 0.4,
    },
    {
      source: '469a2248-8880-400b-b3ff-f3e5d3050cf5',
      target: '76ed90a7-d2a2-4540-a3b8-694263a3a811',
      strength: 0.5,
    },
    {
      source: '469a2248-8880-400b-b3ff-f3e5d3050cf5',
      target: '8be317bd-b3e5-4a39-90a2-e1b1c5d0087b',
      strength: 0.4,
    },
    {
      source: '469a2248-8880-400b-b3ff-f3e5d3050cf5',
      target: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      strength: 0.4,
    },
    {
      source: '4b0d1d3c-f862-449b-ac69-2419ff7ff18e',
      target: '54078788-99f1-47cf-b91f-26e89fa18cad',
      strength: 0.5,
    },
    {
      source: '4b0d1d3c-f862-449b-ac69-2419ff7ff18e',
      target: '8be317bd-b3e5-4a39-90a2-e1b1c5d0087b',
      strength: 0.6,
    },
    {
      source: '4b0d1d3c-f862-449b-ac69-2419ff7ff18e',
      target: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      strength: 0.6,
    },
    {
      source: '4c628e5c-1123-4861-9eb1-3d90303a260d',
      target: '76ed90a7-d2a2-4540-a3b8-694263a3a811',
      strength: 0.5,
    },
    {
      source: '4c628e5c-1123-4861-9eb1-3d90303a260d',
      target: 'c59a264c-5dfe-40af-943b-d70fb1dfb8b2',
      strength: 0.4,
    },
    {
      source: '4c628e5c-1123-4861-9eb1-3d90303a260d',
      target: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      strength: 0.16666666666666666,
    },
    {
      source: '54078788-99f1-47cf-b91f-26e89fa18cad',
      target: '623f55ef-5c2a-4a09-aa8d-0399d42c988d',
      strength: 0.8,
    },
    {
      source: '5914e441-a41c-4075-8296-b9381ef687ac',
      target: '623f55ef-5c2a-4a09-aa8d-0399d42c988d',
      strength: 0,
    },
    {
      source: '5914e441-a41c-4075-8296-b9381ef687ac',
      target: '651aa925-17d2-413e-bafa-d597e932388e',
      strength: 0.6,
    },
    {
      source: '5914e441-a41c-4075-8296-b9381ef687ac',
      target: 'da00b6d8-2632-4b38-b2a3-1642e0f340c0',
      strength: 0.2857142857142857,
    },
    {
      source: '620f63f7-740c-4d60-b90d-df2b9fdc9b8f',
      target: '651aa925-17d2-413e-bafa-d597e932388e',
      strength: 0.3333333333333333,
    },
    {
      source: '620f63f7-740c-4d60-b90d-df2b9fdc9b8f',
      target: 'da00b6d8-2632-4b38-b2a3-1642e0f340c0',
      strength: 0.2857142857142857,
    },
    {
      source: '623f55ef-5c2a-4a09-aa8d-0399d42c988d',
      target: '76ed90a7-d2a2-4540-a3b8-694263a3a811',
      strength: 0.4,
    },
    {
      source: '623f55ef-5c2a-4a09-aa8d-0399d42c988d',
      target: '8be317bd-b3e5-4a39-90a2-e1b1c5d0087b',
      strength: 0.3333333333333333,
    },
    {
      source: '623f55ef-5c2a-4a09-aa8d-0399d42c988d',
      target: 'c59a264c-5dfe-40af-943b-d70fb1dfb8b2',
      strength: 0.6,
    },
    {
      source: '651aa925-17d2-413e-bafa-d597e932388e',
      target: '6a243cc2-6a0b-431e-b6b1-39c6e3f51ab5',
      strength: 0.3333333333333333,
    },
    {
      source: '68b395a7-b60d-4eed-8f0c-44d19cdeadc0',
      target: '9868801d-d766-44e4-b2d5-133beb148722',
      strength: 0.42857142857142855,
    },
    {
      source: '68b395a7-b60d-4eed-8f0c-44d19cdeadc0',
      target: 'd0f48b66-4313-4a8a-869c-c622bac6d62e',
      strength: 0.16666666666666666,
    },
    {
      source: '68b395a7-b60d-4eed-8f0c-44d19cdeadc0',
      target: 'd31f870a-a968-49bc-9464-05c284053460',
      strength: 0.3333333333333333,
    },
    {
      source: '6a243cc2-6a0b-431e-b6b1-39c6e3f51ab5',
      target: '8702da15-2697-4cfd-b1d8-be1a6d8c5f3a',
      strength: 0.3333333333333333,
    },
    {
      source: '7342eec8-fb05-412e-ad0e-7373317ca6d5',
      target: '952811d8-a04d-4549-8f7c-67023d56dc52',
      strength: 0.3333333333333333,
    },
    {
      source: '7342eec8-fb05-412e-ad0e-7373317ca6d5',
      target: 'd8735cf3-2879-4f33-9a99-22a16c43705a',
      strength: 0.2857142857142857,
    },
    {
      source: '7491a410-cd92-4fcf-9e31-a7edb1f36207',
      target: '9868801d-d766-44e4-b2d5-133beb148722',
      strength: 0.25,
    },
    {
      source: '7491a410-cd92-4fcf-9e31-a7edb1f36207',
      target: 'a502a7e5-269e-4b71-8696-6d4e3720cf38',
      strength: 0.2857142857142857,
    },
    {
      source: '7491a410-cd92-4fcf-9e31-a7edb1f36207',
      target: 'bcc3355b-6dd1-42e4-9a70-1ea431ec2b11',
      strength: 0.5,
    },
    {
      source: '7491a410-cd92-4fcf-9e31-a7edb1f36207',
      target: 'fbb02a90-be56-4e24-a88e-d6f1b980ba37',
      strength: 0.2857142857142857,
    },
    {
      source: '8203d904-ebc4-4c42-a555-2b2514235fea',
      target: '886e038e-c1c2-488c-a773-69fae8c349de',
      strength: 0.6,
    },
    {
      source: '8203d904-ebc4-4c42-a555-2b2514235fea',
      target: 'fbb02a90-be56-4e24-a88e-d6f1b980ba37',
      strength: 0.3333333333333333,
    },
    {
      source: '84bb1e69-ac14-45e4-ad2a-34681ef0a7f2',
      target: '952811d8-a04d-4549-8f7c-67023d56dc52',
      strength: 0.6,
    },
    {
      source: '84bb1e69-ac14-45e4-ad2a-34681ef0a7f2',
      target: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      strength: 0.5,
    },
    {
      source: '84bb1e69-ac14-45e4-ad2a-34681ef0a7f2',
      target: 'b6ae7aa7-6118-476a-9941-a5b123d7257b',
      strength: 0.5,
    },
    {
      source: '84bb1e69-ac14-45e4-ad2a-34681ef0a7f2',
      target: 'c62fcd78-adfe-4bc1-8f47-268af66903d0',
      strength: 0.5,
    },
    {
      source: '84bb1e69-ac14-45e4-ad2a-34681ef0a7f2',
      target: 'd8735cf3-2879-4f33-9a99-22a16c43705a',
      strength: 0.2857142857142857,
    },
    {
      source: '8702da15-2697-4cfd-b1d8-be1a6d8c5f3a',
      target: 'da00b6d8-2632-4b38-b2a3-1642e0f340c0',
      strength: 0.2857142857142857,
    },
    {
      source: '886e038e-c1c2-488c-a773-69fae8c349de',
      target: 'a502a7e5-269e-4b71-8696-6d4e3720cf38',
      strength: 0.6666666666666666,
    },
    {
      source: '886e038e-c1c2-488c-a773-69fae8c349de',
      target: 'bcc3355b-6dd1-42e4-9a70-1ea431ec2b11',
      strength: 0.6666666666666666,
    },
    {
      source: '91649ff0-0db6-4d21-86a6-e17d18cd348d',
      target: 'a502a7e5-269e-4b71-8696-6d4e3720cf38',
      strength: 0.6666666666666666,
    },
    {
      source: '9418ee50-8420-466e-8b7a-4117bcad1237',
      target: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      strength: 0,
    },
    {
      source: '9418ee50-8420-466e-8b7a-4117bcad1237',
      target: 'aa374f4d-b0fb-41fd-9959-fc4b995696df',
      strength: 0.6666666666666666,
    },
    {
      source: '9418ee50-8420-466e-8b7a-4117bcad1237',
      target: 'd0f48b66-4313-4a8a-869c-c622bac6d62e',
      strength: 0.4,
    },
    {
      source: '9418ee50-8420-466e-8b7a-4117bcad1237',
      target: 'd31f870a-a968-49bc-9464-05c284053460',
      strength: 0.3333333333333333,
    },
    {
      source: '9418ee50-8420-466e-8b7a-4117bcad1237',
      target: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      strength: 0,
    },
    {
      source: '952811d8-a04d-4549-8f7c-67023d56dc52',
      target: '9777ba27-c930-4823-b2d0-00511869da2e',
      strength: 0.16666666666666666,
    },
    {
      source: '952811d8-a04d-4549-8f7c-67023d56dc52',
      target: 'b6ae7aa7-6118-476a-9941-a5b123d7257b',
      strength: 0.5,
    },
    {
      source: '952811d8-a04d-4549-8f7c-67023d56dc52',
      target: 'c62fcd78-adfe-4bc1-8f47-268af66903d0',
      strength: 0.8,
    },
    {
      source: '9777ba27-c930-4823-b2d0-00511869da2e',
      target: 'b6ae7aa7-6118-476a-9941-a5b123d7257b',
      strength: 0.6,
    },
    {
      source: '9777ba27-c930-4823-b2d0-00511869da2e',
      target: 'c62fcd78-adfe-4bc1-8f47-268af66903d0',
      strength: 0.14285714285714285,
    },
    {
      source: '9777ba27-c930-4823-b2d0-00511869da2e',
      target: 'd8735cf3-2879-4f33-9a99-22a16c43705a',
      strength: 0.3333333333333333,
    },
    {
      source: '9868801d-d766-44e4-b2d5-133beb148722',
      target: 'aa374f4d-b0fb-41fd-9959-fc4b995696df',
      strength: 0.5,
    },
    {
      source: '9868801d-d766-44e4-b2d5-133beb148722',
      target: 'ca1ea642-d144-455c-8a84-f665c61001b3',
      strength: 0.5714285714285714,
    },
    {
      source: '9868801d-d766-44e4-b2d5-133beb148722',
      target: 'e678b3cc-7071-4a08-86d9-b93c0275456a',
      strength: 0.42857142857142855,
    },
    {
      source: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      target: 'e18518af-d1a3-4841-8e81-37540f5816d5',
      strength: 0.2857142857142857,
    },
    {
      source: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      target: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      strength: 0,
    },
    {
      source: 'aa374f4d-b0fb-41fd-9959-fc4b995696df',
      target: 'd31f870a-a968-49bc-9464-05c284053460',
      strength: 0.42857142857142855,
    },
    {
      source: 'aa374f4d-b0fb-41fd-9959-fc4b995696df',
      target: 'ff2f6734-b8e0-45ba-892a-160068e4586c',
      strength: 0.5,
    },
    {
      source: 'b6ae7aa7-6118-476a-9941-a5b123d7257b',
      target: 'e18518af-d1a3-4841-8e81-37540f5816d5',
      strength: 0.5,
    },
    {
      source: 'c62fcd78-adfe-4bc1-8f47-268af66903d0',
      target: 'e18518af-d1a3-4841-8e81-37540f5816d5',
      strength: 0.5,
    },
    {
      source: 'ca1ea642-d144-455c-8a84-f665c61001b3',
      target: 'd0f48b66-4313-4a8a-869c-c622bac6d62e',
      strength: 0.6,
    },
    {
      source: 'ca1ea642-d144-455c-8a84-f665c61001b3',
      target: 'd31f870a-a968-49bc-9464-05c284053460',
      strength: 0.8,
    },
    {
      source: 'ca1ea642-d144-455c-8a84-f665c61001b3',
      target: 'ff2f6734-b8e0-45ba-892a-160068e4586c',
      strength: 0.3333333333333333,
    },
    {
      source: 'd0f48b66-4313-4a8a-869c-c622bac6d62e',
      target: 'e678b3cc-7071-4a08-86d9-b93c0275456a',
      strength: 0.75,
    },
    {
      source: 'e678b3cc-7071-4a08-86d9-b93c0275456a',
      target: 'ff2f6734-b8e0-45ba-892a-160068e4586c',
      strength: 0.16666666666666666,
    },
  ],
  groups: [
    {
      id: '46cd5e9f-d496-471e-a462-fb98ce47df75',
      name: 'まちの実証実験ラボ',
      memberCount: 3,
      degree: 0,
      interfaces: [
        {
          category: 'thought',
          name: '新しいことに挑戦したい',
        },
        {
          category: 'skill',
          name: '企画・試作',
        },
        {
          category: 'activity',
          name: 'まちづくりワークショップ',
        },
        {
          category: 'activity',
          name: '実証実験',
        },
      ],
    },
    {
      id: 'e3695795-23dd-46d8-9cc1-77fd633686cb',
      name: '子どもの居場所づくり',
      memberCount: 4,
      degree: 0,
      interfaces: [
        {
          category: 'thought',
          name: '子どもの夢を応援したい',
        },
        {
          category: 'thought',
          name: '誰も取り残さない社会にしたい',
        },
        {
          category: 'skill',
          name: 'イベント運営',
        },
        {
          category: 'activity',
          name: 'NPO活動',
        },
      ],
    },
    {
      id: '3cc1c34f-0b90-4ea5-afe6-f82e071cba0a',
      name: '試合の日をもっと楽しく',
      memberCount: 3,
      degree: 0,
      interfaces: [
        {
          category: 'thought',
          name: '地域スポーツを盛り上げたい',
        },
        {
          category: 'skill',
          name: '写真撮影',
        },
        {
          category: 'skill',
          name: '広報・情報発信',
        },
        {
          category: 'activity',
          name: '試合運営ボランティア',
        },
      ],
    },
    {
      id: 'f40fbadf-2104-4328-93e0-6332e6d0046c',
      name: '防災テックの会',
      memberCount: 4,
      degree: 0,
      interfaces: [
        {
          category: 'thought',
          name: '住みよいまちをつくりたい',
        },
        {
          category: 'thought',
          name: '技術で社会課題を解きたい',
        },
        {
          category: 'skill',
          name: 'データ分析',
        },
        {
          category: 'activity',
          name: '防災訓練',
        },
      ],
    },
  ],
  memberships: [
    {
      group: '3cc1c34f-0b90-4ea5-afe6-f82e071cba0a',
      peer: '9418ee50-8420-466e-8b7a-4117bcad1237',
      strength: 0.6,
    },
    {
      group: '3cc1c34f-0b90-4ea5-afe6-f82e071cba0a',
      peer: 'bcc3355b-6dd1-42e4-9a70-1ea431ec2b11',
      strength: 0,
    },
    {
      group: '3cc1c34f-0b90-4ea5-afe6-f82e071cba0a',
      peer: 'e678b3cc-7071-4a08-86d9-b93c0275456a',
      strength: 0.6,
    },
    {
      group: '46cd5e9f-d496-471e-a462-fb98ce47df75',
      peer: '385a199d-5734-415f-bf1a-0c18390884fe',
      strength: 0.4,
    },
    {
      group: '46cd5e9f-d496-471e-a462-fb98ce47df75',
      peer: '3b0fad7d-216d-4b06-b6bd-e871980982fa',
      strength: 0,
    },
    {
      group: '46cd5e9f-d496-471e-a462-fb98ce47df75',
      peer: '4c628e5c-1123-4861-9eb1-3d90303a260d',
      strength: 0,
    },
    {
      group: 'e3695795-23dd-46d8-9cc1-77fd633686cb',
      peer: '0f8936f3-c405-4d11-a8f2-7593642bd2c4',
      strength: 0,
    },
    {
      group: 'e3695795-23dd-46d8-9cc1-77fd633686cb',
      peer: '118ac7f1-d23f-48df-810f-c8e611f426a8',
      strength: 0.3333333333333333,
    },
    {
      group: 'e3695795-23dd-46d8-9cc1-77fd633686cb',
      peer: '3425cb14-fe1a-4225-a23f-87f5b357c18e',
      strength: 0.14285714285714285,
    },
    {
      group: 'e3695795-23dd-46d8-9cc1-77fd633686cb',
      peer: '886e038e-c1c2-488c-a773-69fae8c349de',
      strength: 0.2857142857142857,
    },
    {
      group: 'f40fbadf-2104-4328-93e0-6332e6d0046c',
      peer: '0f8936f3-c405-4d11-a8f2-7593642bd2c4',
      strength: 0.2857142857142857,
    },
    {
      group: 'f40fbadf-2104-4328-93e0-6332e6d0046c',
      peer: '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f',
      strength: 0.2857142857142857,
    },
    {
      group: 'f40fbadf-2104-4328-93e0-6332e6d0046c',
      peer: 'b6ae7aa7-6118-476a-9941-a5b123d7257b',
      strength: 0.2857142857142857,
    },
    {
      group: 'f40fbadf-2104-4328-93e0-6332e6d0046c',
      peer: 'e416fdd5-b1af-4f78-b125-8110de9b004d',
      strength: 0.14285714285714285,
    },
  ],
  groupConnections: [],
  groupGroupConnections: [],
};

/** 図の人の id → サブネット（GET /peers の subnet） */
export const SEED_SUBNET: Readonly<Record<string, string>> = {
  'c62fcd78-adfe-4bc1-8f47-268af66903d0': 'IT',
  '9777ba27-c930-4823-b2d0-00511869da2e': 'IT',
  '84bb1e69-ac14-45e4-ad2a-34681ef0a7f2': 'IT',
  '99d8b395-7d7c-4c8a-a8c1-a063fd6fde2f': 'IT',
  '7342eec8-fb05-412e-ad0e-7373317ca6d5': 'IT',
  '952811d8-a04d-4549-8f7c-67023d56dc52': 'IT',
  'e18518af-d1a3-4841-8e81-37540f5816d5': 'IT',
  'd8735cf3-2879-4f33-9a99-22a16c43705a': 'IT',
  '0f8936f3-c405-4d11-a8f2-7593642bd2c4': 'IT',
  'b6ae7aa7-6118-476a-9941-a5b123d7257b': 'IT',
  '8702da15-2697-4cfd-b1d8-be1a6d8c5f3a': 'トライアル',
  '5914e441-a41c-4075-8296-b9381ef687ac': 'トライアル',
  '385a199d-5734-415f-bf1a-0c18390884fe': 'トライアル',
  '3b0fad7d-216d-4b06-b6bd-e871980982fa': 'トライアル',
  '6a243cc2-6a0b-431e-b6b1-39c6e3f51ab5': 'トライアル',
  'da00b6d8-2632-4b38-b2a3-1642e0f340c0': 'トライアル',
  '651aa925-17d2-413e-bafa-d597e932388e': 'トライアル',
  '06de8632-dbee-4882-b450-40dae4b0b004': 'トライアル',
  '620f63f7-740c-4d60-b90d-df2b9fdc9b8f': 'トライアル',
  '428bed20-9365-4d52-ba14-5794802bc7bc': 'パブリック',
  '2e6f0f11-7f82-4dba-9833-b50276e11361': 'パブリック',
  '7491a410-cd92-4fcf-9e31-a7edb1f36207': 'パブリック',
  '91649ff0-0db6-4d21-86a6-e17d18cd348d': 'パブリック',
  'a502a7e5-269e-4b71-8696-6d4e3720cf38': 'パブリック',
  'fbb02a90-be56-4e24-a88e-d6f1b980ba37': 'パブリック',
  '886e038e-c1c2-488c-a773-69fae8c349de': 'パブリック',
  '8203d904-ebc4-4c42-a555-2b2514235fea': 'パブリック',
  '3425cb14-fe1a-4225-a23f-87f5b357c18e': 'パブリック',
  'bcc3355b-6dd1-42e4-9a70-1ea431ec2b11': 'パブリック',
  '54078788-99f1-47cf-b91f-26e89fa18cad': '日本の自治体',
  'e416fdd5-b1af-4f78-b125-8110de9b004d': '日本の自治体',
  '8be317bd-b3e5-4a39-90a2-e1b1c5d0087b': '日本の自治体',
  '469a2248-8880-400b-b3ff-f3e5d3050cf5': '日本の自治体',
  '4c628e5c-1123-4861-9eb1-3d90303a260d': '日本の自治体',
  '76ed90a7-d2a2-4540-a3b8-694263a3a811': '日本の自治体',
  '623f55ef-5c2a-4a09-aa8d-0399d42c988d': '日本の自治体',
  '4b0d1d3c-f862-449b-ac69-2419ff7ff18e': '日本の自治体',
  'c59a264c-5dfe-40af-943b-d70fb1dfb8b2': '日本の自治体',
  '9418ee50-8420-466e-8b7a-4117bcad1237': '熊本ヴォルターズ',
  'ca1ea642-d144-455c-8a84-f665c61001b3': '熊本ヴォルターズ',
  'e678b3cc-7071-4a08-86d9-b93c0275456a': '熊本ヴォルターズ',
  'ff2f6734-b8e0-45ba-892a-160068e4586c': '熊本ヴォルターズ',
  '118ac7f1-d23f-48df-810f-c8e611f426a8': '熊本ヴォルターズ',
  'aa374f4d-b0fb-41fd-9959-fc4b995696df': '熊本ヴォルターズ',
  'd31f870a-a968-49bc-9464-05c284053460': '熊本ヴォルターズ',
  '9868801d-d766-44e4-b2d5-133beb148722': '熊本ヴォルターズ',
  '68b395a7-b60d-4eed-8f0c-44d19cdeadc0': '熊本ヴォルターズ',
  'd0f48b66-4313-4a8a-869c-c622bac6d62e': '熊本ヴォルターズ',
};

/** 名前 → id（図の人だけ） */
export function seedIdOf(personName: string): string {
  const hit = SEED_NETWORK.nodes.find((n) => n.name === personName);
  if (!hit) throw new Error(`シードの図に「${personName}」がいません`);
  return hit.id;
}
