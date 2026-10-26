// 画面のテスト用のデータ（API の応答の形は spec/openapi.yaml）
// 値は画面の動きを確かめるための作り物で、API の計算と一致している必要はない
import { type FakeApi, installFakeApi, json } from './fake-api';

export const ID = {
  self: 'aaaaaaaa-0000-4000-8000-000000000001',
  suzuki: 'aaaaaaaa-0000-4000-8000-000000000002',
  tanaka: 'aaaaaaaa-0000-4000-8000-000000000003',
  sato: 'aaaaaaaa-0000-4000-8000-000000000004',
  takahashi: 'aaaaaaaa-0000-4000-8000-000000000005',
  kimura: 'aaaaaaaa-0000-4000-8000-000000000006',
} as const;
export type Who = keyof typeof ID;

export const NAME: Record<Who, string> = {
  self: '山田 太郎',
  suzuki: '鈴木 一郎',
  tanaka: '田中 三郎',
  sato: '佐藤 花子',
  takahashi: '高橋 四郎',
  kimura: '木村 五郎',
};

const AFFILIATION: Record<Who, string> = {
  self: 'まちづくり NPO',
  suzuki: '地域の IT 企業',
  tanaka: '',
  sato: '市民活動センター',
  takahashi: '商店街振興組合',
  kimura: '大学',
};

const SUBNET: Record<Who, string> = {
  self: '熊本ヴォルターズ',
  suzuki: 'IT',
  tanaka: 'IT',
  sato: 'パブリック',
  takahashi: 'パブリック',
  kimura: '大学',
};

export function summary(who: Who) {
  return { id: ID[who], name: NAME[who], affiliation: AFFILIATION[who], subnet: SUBNET[who] };
}

export const ME = { peer: summary('self'), pendingInboxCount: 3 };

/** GET /peers の応答（subnet → name の順） */
export const PEERS = {
  peers: [summary('suzuki'), summary('tanaka'), summary('sato'), summary('takahashi'), summary('self'), summary('kimura')],
};

type Node = { id: string; name: string; hop: number; degree: number; tags: { category: string; name: string }[] };

function node(who: Who, hop: number, degree: number): Node {
  return { id: ID[who], name: NAME[who], hop, degree, tags: [] };
}

function edge(x: Who, y: Who, strength: number) {
  const [source, target] = [ID[x], ID[y]].sort();
  return { source: source!, target: target!, strength };
}

/** 自分が中心（1次2人・2次1人・3次1人・合計4人） */
export const NETWORK_SELF = {
  center: ID.self,
  depth: 3,
  nodes: [node('self', 0, 2), node('suzuki', 1, 3), node('tanaka', 1, 2), node('sato', 2, 3), node('takahashi', 3, 1)],
  edges: [
    edge('self', 'suzuki', 0.4),
    edge('self', 'tanaka', 0),
    edge('suzuki', 'tanaka', 0.2),
    edge('suzuki', 'sato', 0.75),
    edge('sato', 'takahashi', 0.5),
  ],
};

/** 佐藤 花子が中心（1次3人・2次2人・3次0人・合計5人。自分は2次で含まれる） */
export const NETWORK_SATO = {
  center: ID.sato,
  depth: 3,
  nodes: [
    node('sato', 0, 3),
    node('kimura', 1, 1),
    node('suzuki', 1, 3),
    node('takahashi', 1, 1),
    node('self', 2, 2),
    node('tanaka', 2, 2),
  ],
  edges: [
    edge('sato', 'kimura', 0.1),
    edge('sato', 'suzuki', 0.75),
    edge('sato', 'takahashi', 0.5),
    edge('self', 'suzuki', 0.4),
    edge('self', 'tanaka', 0),
    edge('suzuki', 'tanaka', 0.2),
  ],
};

/** 木村 五郎が中心で、自分が含まれない（1次1人） */
export const NETWORK_KIMURA = {
  center: ID.kimura,
  depth: 3,
  nodes: [node('kimura', 0, 1), node('sato', 1, 3)],
  edges: [edge('sato', 'kimura', 0.1)],
};

/** 自分が中心で、つながりが0本（S1-2-27） */
export const NETWORK_SELF_EMPTY = {
  center: ID.self,
  depth: 3,
  nodes: [node('self', 0, 0)],
  edges: [],
};

type Detail = {
  id: string;
  name: string;
  affiliation: string;
  area: string;
  bio: string;
  subnet: string;
  tags: { category: string; name: string }[];
  degree: number;
  relationToMe: { hop: number | null; similarity: number; mutualConnections: ReturnType<typeof summary>[] };
};

function detail(who: Who, rel: Detail['relationToMe'], extra: Partial<Detail> = {}): Detail {
  return {
    id: ID[who],
    name: NAME[who],
    affiliation: AFFILIATION[who],
    area: '熊本市',
    bio: `${NAME[who]}の自己紹介です。`,
    subnet: SUBNET[who],
    tags: [
      { category: 'thought', name: '地域を元気にしたい' },
      { category: 'skill', name: 'データ分析' },
      { category: 'activity', name: '子ども食堂' },
    ],
    degree: 3,
    relationToMe: rel,
    ...extra,
  };
}

export const DETAIL: Record<Who, Detail> = {
  self: detail('self', { hop: 0, similarity: 1, mutualConnections: [] }, { degree: 2 }),
  suzuki: detail('suzuki', { hop: 1, similarity: 0.4, mutualConnections: [summary('tanaka')] }),
  // 所属・地域・自己紹介・タグが空の人（S1-3-22）
  tanaka: detail(
    'tanaka',
    { hop: 1, similarity: 0, mutualConnections: [] },
    { affiliation: '', area: '', bio: '', tags: [], degree: 2 },
  ),
  sato: detail(
    'sato',
    { hop: 2, similarity: 2 / 3, mutualConnections: [summary('suzuki'), summary('tanaka')] },
    {
      area: '熊本市',
      bio: '子ども食堂の運営を手伝っています。',
      degree: 6,
      tags: [
        { category: 'thought', name: '地域を元気にしたい' },
        { category: 'skill', name: 'データ分析' },
      ],
    },
  ),
  takahashi: detail('takahashi', { hop: 3, similarity: 0, mutualConnections: [] }, { degree: 1 }),
  kimura: detail('kimura', { hop: null, similarity: 0.25, mutualConnections: [] }, { degree: 1 }),
};

export const PATH = {
  me: 'GET /api/v1/me',
  peers: 'GET /api/v1/peers',
  login: 'POST /api/v1/session',
  logout: 'DELETE /api/v1/session',
  health: 'GET /api/v1/health',
  network: (who: Who) => `GET /api/v1/peers/${ID[who]}/network?depth=3`,
  detail: (who: Who) => `GET /api/v1/peers/${ID[who]}`,
};

/** ログイン済み（GET /me が 200）で、自分・佐藤 花子・木村 五郎の network と全員の詳細を返す偽の API */
export function installLoggedIn(): FakeApi {
  const api = installFakeApi({
    [PATH.me]: json(200, ME),
    [PATH.logout]: () => new Response(null, { status: 204 }),
    [PATH.network('self')]: json(200, NETWORK_SELF),
    [PATH.network('sato')]: json(200, NETWORK_SATO),
    [PATH.network('kimura')]: json(200, NETWORK_KIMURA),
    [PATH.peers]: json(200, PEERS),
  });
  for (const who of Object.keys(ID) as Who[]) {
    api.on(PATH.detail(who), json(200, DETAIL[who]));
  }
  return api;
}

/** ログイン前（GET /me が 401）で、一覧とログインが成功する偽の API */
export function installLoggedOut(): FakeApi {
  const api = installLoggedIn();
  api.on(PATH.me, json(401, { code: 'UNAUTHENTICATED', message: 'ログインしてください' }));
  api.on(PATH.login, (call) => {
    const id = (call.body as { peerId?: string } | undefined)?.peerId;
    const who = (Object.keys(ID) as Who[]).find((w) => ID[w] === id);
    if (who === undefined) return json(404, { code: 'PEER_NOT_FOUND', message: '指定された人が見つかりません' });
    return json(200, { peer: summary(who), pendingInboxCount: 0 });
  });
  return api;
}
