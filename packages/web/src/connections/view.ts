// つながる（申請・取り消し・承認・賛否）の表示用の純関数（connections.md §2.1・§3.1・§4.1・§5・§6.1・§9）。
// 画面の部品では分岐を持たず、文言と状態はここで決める（お知らせ・グループの詳細・申請の結果の文で同じ文を使うため）
import type { ConnectionEnd, GroupConnectionRequest, PeerGroupSummary, PendingRequestToMe } from '@scb/shared';

/** ピアの詳細の「つながる」の欄の状態（§2.1） */
export type PeerConnectState = 'self' | 'connected' | 'can-request' | 'outgoing' | 'incoming';

export function peerConnectState(
  detail: { id: string; relationToMe: { hop: number | null; pendingRequest: PendingRequestToMe | null } },
  myId: string,
): PeerConnectState {
  const rel = detail.relationToMe;
  if (detail.id === myId || rel.hop === 0) return 'self';
  if (rel.hop === 1) return 'connected';
  if (rel.pendingRequest) return rel.pendingRequest.direction;
  return 'can-request';
}

/** ピアグループの詳細の「つながる」の欄の状態（§3.1） */
export type GroupConnectState = 'member' | 'connected' | 'outgoing' | 'incoming' | 'not-yet' | 'can-request';

export function isMyEnd(end: ConnectionEnd, myId: string): boolean {
  return end.kind === 'peer' && end.peer.id === myId;
}

/**
 * 自分というピアが端の申請か（申請した・自分あて）。成功の後に探し直すかの判定に使う（search.md §5）。
 * グループのメンバーとしての賛否・ピアグループとしての申請は自分というピアとの関係ではないので false
 */
export function involvesMeAsPeer(request: { from: ConnectionEnd; to: ConnectionEnd }, myId: string): boolean {
  return isMyEnd(request.from, myId) || isMyEnd(request.to, myId);
}

/** 端の id（ピアでもグループでも） */
export function endId(end: ConnectionEnd): string {
  return end.kind === 'peer' ? end.peer.id : end.group.id;
}

/** 返事待ちのうち、片方の端があなたのもの（2者の間の返事待ちは最大1件） */
export function requestWithMe(
  requests: readonly GroupConnectionRequest[],
  myId: string,
): GroupConnectionRequest | undefined {
  return requests.find((r) => r.status === 'pending' && (isMyEnd(r.from, myId) || isMyEnd(r.to, myId)));
}

export function groupConnectState(
  detail: {
    relationToMe: { isMember: boolean; connected: boolean };
    connectionRequests: readonly GroupConnectionRequest[];
  },
  myId: string,
): GroupConnectState {
  if (detail.relationToMe.isMember) return 'member';
  if (detail.relationToMe.connected) return 'connected';
  const mine = requestWithMe(detail.connectionRequests, myId);
  if (!mine) return 'can-request';
  if (isMyEnd(mine.from, myId)) return 'outgoing';
  return mine.stage === 'to' ? 'incoming' : 'not-yet';
}

/** 「ピアグループとして申請する」の相手（§4.1） */
export type GroupAsTarget =
  | { kind: 'peer'; id: string; groups: readonly PeerGroupSummary[] }
  | { kind: 'group'; id: string; connectionRequests: readonly GroupConnectionRequest[] };

/** 選べるグループと、相手との返事待ちの申請があるので除いたグループ（§4.2 の文を作るため） */
export function groupAsOptions(
  myGroups: readonly PeerGroupSummary[],
  target: GroupAsTarget,
): { options: PeerGroupSummary[]; pendingWith: PeerGroupSummary[] } {
  if (target.kind === 'peer') {
    const theirs = new Set(target.groups.map((g) => g.id));
    return { options: myGroups.filter((g) => !theirs.has(g.id)), pendingWith: [] };
  }
  const pendingIds = new Set<string>();
  for (const r of target.connectionRequests) {
    if (r.status !== 'pending') continue;
    const ends = [endId(r.from), endId(r.to)];
    if (!ends.includes(target.id)) continue;
    for (const id of ends) if (id !== target.id) pendingIds.add(id);
  }
  const options: PeerGroupSummary[] = [];
  const pendingWith: PeerGroupSummary[] = [];
  for (const g of myGroups) {
    if (g.id === target.id) continue;
    if (pendingIds.has(g.id)) pendingWith.push(g);
    else options.push(g);
  }
  return { options, pendingWith };
}

/** 端の書き方（§6.1。詳細の中なので「ピアグループ」は付けない） */
export function endLabel(end: ConnectionEnd, myId: string): string {
  if (isMyEnd(end, myId)) return 'あなた';
  return end.kind === 'peer' ? `${end.peer.name}さん` : end.group.name;
}

/** 文の中に置く端（グループは「」で囲む） */
function endInSentence(end: ConnectionEnd, myId: string): string {
  return end.kind === 'group' ? `「${end.group.name}」` : endLabel(end, myId);
}

/** 「{申請する側} → {相手}」の見出し（§6.1） */
export function requestTitle(request: GroupConnectionRequest, myId: string): { from: string; to: string } {
  return { from: endLabel(request.from, myId), to: endLabel(request.to, myId) };
}

/** 「いま: …」の文（§6.1） */
export function stageLine(request: GroupConnectionRequest, myId: string): string {
  if (request.stage === 'from') {
    return `いま: ${endInSentence(request.from, myId)}で賛否を集めています（まだ${endInSentence(request.to, myId)}には届いていません）`;
  }
  if (request.to.kind === 'group') return `いま: 「${request.to.group.name}」で賛否を集めています`;
  return `いま: ${endLabel(request.to, myId)}の返事を待っています`;
}

/** 決まるのに要る人数（申請の前の説明の文でだけ使う。§9） */
export function needToDecide(memberCount: number): number {
  return Math.floor(memberCount / 2) + 1;
}

/**
 * 賛否の数の行（§5。返事のボタンとその下の注意の文は含めない）。
 * 「あなたの賛否」の行はグループの詳細の「接続の申請」でだけ出す（connections.md §5）。
 * お知らせは状態の文で、送った後の結果の文は文の形で伝えるので、withMyVote: false で除く
 */
export function voteLines(
  request: GroupConnectionRequest,
  myId: string,
  options: { withMyVote?: boolean } = {},
): string[] {
  const out: string[] = [];
  const v = request.votes;
  const side = v.side === 'from' ? request.from : request.to;
  const pending = request.status === 'pending';
  if (!pending) {
    // 終わった申請（notifications.md §9.1。FB3-3）: 側がグループで決まった時だけ、決まった時の賛否の数を見出しの下に出す。
    // 人数（memberCount・majority）は読んだ時点の値で、決まった後に加わった人で増えるので出さない（B13）。
    // 取り消し（cancelled）はまだ決まっていないので数が無く、側がピアなら状態の文で分かるので、どちらも何も出さない
    if (side.kind !== 'group' || request.status === 'cancelled') return out;
    out.push(`「${side.group.name}」のメンバーの賛否`, `決まった時: 賛成 ${v.approvals}・反対 ${v.rejections}`);
    return out;
  }
  if (side.kind === 'group') {
    out.push(`「${side.group.name}」のメンバーの賛否`);
    out.push(`賛成 ${v.approvals}・反対 ${v.rejections}（メンバー ${v.memberCount}人）`);
    out.push(...needLines(request, myId));
  } else if (!isMyEnd(side, myId)) {
    out.push(`${side.peer.name}さんの返事を待っています。`);
  }
  if (options.withMyVote === false) return out;
  if (v.myVote === 'approve') out.push('あなたは賛成しました。');
  if (v.myVote === 'reject') out.push('あなたは反対しました。');
  return out;
}

/** 要る人数・決まらない・ちょうど半数の行（§5） */
function needLines(request: GroupConnectionRequest, myId: string): string[] {
  const v = request.votes;
  const fromStage = v.side === 'from';
  const left = v.memberCount - v.approvals - v.rejections;
  if (left <= 0) {
    const out = ['全員が賛否を済ませましたが、賛成・反対のどちらも半数を超えなかったため、今は決まりません。'];
    if (request.requestedBy.id === myId) out.push('取り消して、申請し直せます。');
    return out;
  }
  const out: string[] = [];
  const approveLeft = v.majority - v.approvals;
  const rejectLeft = v.majority - v.rejections;
  let line: string;
  if (approveLeft > left) {
    line = fromStage
      ? '今のメンバーでは、賛成で相手に届くことはありません。'
      : '今のメンバーでは、賛成で成立することはありません。';
  } else {
    line = fromStage
      ? `${v.majority}人が賛成すると相手に届きます（あと ${approveLeft}人）。`
      : `${v.majority}人が賛成すると成立します（あと ${approveLeft}人）。`;
  }
  if (rejectLeft <= left) {
    line += fromStage ? `${v.majority}人が反対すると取りやめになります。` : `${v.majority}人が反対すると成立しません。`;
  }
  out.push(line);
  if (v.approvals * 2 === v.memberCount) {
    out.push(fromStage ? '半数の賛成では相手に届きません。' : '半数の賛成では成立しません。');
  } else if (v.rejections * 2 === v.memberCount) {
    out.push(fromStage ? '半数の反対では取りやめになりません。' : '半数の反対では不成立になりません。');
  }
  return out;
}
