// デモ用ダミーデータの組み立て（DB 不要の純関数。data-model §4）
// 乱数は固定シードなので、何度呼んでも同じデータ（id を含む）になる
import { createHash } from 'node:crypto';
import type { TagCategory } from './schema';
import {
  AFFILIATIONS,
  AREAS,
  DEMO_MAIN_PEER,
  DEMO_REQUEST_TARGET,
  PEER_NAMES,
  SUBNETS,
  THEME_TAGS,
  type Subnet,
} from './seed-catalog';

export type SeedTag = { id: string; category: TagCategory; name: string };
export type SeedPeer = {
  id: string;
  name: string;
  affiliation: string;
  area: string;
  bio: string;
  subnet: string;
  /** タグ名（タグ名は全種別で一意） */
  tags: string[];
};
export type SeedData = {
  subnets: string[];
  tags: SeedTag[];
  peers: SeedPeer[];
  /** ピア名の組（向きは無関係） */
  connections: [string, string][];
  pendingRequests: { from: string; to: string; message: string }[];
};

/** 乱数の固定シード。変えるとタグの割り当てとサブネット内のつながりが変わる */
const RANDOM_SEED = 20261024;
/** id を作るときの固定シード。名前と組み合わせるので、ピアやタグを足しても既存の id は変わらない */
const ID_SEED = 'scb-seed-v1';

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
function deterministicUuid(kind: 'peer' | 'tag', name: string): string {
  const bytes = createHash('sha256').update(`${ID_SEED}:${kind}:${name}`).digest().subarray(0, 16);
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
  return THEME_TAGS[subnet].map((t) => t.name);
}

/**
 * デモの条件を確実に満たすため、主役と申請相手のタグは固定する（data-model §4.3）。
 * 共通タグは「技術で社会課題を解きたい」「データ分析」の2つ
 */
const FIXED_TAGS: Record<string, string[]> = {
  [DEMO_MAIN_PEER]: ['技術で社会課題を解きたい', 'Webアプリ開発', 'データ分析', '勉強会運営', '対話でつながりたい'],
  [DEMO_REQUEST_TARGET]: ['技術で社会課題を解きたい', 'データ分析', 'オープンソース活動'],
};

/**
 * ピアのタグを選ぶ。自分のサブネットの6タグから3〜5個、ときどき他サブネットのタグを1個足す（合計3〜6個）。
 * 同じサブネット内でタグが重なりやすく、似ている度（Jaccard）に濃淡が出る
 */
function pickTags(subnet: Subnet, random: () => number): string[] {
  const own = shuffled(themeNames(subnet), random).slice(0, 3 + Math.floor(random() * 3));
  if (random() < 0.4) {
    const others = SUBNETS.filter((s) => s !== subnet).flatMap(themeNames);
    own.push(others[Math.floor(random() * others.length)]!);
  }
  return own;
}

const CATEGORY_BY_TAG = new Map(Object.values(THEME_TAGS).flat().map((t) => [t.name, t.category]));

/** 自己紹介。持っているタグの「思い」と「活動」から作る */
function makeBio(subnet: Subnet, tags: string[]): string {
  const thought = tags.find((t) => CATEGORY_BY_TAG.get(t) === 'thought');
  const activity = tags.find((t) => CATEGORY_BY_TAG.get(t) === 'activity');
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

export function buildSeedData(): SeedData {
  const random = createRandom(RANDOM_SEED);

  const tags: SeedTag[] = SUBNETS.flatMap((subnet) =>
    THEME_TAGS[subnet].map((t) => ({ id: deterministicUuid('tag', t.name), category: t.category, name: t.name })),
  );

  const peers: SeedPeer[] = SUBNETS.flatMap((subnet, s) =>
    PEER_NAMES[subnet].map((name, j) => {
      // 固定タグのピアでも乱数を同じだけ進め、他のピアの割り当てがずれないようにする
      const picked = pickTags(subnet, random);
      const peerTags = FIXED_TAGS[name] ?? picked;
      return {
        id: deterministicUuid('peer', name),
        name,
        affiliation: AFFILIATIONS[subnet][j % AFFILIATIONS[subnet].length]!,
        area: AREAS[(s * 3 + j) % AREAS.length]!,
        bio: makeBio(subnet, peerTags),
        subnet,
        tags: peerTags,
      };
    }),
  );

  return {
    subnets: [...SUBNETS],
    tags,
    peers,
    connections: buildConnections(random),
    pendingRequests: PENDING_REQUESTS.map((r) => ({ ...r })),
  };
}
