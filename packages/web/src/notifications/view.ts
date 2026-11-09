// お知らせの1件を表示用の形に変える純関数（notifications.md §2.2・§8.1〜§8.5・§8.9）。
// 知らない種類（11種以外）もここで扱い、画面の部品では種類で分岐しない（PG-3-24）。
// API の型は種類ごとの形（oneOf）だが、知らない種類では group・actor が無いこともあるので、ゆるい形で読む
import type { ConnectionEnd, ConnectionRequest, GroupConnectionRequest, Notification, PeerSummary } from '@scb/shared';
import { isMyEnd, stageLine, voteLines } from '../connections/view';
import { formatJpDateTime } from '../format/date';

/** 返事の操作の呼び先（§8.4） */
export type NoticeReplyTarget =
  { api: 'invitation'; id: string } | { api: 'request'; id: string } | { api: 'group-request'; id: string };

export type NoticeView = {
  /** 「未読」「返事待ち」の印 */
  badges: string[];
  kindLabel: string;
  time: string;
  text: string;
  /** 「メンバー 3人」。グループの無いお知らせでは出さない */
  sub: string | null;
  /** 返事の操作を出すか（reply が null でないか） */
  actions: boolean;
  /** 返事が要らない時の状態の文（§8.1 の状態の表） */
  status: string | null;
  /** 「「◯◯」を見る」の文言（Sprint 2 の形。viewButtons の先頭のグループと同じ） */
  groupButton: string | null;
  /** 最初に開いて出すか（= actionRequired） */
  initiallyOpen: boolean;
  /** 返事のボタンの文言（返事が要る時だけ） */
  reply: { approve: string; reject: string } | null;
  /** 返事の呼び先と送信中の文言（reply がある時だけ） */
  replyTarget: NoticeReplyTarget | null;
  replyBusy: { approve: string; reject: string } | null;
  /** 返事のボタンの下の注意の文（接続の申請の賛否だけ） */
  replyNote: string | null;
  /** 端ごとの「見る」（申請する側 → 相手。あなたの端には無い） */
  viewButtons: { kind: 'peer' | 'group'; id: string; name: string; label: string }[];
  /**
   * 「見る」で選ぶ動きに加えて図も静かに取り直すか（成立のお知らせだけ。ユーザー決定 2026-10-28、graph.md §8.3）。
   * ほかの人の操作で成立した線は自動では図に出ないので、利用者が「見る」を押した時に詳細と図の食い違いを無くす
   */
  redrawGraph: boolean;
  /** ピアどうしの申請のメッセージ（空なら「（メッセージはありません）」） */
  message: string | null;
  /** 接続の申請の「いま」の文と賛否の行 */
  stage: string | null;
  votes: string[];
};

const UNKNOWN_TEXT = 'この種類のお知らせは、今の画面では表示できません。';

/** 種類の文言（§8.1） */
const KIND_LABEL: Record<string, string> = {
  group_created: '新しいピアグループ',
  group_invitation: '誘い',
  group_invitation_accepted: '誘いの返事',
  group_invitation_declined: '誘いの返事',
  connection_request: 'つながりの申請',
  connection_request_accepted: 'つながりの申請の結果',
  connection_request_declined: 'つながりの申請の結果',
  group_request_proposed: 'グループからの申請',
  group_request_received: '接続の申請',
  group_request_accepted: '接続の申請の結果',
  group_request_declined: '接続の申請の結果',
};

/** 画面で扱うゆるい形（知らない種類では項目が欠ける） */
type LooseNotice = {
  id: string;
  kind: string;
  createdAt: string;
  read: boolean;
  actionRequired?: boolean;
  actor?: PeerSummary;
  group?: { id: string; name: string; memberCount: number };
  invitation?: { id: string; status: string } | null;
  request?: { id: string; status: string; message: string };
  groupRequest?: GroupConnectionRequest;
};

/** 既読にするかを決めるのに使う部分 */
export type NoticeLike = { id: string; kind: string; read: boolean; actionRequired?: boolean };

/** 返事をした誘いの状態の文（グループ名を入れ、フォーカスが移った時にこの文だけで結果が分かるようにする） */
export function invitationStatusText(status: string, groupName: string): string | null {
  if (status === 'accepted') return `「${groupName}」に参加しました`;
  if (status === 'declined') return `「${groupName}」への誘いを辞退しました`;
  return null;
}

/** お知らせの文の中の端の書き方（§8.1。グループは「ピアグループ「…」」） */
export function noticeEndLabel(end: ConnectionEnd, myId: string): string {
  if (isMyEnd(end, myId)) return 'あなた';
  return end.kind === 'peer' ? `${end.peer.name}さん` : `ピアグループ「${end.group.name}」`;
}

function personLabel(p: PeerSummary | undefined, myId: string): string {
  if (!p) return '';
  return p.id === myId ? 'あなた' : `${p.name}さん`;
}

function endShort(end: ConnectionEnd, myId: string): string {
  return end.kind === 'group' ? `「${end.group.name}」` : personLabel(end.peer, myId);
}

function viewButtonOf(end: ConnectionEnd, myId: string): NoticeView['viewButtons'][number] | null {
  if (isMyEnd(end, myId)) return null;
  return end.kind === 'group'
    ? { kind: 'group', id: end.group.id, name: end.group.name, label: `「${end.group.name}」を見る` }
    : { kind: 'peer', id: end.peer.id, name: end.peer.name, label: `${end.peer.name}さんの詳細を見る` };
}

/** 接続の申請の本文（§8.1） */
function groupRequestText(n: LooseNotice, r: GroupConnectionRequest, myId: string): string {
  const from = noticeEndLabel(r.from, myId);
  const to = noticeEndLabel(r.to, myId);
  const actor = personLabel(n.actor, myId);
  switch (n.kind) {
    case 'group_request_proposed':
      return `${actor}が、${from}として、${to}へ接続を申請しました。`;
    case 'group_request_received': {
      if (n.actor?.id === myId) {
        const toShort = endShort(r.to, myId);
        const head = `あなたが${from}として申請した${to}への接続が、${toShort}に届きました。`;
        return n.actionRequired
          ? `${head}あなたは${toShort}のメンバーでもあるので、こちらの側でも賛成か反対かを選んでください。`
          : head;
      }
      if (r.from.kind === 'peer') return `${from}から、${to}へ接続の申請が届きました。`;
      return `${actor}が、${from}として、${to}へ接続を申請しました。`;
    }
    case 'group_request_accepted':
      if (r.to.kind === 'peer') return `${to}が、${from}からの接続の申請を承認しました。接続が成立しました。`;
      return `${from}と${to}の接続が成立しました（最後に ${actor}が賛成）。`;
    default: {
      // group_request_declined
      if (r.stage === 'to' && r.to.kind === 'peer') return `${to}が、${from}からの接続の申請を辞退しました。`;
      const sideEnd = r.stage === 'from' ? r.from : r.to;
      const result = r.stage === 'from' ? '取りやめになりました' : '成立しませんでした';
      return `${from}から${to}への接続の申請は、${endShort(sideEnd, myId)}で反対が半数を超え、${result}（最後に ${actor}が反対）。`;
    }
  }
}

/** 接続の申請の状態の文（§8.1 の状態の表。返事が要る時は出さない） */
function groupRequestStatus(n: LooseNotice, r: GroupConnectionRequest, myId: string): string | null {
  if (r.status === 'accepted') return '接続が成立しました。';
  if (r.status === 'cancelled') return `${personLabel(r.requestedBy, myId)}が申請を取り消しました。`;
  if (r.status === 'declined') {
    if (r.stage === 'from') return `${endShort(r.from, myId)}で反対が半数を超え、取りやめになりました。`;
    if (r.to.kind === 'group') return `「${r.to.group.name}」で反対が半数を超え、成立しませんでした。`;
    return `${personLabel(r.to.peer, myId)}が辞退しました。`;
  }
  if (r.votes.myVote === 'approve') return 'あなたは賛成しました。';
  if (r.votes.myVote === 'reject') return 'あなたは反対しました。';
  if (n.kind === 'group_request_proposed' && r.stage === 'to') {
    return `${endShort(r.from, myId)}で賛成が半数を超え、${endShort(r.to, myId)}に届きました。`;
  }
  return null;
}

/** ピアどうしの申請の状態の文 */
function requestStatus(status: string, actorName: string): string | null {
  if (status === 'accepted') return `${actorName}さんとつながりました。`;
  if (status === 'declined') return `${actorName}さんの申請を辞退しました。`;
  if (status === 'cancelled') return `${actorName}さんが申請を取り消しました。`;
  return null;
}

const INVITATION_REPLY = { approve: '参加する', reject: '辞退する' };
const INVITATION_BUSY = { approve: '参加しています…', reject: '辞退しています…' };
const PEER_REPLY = { approve: '承認する', reject: '辞退する' };
const PEER_BUSY = { approve: '承認しています…', reject: '辞退しています…' };
const VOTE_REPLY = { approve: '賛成する', reject: '反対する' };
const VOTE_BUSY = { approve: '賛成しています…', reject: '反対しています…' };

function emptyView(n: LooseNotice, now: Date): NoticeView {
  const badges: string[] = [];
  if (!n.read) badges.push('未読');
  if (n.actionRequired === true) badges.push('返事待ち');
  return {
    badges,
    kindLabel: 'お知らせ',
    time: formatJpDateTime(n.createdAt, now),
    text: UNKNOWN_TEXT,
    sub: null,
    actions: false,
    status: null,
    groupButton: null,
    initiallyOpen: false,
    reply: null,
    replyTarget: null,
    replyBusy: null,
    replyNote: null,
    viewButtons: [],
    redrawGraph: false,
    message: null,
    stage: null,
    votes: [],
  };
}

/**
 * 表示用の形。myId はログイン中の自分（端・きっかけの人が自分なら「あなた」と書く）。
 * Sprint 2 の呼び方（myId なし）でも動くよう、省略できる
 */
export function noticeView(input: Notification, now: Date, myId = ''): NoticeView {
  const n = input as unknown as LooseNotice;
  const v = emptyView(n, now);
  const label = KIND_LABEL[n.kind];
  const action = n.actionRequired === true;
  if (label === undefined || !n.actor) return v;
  v.kindLabel = label;
  v.initiallyOpen = action;
  const actorName = n.actor.name;

  if (n.kind === 'group_created' || n.kind.startsWith('group_invitation')) {
    if (!n.group) return emptyView(n, now);
    const g = n.group;
    v.sub = `メンバー ${g.memberCount}人`;
    v.groupButton = `「${g.name}」を見る`;
    v.viewButtons = [{ kind: 'group', id: g.id, name: g.name, label: v.groupButton }];
    if (n.kind === 'group_created') v.text = `${actorName}さんが、ピアグループ「${g.name}」を作りました。`;
    else if (n.kind === 'group_invitation') {
      v.text = `${actorName}さんが、あなたをピアグループ「${g.name}」に誘っています。`;
      if (action && n.invitation) {
        v.reply = INVITATION_REPLY;
        v.replyBusy = INVITATION_BUSY;
        v.replyTarget = { api: 'invitation', id: n.invitation.id };
      } else if (n.invitation) {
        v.status = invitationStatusText(n.invitation.status, g.name);
      }
    } else if (n.kind === 'group_invitation_accepted') {
      v.text = `${actorName}さんが、ピアグループ「${g.name}」への誘いを受けて、メンバーになりました。`;
    } else {
      v.text = `${actorName}さんが、ピアグループ「${g.name}」への誘いを辞退しました。`;
    }
  } else if (n.kind.startsWith('connection_request')) {
    if (!n.request) return emptyView(n, now);
    const r = n.request;
    v.viewButtons = [{ kind: 'peer', id: n.actor.id, name: actorName, label: `${actorName}さんの詳細を見る` }];
    if (n.kind === 'connection_request') {
      v.text = `${actorName}さんから、つながりの申請が届きました。`;
      v.message = r.message === '' ? '（メッセージはありません）' : r.message;
      if (action) {
        v.reply = PEER_REPLY;
        v.replyBusy = PEER_BUSY;
        v.replyTarget = { api: 'request', id: r.id };
      } else {
        v.status = requestStatus(r.status, actorName);
      }
    } else if (n.kind === 'connection_request_accepted') {
      v.text = `${actorName}さんが、あなたのつながりの申請を承認しました。つながりました。`;
    } else {
      v.text = `${actorName}さんが、あなたのつながりの申請を辞退しました。`;
    }
  } else {
    if (!n.groupRequest) return emptyView(n, now);
    const r = n.groupRequest;
    v.text = groupRequestText(n, r, myId);
    v.viewButtons = [viewButtonOf(r.from, myId), viewButtonOf(r.to, myId)].filter(
      (b): b is NoticeView['viewButtons'][number] => b !== null,
    );
    v.groupButton = v.viewButtons.find((b) => b.kind === 'group')?.label ?? null;
    const asking = n.kind === 'group_request_proposed' || n.kind === 'group_request_received';
    // 賛否の行はどの種類でも同じ関数で作る。決まった後は「決まった時: 賛成 3・反対 0」を見出しの下に続ける（notifications.md §9.1）。
    // あなたの賛否は状態の文（.notice__status）で1回だけ伝える（notifications.md §8.1）
    v.votes = voteLines(r, myId, { withMyVote: false });
    if (asking) {
      v.message = r.message === '' ? null : r.message;
      if (r.status === 'pending') v.stage = stageLine(r, myId);
      if (action) {
        const sideEnd = r.votes.side === 'from' ? r.from : r.to;
        const peerSide = sideEnd.kind === 'peer';
        v.reply = peerSide ? PEER_REPLY : VOTE_REPLY;
        v.replyBusy = peerSide ? PEER_BUSY : VOTE_BUSY;
        v.replyNote = peerSide ? '承認・辞退は、後から変えられません。' : '賛成・反対は、後から変えられません。';
        v.replyTarget = { api: 'group-request', id: r.id };
      } else {
        v.status = groupRequestStatus(n, r, myId);
      }
    }
  }
  v.actions = v.reply !== null;
  v.redrawGraph = n.kind === 'connection_request_accepted' || n.kind === 'group_request_accepted';
  return v;
}

/** 開いた時に既読の要求を出すか（§8.3。未読・返事が要らない・応答待ちでない） */
export function shouldMarkReadOnOpen(n: NoticeLike, pending: ReadonlySet<string>): boolean {
  return !n.read && n.actionRequired !== true && !pending.has(n.id);
}

/** 返事の応答で替えたお知らせ（§8.4。元のお知らせは変えない） */
export function applyReply<T extends Notification>(n: T, res: ConnectionRequest | GroupConnectionRequest): T {
  const loose = n as unknown as LooseNotice;
  const next: LooseNotice = { ...loose, actionRequired: false, read: true };
  if ('votes' in res) next.groupRequest = res;
  else if (loose.request) next.request = { ...loose.request, status: res.status };
  return next as unknown as T;
}

/**
 * 一覧を出している時の取り直しの比べ方（§8.5）。
 * (a) 表示中に無い id がある、(b) 表示中で返事待ち・送信中でない項目が、取り直しで返事待ちでない
 */
export function hasFreshNotices(
  shown: readonly NoticeLike[],
  fetched: readonly NoticeLike[],
  sending: ReadonlySet<string>,
): boolean {
  const shownById = new Map(shown.map((n) => [n.id, n]));
  for (const f of fetched) {
    const s = shownById.get(f.id);
    if (!s) return true;
    if (s.actionRequired === true && f.actionRequired !== true && !sending.has(f.id)) return true;
  }
  return false;
}
