// API・Web で共有する型と定数。openapi.d.ts は spec/openapi.yaml から生成したもので、手で編集しない（ADR 0001）
import type { components } from './openapi';

export type { components, operations, paths } from './openapi';

type Schemas = components['schemas'];

/** GET /health の正常時の応答 */
export type HealthResponse = Schemas['Health'];
/** エラー応答の共通形式 { code, message } */
export type ApiError = Schemas['Error'];
/** 機械判定用のエラーコード（openapi の ErrorCode の enum） */
export type ErrorCode = Schemas['ErrorCode'];
/** ピアの要約（一覧・共通の知人） */
export type PeerSummary = Schemas['PeerSummary'];
/** GET /peers の応答 */
export type PeerList = Schemas['PeerList'];
/** POST /session の本文 */
export type CreateSessionRequest = Schemas['CreateSessionRequest'];
/** GET /me・POST /session の応答 */
export type Me = Schemas['Me'];
/** インターフェース（つながるもとになる社会関係資本。ADR 0008） */
export type Interface = Schemas['Interface'];
/** インターフェースの種別 */
export type InterfaceCategory = Schemas['InterfaceCategory'];
/** id 付きのインターフェース（GET /interfaces の要素） */
export type InterfaceItem = Schemas['InterfaceItem'];
/** GET /interfaces の応答 */
export type InterfaceCatalog = Schemas['InterfaceCatalog'];
/** 自分との関係 */
export type RelationToMe = Schemas['RelationToMe'];
/** GET /peers/{id} の応答 */
export type PeerDetail = Schemas['PeerDetail'];
/** グラフのノード */
export type NetworkNode = Schemas['NetworkNode'];
/** グラフの線 */
export type NetworkEdge = Schemas['NetworkEdge'];
/** グラフのピアグループ */
export type NetworkGroup = Schemas['NetworkGroup'];
/** グラフのピアグループとメンバーの線 */
export type NetworkMembership = Schemas['NetworkMembership'];
/** グラフのピアとピアグループの接続の線（Sprint 3。PG-7） */
export type NetworkGroupConnection = Schemas['NetworkGroupConnection'];
/** グラフのピアグループどうしの接続の線（Sprint 3。PG-7） */
export type NetworkGroupGroupConnection = Schemas['NetworkGroupGroupConnection'];
/** GET /peers/{id}/network の応答 */
export type Network = Schemas['Network'];
/** ピアグループの要約（お知らせ・誘い） */
export type PeerGroupSummary = Schemas['PeerGroupSummary'];
/** 自分とピアグループの関係 */
export type PeerGroupRelationToMe = Schemas['PeerGroupRelationToMe'];
/** GET /peer-groups/{id}・POST /peer-groups の応答 */
export type PeerGroupDetail = Schemas['PeerGroupDetail'];
/** POST /peer-groups の本文 */
export type CreatePeerGroupRequest = Schemas['CreatePeerGroupRequest'];
/** POST /peer-groups/{id}/invitations の本文 */
export type CreateGroupInvitationRequest = Schemas['CreateGroupInvitationRequest'];
/** 誘いの状態 */
export type InvitationStatus = Schemas['InvitationStatus'];
/** ピアグループへの誘い */
export type GroupInvitation = Schemas['GroupInvitation'];
/** お知らせから参照する誘い */
export type InvitationRef = Schemas['InvitationRef'];
/** お知らせの種類 */
export type NotificationKind = Schemas['NotificationKind'];
/** お知らせ（ブラウザの同名の型と重なるが、読み込んだファイルの中ではこちらが優先される） */
export type Notification = Schemas['Notification'];
/** お知らせ: 新しいピアグループ */
export type GroupCreatedNotification = Schemas['GroupCreatedNotification'];
/** お知らせ: 誘い・誘いの結果 */
export type GroupInvitationNotification = Schemas['GroupInvitationNotification'];
/** お知らせ: ピアどうしの申請・その結果 */
export type ConnectionRequestNotification = Schemas['ConnectionRequestNotification'];
/** お知らせ: ピアグループが関わる接続の申請・その結果 */
export type GroupConnectionRequestNotification = Schemas['GroupConnectionRequestNotification'];
/** ピアグループの詳細の返事待ちの誘い（FB2-2） */
export type PendingInvitation = Schemas['PendingInvitation'];
/** 自分とあるピアの間の返事待ちのピアどうしの申請 */
export type PendingRequestToMe = Schemas['PendingRequestToMe'];
/** 申請のメッセージ */
export type RequestMessage = Schemas['RequestMessage'];
/** POST /connection-requests の本文 */
export type CreateConnectionRequestRequest = Schemas['CreateConnectionRequestRequest'];
/** 申請の状態 */
export type ConnectionRequestStatus = Schemas['ConnectionRequestStatus'];
/** ピアどうしのつながりの申請 */
export type ConnectionRequest = Schemas['ConnectionRequest'];
/** お知らせから参照するピアどうしの申請 */
export type ConnectionRequestRef = Schemas['ConnectionRequestRef'];
/** POST /group-connection-requests の本文 */
export type CreateGroupConnectionRequestRequest = Schemas['CreateGroupConnectionRequestRequest'];
/** 接続の端（ピア・ピアグループ） */
export type ConnectionEnd = Schemas['ConnectionEnd'];
/** 接続の申請の今の段階の側の賛否の数（読む人から見た形） */
export type GroupConnectionVotes = Schemas['GroupConnectionVotes'];
/** ピアグループが関わる接続の申請 */
export type GroupConnectionRequest = Schemas['GroupConnectionRequest'];
/** GET /notifications の応答 */
export type NotificationList = Schemas['NotificationList'];
/** POST /notifications/read の本文 */
export type MarkNotificationsReadRequest = Schemas['MarkNotificationsReadRequest'];
/** POST /notifications/read の応答 */
export type UnreadNotificationCount = Schemas['UnreadNotificationCount'];
/** GET /search の応答（相手を探す。Sprint 4。ADR 0011） */
export type SearchResult = Schemas['SearchResult'];
/** 探した結果のピアの候補 */
export type SearchPeerCandidate = Schemas['SearchPeerCandidate'];
/** 探した結果のピアグループの候補 */
export type SearchGroupCandidate = Schemas['SearchGroupCandidate'];
/** 自分とピアグループの間の返事待ちの接続の申請（探した結果のグループの候補の印） */
export type PendingGroupRequestToMe = Schemas['PendingGroupRequestToMe'];

/** API のベースパス（openapi の servers[0].url。T1-2） */
export const API_BASE_PATH = '/api/v1';

/**
 * 全エラーコードの一覧（実行時に使う。T1-2）。
 * 型の enum は生成物にしか無く実行時に参照できないため、ここで値を並べ、下の型の検査で enum と過不足が無いことを保証する
 */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'PEER_NOT_FOUND',
  'PEER_GROUP_NOT_FOUND',
  'INVITATION_NOT_FOUND',
  'INVITE_SELF',
  'ALREADY_GROUP_MEMBER',
  'INVITATION_ALREADY_PENDING',
  'INVITATION_NOT_PENDING',
  'REQUEST_NOT_FOUND',
  'PEER_GROUP_NAME_TAKEN',
  'REQUEST_SELF',
  'CONNECT_OWN_GROUP',
  'ALREADY_CONNECTED',
  'REQUEST_ALREADY_PENDING',
  'REQUEST_NOT_PENDING',
  'ALREADY_VOTED',
  'PENDING_REQUEST_WITH_GROUP',
  'REQUEST_REJECTED',
  'INTERNAL_ERROR',
  'DB_UNAVAILABLE',
] as const satisfies readonly ErrorCode[];

// enum に値が足されたのに ERROR_CODES に足し忘れた場合、ここが型エラーになる
type MissingCodes = Exclude<ErrorCode, (typeof ERROR_CODES)[number]>;
const _noMissingCodes: [MissingCodes] extends [never] ? true : MissingCodes = true;
void _noMissingCodes;

/**
 * コード名で引ける定数（例 ERROR_CODE.PEER_NOT_FOUND）。api・web の実装でコードの文字列を直接書かずに済ませるため（T1-2-03）
 */
export const ERROR_CODE = Object.freeze(Object.fromEntries(ERROR_CODES.map((code) => [code, code]))) as {
  readonly [K in ErrorCode]: K;
};

/** エラーコードごとの固定の文言（openapi の ErrorCode の説明のとおり） */
export const ERROR_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  VALIDATION_ERROR: '入力が正しくありません',
  UNAUTHENTICATED: 'ログインしてください',
  FORBIDDEN: 'この操作を行う権限がありません',
  NOT_FOUND: '指定されたAPIは存在しません',
  PEER_NOT_FOUND: '指定された人が見つかりません',
  PEER_GROUP_NOT_FOUND: '指定されたピアグループが見つかりません',
  INVITATION_NOT_FOUND: '指定された誘いが見つかりません',
  INVITE_SELF: '自分を誘うことはできません',
  ALREADY_GROUP_MEMBER: 'この人はすでにメンバーです',
  INVITATION_ALREADY_PENDING: 'この人はすでに誘われていて、返事を待っています',
  INVITATION_NOT_PENDING: 'この誘いにはすでに返事をしています',
  REQUEST_NOT_FOUND: '指定された申請が見つかりません',
  PEER_GROUP_NAME_TAKEN: '同じ名前のピアグループがあります',
  REQUEST_SELF: '自分自身とはつながれません',
  CONNECT_OWN_GROUP: 'メンバーとそのピアグループはつながれません',
  ALREADY_CONNECTED: 'すでにつながっています',
  REQUEST_ALREADY_PENDING: 'この相手との申請が返事を待っています',
  REQUEST_NOT_PENDING: 'この申請はすでに終わっています',
  ALREADY_VOTED: 'この申請にはすでに賛成または反対をしています',
  PENDING_REQUEST_WITH_GROUP: 'このピアグループとの間に返事待ちの接続の申請があるため、メンバーに加われません',
  REQUEST_REJECTED: 'リクエストを受け付けられません',
  INTERNAL_ERROR: 'サーバーでエラーが発生しました',
  DB_UNAVAILABLE: 'データベースに接続できません',
};

/** コードから { code, message } の本文を作る */
export function apiError(code: ErrorCode): ApiError {
  return { code, message: ERROR_MESSAGES[code] };
}

export { interfaceKeys, interfaceSimilarity, similarity } from './similarity';
