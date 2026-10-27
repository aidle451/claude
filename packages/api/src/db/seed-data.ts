// デモ用ダミーデータの組み立て（DB 不要の純関数。data-model §4）
// 乱数は固定シードなので、何度呼んでも同じデータ（id を含む）になる
import { createHash } from 'node:crypto';
import type { InterfaceCategory } from './schema';
import {
  AFFILIATIONS,
  AREAS,
  DEMO_MAIN_PEER,
  DEMO_REQUEST_TARGET,
  PEER_NAMES,
  SUBNETS,
  THEME_INTERFACES,
  type Subnet,
} from './seed-catalog';

export type SeedInterface = { id: string; category: InterfaceCategory; name: string };
export type SeedPeer = {
  id: string;
  name: string;
  affiliation: string;
  area: string;
  bio: string;
  subnet: string;
  /** インターフェースの名前（名前は全種別で一意） */
  interfaces: string[];
};
export type SeedPeerGroup = {
  id: string;
  name: string;
  purpose: string;
  /** 作った人のピア名 */
  createdBy: string;
  /** メンバーのピア名。加わった順で、先頭が作った人 */
  members: string[];
  /** インターフェースの名前 */
  interfaces: string[];
};
export type SeedGroupInvitation = {
  /** グループ名 */
  group: string;
  /** 誘った人のピア名（グループのメンバー） */
  from: string;
  /** 誘われた人のピア名（グループのメンバーでない） */
  to: string;
  status: 'pending' | 'declined';
};
export type SeedData = {
  subnets: string[];
  interfaces: SeedInterface[];
  peers: SeedPeer[];
  /** ピア名の組（向きは無関係） */
  connections: [string, string][];
  pendingRequests: { from: string; to: string; message: string }[];
  /** data-model §4.5 の表の順（created_at もこの順に古い） */
  peerGroups: SeedPeerGroup[];
  groupInvitations: SeedGroupInvitation[];
};

/** 乱数の固定シード。変えるとインターフェースの割り当てとサブネット内のつながりが変わる */
const RANDOM_SEED = 20261024;
/** id を作るときの固定シード。名前と組み合わせるので、ピアやインターフェースを足しても既存の id は変わらない */
const ID_SEED = 'scb-seed-v1';

/**
 * インターフェースの id の名前空間（ハッシュの入力に入れる固定の文字列）。
 * Sprint 1 までの旧名のまま残す。値を変えるとシードのインターフェースの id がすべて変わるだけで得るものが無いため
 * （data-model §4.4、ADR 0008。受入条件 PG-1-06 の確認で、この行だけを除外する）
 */
const LEGACY_INTERFACE_ID_NAMESPACE = 'tag';
/** ピアの id の名前空間（Sprint 0 から変えない。変えると Cookie に入れたピアの id が無効になる） */
const PEER_ID_NAMESPACE = 'peer';
/** ピアグループの id の名前空間（Sprint 2 で新しく作る） */
const PEER_GROUP_ID_NAMESPACE = 'peer-group';

/** 固定シードの擬似乱数（mulberry32）。0 以上 1 未満を返す */
function createRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 固定シードと名前から uuid（バージョン4の形・小文字・ハイフン付きの正規形）を作る。
 * db:seed をやり直しても同じ名前は同じ id になり、Cookie に入れたピアの id が無効にならない（data-model §4.4）
 */
function deterministicUuid(namespace: string, name: string): string {
  const bytes = createHash('sha256').update(`${ID_SEED}:${namespace}:${name}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40; // バージョン4
  bytes[8] = (bytes[8]! & 0x3f) | 0x80; // バリアント（RFC 4122）
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function themeNames(subnet: Subnet): string[] {
  return THEME_INTERFACES[subnet].map((t) => t.name);
}

/**
 * デモの条件を確実に満たすため、主役と申請相手のインターフェースは固定する（data-model §4.3）。
 * 共通のインターフェースは「技術で社会課題を解きたい」「データ分析」の2つ
 */
const FIXED_INTERFACES: Record<string, string[]> = {
  [DEMO_MAIN_PEER]: ['技術で社会課題を解きたい', 'Webアプリ開発', 'データ分析', '勉強会運営', '対話でつながりたい'],
  [DEMO_REQUEST_TARGET]: ['技術で社会課題を解きたい', 'データ分析', 'オープンソース活動'],
};

/**
 * ピアのインターフェースを選ぶ。自分のサブネットの6個から3〜5個、ときどき他サブネットのものを1個足す（合計3〜6個）。
 * 同じサブネット内で重なりやすく、似ている度（Jaccard）に濃淡が出る
 */
function pickInterfaces(subnet: Subnet, random: () => number): string[] {
  const own = shuffled(themeNames(subnet), random).slice(0, 3 + Math.floor(random() * 3));
  if (random() < 0.4) {
    const others = SUBNETS.filter((s) => s !== subnet).flatMap(themeNames);
    own.push(others[Math.floor(random() * others.length)]!);
  }
  return own;
}

const CATEGORY_BY_NAME = new Map(
  Object.values(THEME_INTERFACES)
    .flat()
    .map((t) => [t.name, t.category]),
);

/** 自己紹介。持っているインターフェースの「思い」と「活動」から作る */
function makeBio(subnet: Subnet, names: string[]): string {
  const thought = names.find((t) => CATEGORY_BY_NAME.get(t) === 'thought');
  const activity = names.find((t) => CATEGORY_BY_NAME.get(t) === 'activity');
  if (thought && activity) {
    return `「${thought}」という思いで、${activity}に取り組んでいます。`;
  }
  if (thought) {
    return `「${thought}」という思いで、${subnet}の仲間と活動しています。`;
  }
  return `${subnet}の仲間と一緒に活動しています。`;
}

/**
 * つながりを作る。サブネット内は輪（隣どうし）を必ず結び、3つ先・4つ先を乱数で結んで密にする。
 * 2つ先・5つ先は結ばない（主役と申請相手・申請の送り手を未接続のまま保つため）。
 * サブネット間は位置0の「横ぐし」役どうしと、位置5どうしの一部だけを結ぶ
 */
function buildConnections(random: () => number): [string, string][] {
  const out: [string, string][] = [];
  const seen = new Set<string>();
  const add = (x: string, y: string) => {
    const key = [x, y].sort().join('\u0000');
    if (x === y || seen.has(key)) return;
    seen.add(key);
    out.push([x, y]);
  };

  for (const subnet of SUBNETS) {
    const names = PEER_NAMES[subnet];
    const n = names.length;
    for (let j = 0; j < n; j++) {
      add(names[j]!, names[(j + 1) % n]!);
      if (random() < 0.5) add(names[j]!, names[(j + 3) % n]!);
      if (random() < 0.3) add(names[j]!, names[(j + 4) % n]!);
    }
  }

  // サブネットをまたぐ横ぐし。主役（IT の位置0）は他の4サブネットの横ぐし役とつながる
  const hub = (s: Subnet) => PEER_NAMES[s][0]!;
  const at = (s: Subnet, j: number) => PEER_NAMES[s][j]!;
  for (const s of SUBNETS) {
    if (s !== 'IT') add(hub('IT'), hub(s));
  }
  add(hub('熊本ヴォルターズ'), hub('日本の自治体'));
  add(hub('日本の自治体'), hub('パブリック'));
  add(hub('パブリック'), hub('トライアル'));
  add(hub('トライアル'), hub('熊本ヴォルターズ'));
  add(at('熊本ヴォルターズ', 5), at('パブリック', 5));
  add(at('日本の自治体', 5), at('トライアル', 5));
  return out;
}

/** 主役宛の pending 申請3件。送り手は主役とつながらない位置（IT の位置5、他サブネットの位置0以外）から選ぶ */
const PENDING_REQUESTS: { from: string; to: string; message: string }[] = [
  { from: '伊藤 蓮', to: DEMO_MAIN_PEER, message: '勉強会でお話を聞いて、ぜひつながりたいと思いました。' },
  { from: '西村 隆', to: DEMO_MAIN_PEER, message: 'まちづくりのデータ活用について相談させてください。' },
  { from: '村上 詩織', to: DEMO_MAIN_PEER, message: '実証実験のアプリ開発でご一緒できればうれしいです。' },
];

/** シードのピアグループ（data-model §4.5 の表。この順に古い） */
const PEER_GROUPS: Omit<SeedPeerGroup, 'id'>[] = [
  {
    name: '子どもの居場所づくり',
    purpose: '子どもが安心して過ごせる居場所を、地域のみんなでつくりたい。',
    createdBy: '遠藤 京子',
    members: ['遠藤 京子', '小林 美咲', '藤井 結衣', '鈴木 一郎'],
    interfaces: ['子どもの夢を応援したい', '誰も取り残さない社会にしたい', 'イベント運営', 'NPO活動'],
  },
  {
    name: '防災テックの会',
    purpose: '技術の力で、地域の防災をもっと強くしたい。',
    createdBy: DEMO_MAIN_PEER,
    members: [DEMO_MAIN_PEER, '鈴木 一郎', '山崎 誠', '高橋 涼'],
    interfaces: ['技術で社会課題を解きたい', '住みよいまちをつくりたい', 'データ分析', '防災訓練'],
  },
  {
    name: '試合の日をもっと楽しく',
    purpose: '地域のスポーツの試合の日を、まち全体のお祭りにしたい。',
    createdBy: '中村 健太',
    members: ['中村 健太', '加藤 翔', '青木 修'],
    interfaces: ['地域スポーツを盛り上げたい', '写真撮影', '広報・情報発信', '試合運営ボランティア'],
  },
  {
    name: 'まちの実証実験ラボ',
    purpose: '新しいアイデアを、まちで小さく試して確かめたい。',
    createdBy: '原田 颯太',
    members: ['原田 颯太', '小野 菜摘', '森 由美'],
    interfaces: ['新しいことに挑戦したい', '企画・試作', '実証実験', 'まちづくりワークショップ'],
  },
];

/** シードの誘い（data-model §4.5）。返事待ちはデモの主役宛（シード直後の未読のお知らせ1件） */
const GROUP_INVITATIONS: SeedGroupInvitation[] = [
  { group: 'まちの実証実験ラボ', from: '原田 颯太', to: DEMO_MAIN_PEER, status: 'pending' },
  { group: '試合の日をもっと楽しく', from: '中村 健太', to: '吉田 優花', status: 'declined' },
];

export function buildSeedData(): SeedData {
  const random = createRandom(RANDOM_SEED);

  const interfaces: SeedInterface[] = SUBNETS.flatMap((subnet) =>
    THEME_INTERFACES[subnet].map((t) => ({
      id: deterministicUuid(LEGACY_INTERFACE_ID_NAMESPACE, t.name),
      category: t.category,
      name: t.name,
    })),
  );

  const peers: SeedPeer[] = SUBNETS.flatMap((subnet, s) =>
    PEER_NAMES[subnet].map((name, j) => {
      // 固定のインターフェースのピアでも乱数を同じだけ進め、他のピアの割り当てがずれないようにする
      const picked = pickInterfaces(subnet, random);
      const names = FIXED_INTERFACES[name] ?? picked;
      return {
        id: deterministicUuid(PEER_ID_NAMESPACE, name),
        name,
        affiliation: AFFILIATIONS[subnet][j % AFFILIATIONS[subnet].length]!,
        area: AREAS[(s * 3 + j) % AREAS.length]!,
        bio: makeBio(subnet, names),
        subnet,
        interfaces: names,
      };
    }),
  );

  return {
    subnets: [...SUBNETS],
    interfaces,
    peers,
    connections: buildConnections(random),
    pendingRequests: PENDING_REQUESTS.map((r) => ({ ...r })),
    peerGroups: PEER_GROUPS.map((g) => ({
      id: deterministicUuid(PEER_GROUP_ID_NAMESPACE, g.name),
      ...g,
      members: [...g.members],
      interfaces: [...g.interfaces],
    })),
    groupInvitations: GROUP_INVITATIONS.map((i) => ({ ...i })),
  };
}
