// 「相手を探す」の文言と要求を作る純関数（docs/design/ui/search.md §2・§3・§9）。
// 画面の部品はここで作った文字だけを出し、見えている札・人数と読み上げの文を食い違わせない
import type { Network, SearchGroupCandidate, SearchPeerCandidate, SearchResult } from '@scb/shared';

/** 探す条件（入力欄の値。送った条件も同じ形で持つ） */
export type SearchQuery = { q: string; interfaceIds: readonly string[]; subnet: string };

export const EMPTY_QUERY: SearchQuery = { q: '', interfaceIds: [], subnet: '' };

/** キーワードの上限（コードポイント。API と同じ数え方。search.md §2） */
export const KEYWORD_MAX = 50;

/** 前後の空白（ASCII の空白と全角空白）を除いたコードポイントの数 */
export function keywordLength(q: string): number {
  // 正規表現の \s は全角空白（U+3000）も含む
  return [...q.replace(/^\s+|\s+$/g, '')].length;
}

export function keywordTooLongMessage(length: number): string {
  return `キーワードは${KEYWORD_MAX}文字までにしてください（今は ${length}文字です）。`;
}

/**
 * 要求のクエリ。q は入力のまま（前後の空白・全角空白の扱いは API が行う）、空なら付けない。
 * interfaceId はくり返し、「すべて」（空）なら subnet を付けない
 */
export function toSearchParams(query: SearchQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (query.q !== '') p.append('q', query.q);
  for (const id of query.interfaceIds) p.append('interfaceId', id);
  if (query.subnet !== '') p.append('subnet', query.subnet);
  return p;
}

/** 条件の行（最後に成功した条件。インターフェースは数だけ。search.md §3.1） */
export function conditionLine(query: SearchQuery): string {
  const parts: string[] = [];
  if (query.q.trim() !== '') parts.push(`キーワード「${query.q.trim()}」`);
  if (query.interfaceIds.length > 0) parts.push(`インターフェース ${query.interfaceIds.length}個`);
  if (query.subnet !== '') parts.push(`サブネット「${query.subnet}」`);
  return `条件: ${parts.length === 0 ? 'なし（まだつながっていない全員）' : parts.join('・')}`;
}

/** 利用者が探した時の件数の文 */
export function summaryLine(result: Pick<SearchResult, 'peers' | 'groups'>): string {
  const counts = `ピア ${result.peers.length}人・ピアグループ ${result.groups.length}個`;
  return result.peers.length === 0 && result.groups.length === 0 ? `${counts}でした。` : `${counts}が見つかりました。`;
}

/** 自動の探し直し（search.md §5）で件数が変わった時の文 */
export function refreshedSummaryLine(result: Pick<SearchResult, 'peers' | 'groups'>): string {
  return `探した結果を新しくしました。ピア ${result.peers.length}人・ピアグループ ${result.groups.length}個です。`;
}

/** 件数が同じか（自動の探し直しで読み上げを入れ直すかの判定） */
export function sameCounts(a: Pick<SearchResult, 'peers' | 'groups'>, b: Pick<SearchResult, 'peers' | 'groups'>) {
  return a.peers.length === b.peers.length && a.groups.length === b.groups.length;
}

/** 「あなたから◯次」（detail-pane.md の「つながりの近さ」と同じ言い方） */
export function hopLabel(hop: number | null): string {
  return hop === null ? 'あなたから3次より遠い' : `あなたから${hop}次`;
}

/** 「似ている度 50%」（詳細と同じ丸め方。1/3 → 33%） */
export function similarityLabel(similarity: number): string {
  return `似ている度 ${Math.round(similarity * 100)}%`;
}

/** 札（§3.4）。action は返事ができる札（塗りの札） */
export type Badge = { text: string; action: boolean };

export function peerBadges(c: Pick<SearchPeerCandidate, 'pendingRequest'>): Badge[] {
  if (c.pendingRequest === null) return [];
  return c.pendingRequest.direction === 'outgoing'
    ? [{ text: '申請中', action: false }]
    : [{ text: '申請が届いています', action: true }];
}

/** グループの札。並びは 申請 → 誘い（search.md §3.3） */
export function groupBadges(c: Pick<SearchGroupCandidate, 'pendingRequest' | 'pendingInvitation'>): Badge[] {
  const out: Badge[] = [];
  const r = c.pendingRequest;
  if (r !== null) {
    if (r.direction === 'outgoing') out.push({ text: '申請中', action: false });
    else if (r.stage === 'to') out.push({ text: '申請が届いています', action: true });
    // 相手のグループの中で賛否を集めている途中（まだ届いていない）
    else out.push({ text: 'あなたへの申請を相談中', action: false });
  }
  if (c.pendingInvitation !== null) out.push({ text: '誘われています', action: true });
  return out;
}

/** 所属とサブネット（所属が空ならサブネットだけ） */
export function affiliationLine(c: Pick<SearchPeerCandidate, 'affiliation' | 'subnet'>): string {
  return c.affiliation === '' ? c.subnet : `${c.affiliation}・${c.subnet}`;
}

/** 目的の改行を空白に替える（見た目は2行までで切る。§3.3） */
export function purposeLine(purpose: string): string {
  return purpose.replace(/\r\n|\r|\n/g, ' ');
}

/** 総数が件数より多い時の補足 */
export function totalNote(kind: 'peer' | 'group', shown: number, total: number): string | null {
  if (total <= shown) return null;
  return kind === 'peer'
    ? `似ている順に、先頭の${shown}人を出しています（全部で ${total}人）。条件を足すと絞り込めます。`
    : `似ている順に、先頭の${shown}個を出しています（全部で ${total}個）。条件を足すと絞り込めます。`;
}

/** サブネットで探した時のグループの補足（サブネットはピアグループには無いので「メンバーに」と言う） */
export function subnetNote(subnet: string): string {
  return `サブネット「${subnet}」の人がメンバーにいるピアグループです。`;
}

export function emptyGroupsText(subnet: string): string {
  return subnet === ''
    ? '当てはまるピアグループはありません。'
    : `サブネット「${subnet}」の人がメンバーにいるピアグループはありません。`;
}

export const NOT_IN_GRAPH = '図にいません';

/** グループの行のボタンの名前（名前 → 似ている度 → 人数 → 札 → 図にいません。目的は入れない。§3.3） */
export function groupOptionLabel(c: SearchGroupCandidate, notInGraph: boolean): string {
  return [
    c.name,
    similarityLabel(c.similarity),
    `メンバー ${c.memberCount}人`,
    ...groupBadges(c).map((b) => b.text),
    ...(notInGraph ? [NOT_IN_GRAPH] : []),
  ].join(' ');
}

/**
 * 今画面に出ている図にいない候補の id（search.md §3.5）。図が出ていない時（読み込み中・エラー）は null（判定しない）
 */
export function notInGraph(
  result: Pick<SearchResult, 'peers' | 'groups'>,
  network: Pick<Network, 'nodes' | 'groups'> | null,
): ReadonlySet<string> | null {
  if (network === null) return null;
  const nodes = new Set(network.nodes.map((n) => n.id));
  const groups = new Set(network.groups.map((g) => g.id));
  return new Set([
    ...result.peers.filter((p) => !nodes.has(p.id)).map((p) => p.id),
    ...result.groups.filter((g) => !groups.has(g.id)).map((g) => g.id),
  ]);
}

/** 図の点で候補の印を持つ人の数とグループの数（自分は数えない。凡例。graph.md §9.6） */
export function matchCountsIn(
  result: Pick<SearchResult, 'peers' | 'groups'>,
  network: Pick<Network, 'nodes' | 'groups'>,
  selfId: string,
): { peers: number; groups: number } {
  const nodes = new Set(network.nodes.map((n) => n.id));
  const groups = new Set(network.groups.map((g) => g.id));
  return {
    peers: result.peers.filter((p) => p.id !== selfId && nodes.has(p.id)).length,
    groups: result.groups.filter((g) => groups.has(g.id)).length,
  };
}

/** GET /peers のサブネットから選択肢を作る（重なりを除き文字コード順。ADR 0011 決定 8） */
export function subnetOptions(peers: readonly { subnet: string }[]): string[] {
  return [...new Set(peers.map((p) => p.subnet).filter((s) => s !== ''))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
