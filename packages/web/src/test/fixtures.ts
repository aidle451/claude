// 画面のテスト用のデータ（API の応答の形は spec/openapi.yaml。Sprint 2 で 0.3.0 の形に読み替えた:
// interfaces、Me の unreadNotificationCount、Network の groups・memberships。ピアグループ・お知らせの部品は末尾）
// Sprint 3 サイクル1 のテスト設計で 0.4.0 の形に読み替えた: PeerDetail の groups・relationToMe.pendingRequest、
// NetworkGroup の degree、Network の groupConnections・groupGroupConnections、PeerGroupDetail の pendingInvitations・
// connectionRequests・relationToMe.connected、Notification の actionRequired（group_created は invitation を持たない）。
// 申請・接続の申請・Sprint 3 のお知らせの部品は末尾の「Sprint 3」の節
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

/** GET /me の応答。未読のお知らせは既定で 0（Sprint 1 の画面のテストを読み替えなしで通すため。件数のテストは差し替える） */
export const ME = { peer: summary('self'), pendingInboxCount: 3, unreadNotificationCount: 0 };

/** GET /peers の応答（subnet → name の順） */
export const PEERS = {
  peers: [
    summary('suzuki'),
    summary('tanaka'),
    summary('sato'),
    summary('takahashi'),
    summary('self'),
    summary('kimura'),
  ],
};

type Node = { id: string; name: string; hop: number; degree: number; interfaces: { category: string; name: string }[] };

function node(who: Who, hop: number, degree: number): Node {
  return { id: ID[who], name: NAME[who], hop, degree, interfaces: [] };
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
  groups: [] as NetworkGroupFixture[],
  memberships: [] as MembershipFixture[],
  groupConnections: [] as GroupConnectionFixture[],
  groupGroupConnections: [] as GroupGroupConnectionFixture[],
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
  groups: [] as NetworkGroupFixture[],
  memberships: [] as MembershipFixture[],
  groupConnections: [] as GroupConnectionFixture[],
  groupGroupConnections: [] as GroupGroupConnectionFixture[],
};

/** 木村 五郎が中心で、自分が含まれない（1次1人） */
export const NETWORK_KIMURA = {
  center: ID.kimura,
  depth: 3,
  nodes: [node('kimura', 0, 1), node('sato', 1, 3)],
  edges: [edge('sato', 'kimura', 0.1)],
  groups: [] as NetworkGroupFixture[],
  memberships: [] as MembershipFixture[],
  groupConnections: [] as GroupConnectionFixture[],
  groupGroupConnections: [] as GroupGroupConnectionFixture[],
};

/** 自分が中心で、つながりが0本（S1-2-27） */
export const NETWORK_SELF_EMPTY = {
  center: ID.self,
  depth: 3,
  nodes: [node('self', 0, 0)],
  edges: [],
  groups: [] as NetworkGroupFixture[],
  memberships: [] as MembershipFixture[],
  groupConnections: [] as GroupConnectionFixture[],
  groupGroupConnections: [] as GroupGroupConnectionFixture[],
};

type Detail = {
  id: string;
  name: string;
  affiliation: string;
  area: string;
  bio: string;
  subnet: string;
  interfaces: { category: string; name: string }[];
  degree: number;
  groups: { id: string; name: string; memberCount: number }[];
  relationToMe: {
    hop: number | null;
    similarity: number;
    mutualConnections: ReturnType<typeof summary>[];
    pendingRequest: PendingRequestFixture | null;
  };
};

/** PeerDetail.relationToMe.pendingRequest（openapi 0.4.0 PendingRequestToMe） */
export type PendingRequestFixture = {
  id: string;
  direction: 'outgoing' | 'incoming';
  message: string;
  createdAt: string;
};

function detail(
  who: Who,
  relIn: Omit<Detail['relationToMe'], 'pendingRequest'> & { pendingRequest?: PendingRequestFixture | null },
  extra: Partial<Detail> = {},
): Detail {
  const rel = { ...relIn, pendingRequest: relIn.pendingRequest ?? null };
  return {
    id: ID[who],
    name: NAME[who],
    affiliation: AFFILIATION[who],
    area: '熊本市',
    bio: `${NAME[who]}の自己紹介です。`,
    subnet: SUBNET[who],
    interfaces: [
      { category: 'thought', name: '地域を元気にしたい' },
      { category: 'skill', name: 'データ分析' },
      { category: 'activity', name: '子ども食堂' },
    ],
    degree: 3,
    groups: [],
    relationToMe: rel,
    ...extra,
  };
}

export const DETAIL: Record<Who, Detail> = {
  self: detail('self', { hop: 0, similarity: 1, mutualConnections: [] }, { degree: 2 }),
  suzuki: detail('suzuki', { hop: 1, similarity: 0.4, mutualConnections: [summary('tanaka')] }),
  // 所属・地域・自己紹介・インターフェースが空の人（S1-3-22）
  tanaka: detail(
    'tanaka',
    { hop: 1, similarity: 0, mutualConnections: [] },
    { affiliation: '', area: '', bio: '', interfaces: [], degree: 2 },
  ),
  sato: detail(
    'sato',
    { hop: 2, similarity: 2 / 3, mutualConnections: [summary('suzuki'), summary('tanaka')] },
    {
      area: '熊本市',
      bio: '子ども食堂の運営を手伝っています。',
      degree: 6,
      interfaces: [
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
    return json(200, { peer: summary(who), pendingInboxCount: 0, unreadNotificationCount: 0 });
  });
  return api;
}

// ---- Sprint 2: インターフェースの一覧・ピアグループ・お知らせ（openapi 0.3.0。画面仕様 peer-group.md・notifications.md）----

export type NetworkGroupFixture = {
  id: string;
  name: string;
  memberCount: number;
  /** 多さ（接続の数。Sprint 3。openapi 0.4.0 NetworkGroup.degree） */
  degree: number;
  interfaces: { category: string; name: string }[];
};
export type MembershipFixture = { group: string; peer: string; strength: number };
export type GroupConnectionFixture = { group: string; peer: string; strength: number };
export type GroupGroupConnectionFixture = { source: string; target: string; strength: number };

/** GET /interfaces の応答（種別 → name の順。各種別4件・合計12件。10件の上限を確かめられるように11件以上） */
export const INTERFACE_CATALOG = {
  interfaces: [
    ...['技術で社会課題を解きたい', '住みよいまちをつくりたい', '地域を元気にしたい', '子どもの夢を応援したい'].map(
      (name, i) => ({
        id: `cccccccc-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`,
        category: 'thought',
        name,
      }),
    ),
    ...['データ分析', 'Web制作', '写真撮影', '企画・試作'].map((name, i) => ({
      id: `cccccccc-0000-4000-8000-0000000002${String(i).padStart(2, '0')}`,
      category: 'skill',
      name,
    })),
    ...['防災訓練', '子ども食堂', 'イベント運営', '実証実験'].map((name, i) => ({
      id: `cccccccc-0000-4000-8000-0000000003${String(i).padStart(2, '0')}`,
      category: 'activity',
      name,
    })),
  ],
};

/** インターフェースの名前 → id */
export function interfaceId(name: string): string {
  const found = INTERFACE_CATALOG.interfaces.find((i) => i.name === name);
  if (!found) throw new Error(`インターフェース「${name}」は INTERFACE_CATALOG にありません`);
  return found.id;
}

export const GROUP_ID = {
  bousai: 'bbbbbbbb-0000-4000-8000-000000000001',
  kodomo: 'bbbbbbbb-0000-4000-8000-000000000002',
  created: 'bbbbbbbb-0000-4000-8000-000000000003',
  lab: 'bbbbbbbb-0000-4000-8000-000000000004',
} as const;
export type GroupKey = keyof typeof GROUP_ID;

export const GROUP_NAME: Record<GroupKey, string> = {
  bousai: '防災テックの会',
  kodomo: '子どもの居場所づくり',
  created: '新しい会',
  lab: 'まちの実証実験ラボ',
};

export type GroupDetailFixture = {
  id: string;
  name: string;
  purpose: string;
  interfaces: { category: string; name: string }[];
  createdBy: ReturnType<typeof summary>;
  createdAt: string;
  memberCount: number;
  members: ReturnType<typeof summary>[];
  pendingInvitations: PendingInvitationFixture[];
  connectionRequests: GroupRequestFixture[];
  relationToMe: { isMember: boolean; similarity: number; connected: boolean };
};

/** PeerGroupDetail.pendingInvitations の要素（openapi 0.4.0 PendingInvitation） */
export type PendingInvitationFixture = {
  id: string;
  from: ReturnType<typeof summary>;
  to: ReturnType<typeof summary>;
  createdAt: string;
};

/** 日本時間の今年（日付の表示「10月26日」が今年の形になるように、例の日時を今年にする） */
export const THIS_YEAR_JST = new Date(Date.now() + 9 * 3600_000).getUTCFullYear();

export function groupDetail(
  key: GroupKey,
  members: Who[],
  relIn: { isMember: boolean; similarity: number; connected?: boolean },
  extra: Partial<GroupDetailFixture> = {},
): GroupDetailFixture {
  const rel = { ...relIn, connected: relIn.connected ?? false };
  return {
    id: GROUP_ID[key],
    name: GROUP_NAME[key],
    purpose: '技術の力で、\n地域の防災をもっと強くしたい。',
    interfaces: [
      { category: 'thought', name: '技術で社会課題を解きたい' },
      { category: 'skill', name: 'データ分析' },
      { category: 'activity', name: '防災訓練' },
    ],
    createdBy: summary(members[0]!),
    createdAt: `${THIS_YEAR_JST}-10-26T09:30:00.000Z`,
    memberCount: members.length,
    members: members.map((m) => summary(m)),
    pendingInvitations: [],
    connectionRequests: [],
    relationToMe: rel,
    ...extra,
  };
}

/** 自分がメンバーのグループ（自分が作った人。メンバーは自分・鈴木 一郎） */
export const GROUP_BOUSAI = groupDetail('bousai', ['self', 'suzuki'], { isMember: true, similarity: 0.25 });
/** 自分がメンバーでないグループ（佐藤 花子が作った人） */
export const GROUP_KODOMO = groupDetail(
  'kodomo',
  ['sato', 'takahashi'],
  { isMember: false, similarity: 0 },
  {
    purpose: '子どもが安心して過ごせる居場所を、\n地域のみんなでつくりたい。',
    interfaces: [
      { category: 'thought', name: '子どもの夢を応援したい' },
      { category: 'activity', name: '子ども食堂' },
    ],
  },
);
/** 作成の 201 の本文（作った人は自分・メンバー1人） */
export const GROUP_CREATED = groupDetail(
  'created',
  ['self'],
  { isMember: true, similarity: 0.2 },
  {
    purpose: '一行目\n二行目',
    interfaces: [
      { category: 'thought', name: '地域を元気にしたい' },
      { category: 'skill', name: 'データ分析' },
    ],
  },
);

export function networkGroup(d: GroupDetailFixture, degree = 0): NetworkGroupFixture {
  return { id: d.id, name: d.name, memberCount: d.memberCount, degree, interfaces: d.interfaces };
}

/** 自分が中心で、ピアグループ2個（防災テックの会: 自分・鈴木 一郎、子どもの居場所づくり: 範囲内は佐藤 花子だけ）。groups は name の文字コード順 */
export const NETWORK_SELF_GROUPS = {
  ...NETWORK_SELF,
  groups: [networkGroup(GROUP_KODOMO), networkGroup(GROUP_BOUSAI)].sort((x, y) => (x.name < y.name ? -1 : 1)),
  memberships: [
    { group: GROUP_ID.bousai, peer: ID.self, strength: 0.5 },
    { group: GROUP_ID.bousai, peer: ID.suzuki, strength: 0 },
    { group: GROUP_ID.kodomo, peer: ID.sato, strength: 0.25 },
  ],
};

/** 作成・承認の後の取り直しの応答（NETWORK_SELF に、作ったグループと自分の線を足したもの） */
export const NETWORK_SELF_WITH_CREATED = {
  ...NETWORK_SELF,
  groups: [networkGroup(GROUP_CREATED)],
  memberships: [{ group: GROUP_ID.created, peer: ID.self, strength: 0.4 }],
};

/**
 * お知らせ（openapi 0.4.0 Notification。種類ごとの形を1つの型にゆるくまとめた）。
 * group_created は group だけ、誘いの3種は group・invitation、ピアどうしの申請の3種は request、接続の申請の4種は groupRequest を持つ
 */
export type NoticeFixture = {
  id: string;
  kind: string;
  createdAt: string;
  read: boolean;
  actionRequired: boolean;
  actor: ReturnType<typeof summary>;
  group?: { id: string; name: string; memberCount: number };
  invitation?: { id: string; status: 'pending' | 'accepted' | 'declined' };
  request?: { id: string; status: RequestStatus; message: string };
  groupRequest?: GroupRequestFixture;
};

/** お知らせの id（n は 0〜9999） */
export function noticeId(n: number): string {
  return `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

export const INVITATION_ID = {
  lab: 'eeeeeeee-0000-4000-8000-000000000001',
  bousai: 'eeeeeeee-0000-4000-8000-000000000002',
} as const;

/** 新しいピアグループのお知らせ */
export function createdNotice(
  n: number,
  key: GroupKey,
  actor: Who,
  read: boolean,
  createdAt = `${THIS_YEAR_JST}-10-26T09:30:00.000Z`,
): NoticeFixture {
  return {
    id: noticeId(n),
    kind: 'group_created',
    createdAt,
    read,
    actionRequired: false,
    group: { id: GROUP_ID[key], name: GROUP_NAME[key], memberCount: 3 },
    actor: summary(actor),
  };
}

/** 誘いのお知らせ */
export function invitationNotice(
  n: number,
  key: GroupKey,
  actor: Who,
  status: 'pending' | 'accepted' | 'declined',
  read: boolean,
  invitationId: string = INVITATION_ID.lab,
  createdAt = `${THIS_YEAR_JST}-10-26T23:00:00.000Z`,
): NoticeFixture {
  return {
    id: noticeId(n),
    kind: 'group_invitation',
    createdAt,
    read,
    actionRequired: status === 'pending',
    group: { id: GROUP_ID[key], name: GROUP_NAME[key], memberCount: 3 },
    actor: summary(actor),
    invitation: { id: invitationId, status },
  };
}

/** お知らせの一覧の応答（unreadCount は read が false の件数） */
export function noticeList(notifications: NoticeFixture[]) {
  return { notifications, unreadCount: notifications.filter((n) => !n.read).length };
}

/** 誘いの応答（GroupInvitation） */
export function invitationBody(
  id: string,
  key: GroupKey,
  from: Who,
  to: Who,
  status: 'pending' | 'accepted' | 'declined',
  memberCount: number,
) {
  return {
    id,
    group: { id: GROUP_ID[key], name: GROUP_NAME[key], memberCount },
    from: summary(from),
    to: summary(to),
    status,
    createdAt: `${THIS_YEAR_JST}-10-26T23:00:00.000Z`,
    respondedAt: status === 'pending' ? null : `${THIS_YEAR_JST}-10-27T00:00:00.000Z`,
  };
}

/** Sprint 2 のパス */
export const PATH2 = {
  interfaces: 'GET /api/v1/interfaces',
  createGroup: 'POST /api/v1/peer-groups',
  group: (id: string) => `GET /api/v1/peer-groups/${id}`,
  invite: (id: string) => `POST /api/v1/peer-groups/${id}/invitations`,
  notifications: 'GET /api/v1/notifications',
  read: 'POST /api/v1/notifications/read',
  accept: (id: string) => `POST /api/v1/group-invitations/${id}/accept`,
  decline: (id: string) => `POST /api/v1/group-invitations/${id}/decline`,
};

/**
 * ログイン済みで、Sprint 2 の API も答える偽の API。
 * 自分の network はピアグループ2個入り（NETWORK_SELF_GROUPS）、インターフェースの一覧、2つのグループの詳細、お知らせは空
 */
export function installLoggedInWithGroups(): FakeApi {
  const api = installLoggedIn();
  api.on(PATH.network('self'), json(200, NETWORK_SELF_GROUPS));
  api.on(PATH2.interfaces, json(200, INTERFACE_CATALOG));
  api.on(PATH2.group(GROUP_ID.bousai), json(200, GROUP_BOUSAI));
  api.on(PATH2.group(GROUP_ID.kodomo), json(200, GROUP_KODOMO));
  api.on(PATH2.notifications, json(200, noticeList([])));
  return api;
}

// ---- Sprint 3: つながりの申請・接続の申請・お知らせ11種（openapi 0.4.0。画面仕様 connections.md・notifications.md §8）----

export type RequestStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export const REQUEST_ID = {
  toSato: 'ffffffff-0000-4000-8000-000000000001',
  fromSato: 'ffffffff-0000-4000-8000-000000000002',
  fromKimura: 'ffffffff-0000-4000-8000-000000000003',
} as const;

export const GROUP_REQUEST_ID = {
  a: 'ffffffff-1000-4000-8000-000000000001',
  b: 'ffffffff-1000-4000-8000-000000000002',
  c: 'ffffffff-1000-4000-8000-000000000003',
} as const;

/** 申請の日時（今年の 10月28日 9:00 日本時間） */
export const REQUEST_AT = `${THIS_YEAR_JST}-10-28T00:00:00.000Z`;

/** ピアどうしの申請（openapi ConnectionRequest） */
export function connectionRequestBody(
  id: string,
  from: Who,
  to: Who,
  status: RequestStatus,
  message = '',
): {
  id: string;
  from: ReturnType<typeof summary>;
  to: ReturnType<typeof summary>;
  message: string;
  status: RequestStatus;
  createdAt: string;
  respondedAt: string | null;
} {
  return {
    id,
    from: summary(from),
    to: summary(to),
    message,
    status,
    createdAt: REQUEST_AT,
    respondedAt: status === 'pending' ? null : `${THIS_YEAR_JST}-10-28T01:00:00.000Z`,
  };
}

/** 接続の端（openapi ConnectionEnd） */
export type EndFixture =
  | { kind: 'peer'; peer: ReturnType<typeof summary> }
  | { kind: 'group'; group: { id: string; name: string; memberCount: number } };

export function peerEnd(who: Who): EndFixture {
  return { kind: 'peer', peer: summary(who) };
}

export function groupEnd(key: GroupKey, memberCount: number): EndFixture {
  return { kind: 'group', group: { id: GROUP_ID[key], name: GROUP_NAME[key], memberCount } };
}

export type VotesFixture = {
  side: 'from' | 'to';
  memberCount: number;
  majority: number;
  approvals: number;
  rejections: number;
  myVote: 'approve' | 'reject' | null;
  canVote: boolean;
};

/** 接続の申請（openapi GroupConnectionRequest） */
export type GroupRequestFixture = {
  id: string;
  from: EndFixture;
  to: EndFixture;
  requestedBy: ReturnType<typeof summary>;
  message: string;
  status: RequestStatus;
  stage: 'from' | 'to';
  votes: VotesFixture;
  createdAt: string;
  respondedAt: string | null;
};

/** 過半数の最小の人数（openapi GroupConnectionVotes.majority） */
export function majorityOf(memberCount: number): number {
  return Math.floor(memberCount / 2) + 1;
}

export function groupRequest(args: {
  id?: string;
  from: EndFixture;
  to: EndFixture;
  requestedBy: Who;
  message?: string;
  status?: RequestStatus;
  stage?: 'from' | 'to';
  votes?: Partial<VotesFixture>;
  createdAt?: string;
}): GroupRequestFixture {
  const stage = args.stage ?? 'to';
  const status = args.status ?? 'pending';
  const sideEnd = stage === 'from' ? args.from : args.to;
  const memberCount = args.votes?.memberCount ?? (sideEnd.kind === 'group' ? sideEnd.group.memberCount : 1);
  return {
    id: args.id ?? GROUP_REQUEST_ID.a,
    from: args.from,
    to: args.to,
    requestedBy: summary(args.requestedBy),
    message: args.message ?? '',
    status,
    stage,
    votes: {
      side: stage,
      memberCount,
      majority: majorityOf(memberCount),
      approvals: 0,
      rejections: 0,
      myVote: null,
      canVote: false,
      ...args.votes,
    },
    createdAt: args.createdAt ?? REQUEST_AT,
    respondedAt: status === 'pending' ? null : `${THIS_YEAR_JST}-10-28T02:00:00.000Z`,
  };
}

/** ピアどうしの申請のお知らせ（connection_request・_accepted・_declined） */
export function requestNotice(
  n: number,
  kind: 'connection_request' | 'connection_request_accepted' | 'connection_request_declined',
  actor: Who,
  request: { id: string; status: RequestStatus; message: string },
  read: boolean,
  actionRequired = kind === 'connection_request' && request.status === 'pending',
): NoticeFixture {
  return {
    id: noticeId(n),
    kind,
    createdAt: REQUEST_AT,
    read,
    actionRequired,
    actor: summary(actor),
    request,
  };
}

/** 接続の申請のお知らせ（group_request_proposed・_received・_accepted・_declined） */
export function groupRequestNotice(
  n: number,
  kind: 'group_request_proposed' | 'group_request_received' | 'group_request_accepted' | 'group_request_declined',
  actor: Who,
  req: GroupRequestFixture,
  read: boolean,
  actionRequired = (kind === 'group_request_proposed' || kind === 'group_request_received') && req.votes.canVote,
): NoticeFixture {
  return {
    id: noticeId(n),
    kind,
    createdAt: REQUEST_AT,
    read,
    actionRequired,
    actor: summary(actor),
    groupRequest: req,
  };
}

/** 誘いの返事のお知らせ（group_invitation_accepted・_declined。誘った本人へ。actor は誘われた人） */
export function invitationResultNotice(
  n: number,
  kind: 'group_invitation_accepted' | 'group_invitation_declined',
  key: GroupKey,
  actor: Who,
  read: boolean,
  memberCount = 3,
): NoticeFixture {
  return {
    id: noticeId(n),
    kind,
    createdAt: REQUEST_AT,
    read,
    actionRequired: false,
    actor: summary(actor),
    group: { id: GROUP_ID[key], name: GROUP_NAME[key], memberCount },
    invitation: { id: INVITATION_ID.bousai, status: kind === 'group_invitation_accepted' ? 'accepted' : 'declined' },
  };
}

/** Sprint 3 のパス */
export const PATH3 = {
  request: 'POST /api/v1/connection-requests',
  accept: (id: string) => `POST /api/v1/connection-requests/${id}/accept`,
  decline: (id: string) => `POST /api/v1/connection-requests/${id}/decline`,
  cancel: (id: string) => `POST /api/v1/connection-requests/${id}/cancel`,
  groupRequest: 'POST /api/v1/group-connection-requests',
  approve: (id: string) => `POST /api/v1/group-connection-requests/${id}/approve`,
  reject: (id: string) => `POST /api/v1/group-connection-requests/${id}/reject`,
  groupCancel: (id: string) => `POST /api/v1/group-connection-requests/${id}/cancel`,
};

/** ピアの詳細の応答を、Sprint 3 の項目を差し替えて作る */
export function detailWith(
  who: Who,
  patch: {
    hop?: number | null;
    pendingRequest?: PendingRequestFixture | null;
    groups?: { id: string; name: string; memberCount: number }[];
    degree?: number;
  },
) {
  const base = DETAIL[who];
  return {
    ...base,
    degree: patch.degree ?? base.degree,
    groups: patch.groups ?? base.groups,
    relationToMe: {
      ...base.relationToMe,
      hop: patch.hop === undefined ? base.relationToMe.hop : patch.hop,
      pendingRequest: patch.pendingRequest === undefined ? base.relationToMe.pendingRequest : patch.pendingRequest,
    },
  };
}
