// グラフのペインに出す文言を決める純関数（graph.md §2・§6・§7）。
// matchMedia などの画面の状態は読まず、引数だけで決める（テストしやすくするため）
import type { Network, NetworkNode } from '@scb/shared';

/** 中心の人。名前は network の応答より先に分かっている（自分、または詳細で中心にした人） */
export type Center = { id: string; name: string };

/** グラフの読み込みの状態のうち、文言の出し分けに要る部分 */
export type GraphPhase = 'loading' | 'ok' | 'error';

export type PaneLayout = 'pc' | 'mobile';

/** 基準の人の呼び方（「あなた」または「佐藤 花子さん」） */
function whoOf(center: Center, selfId: string): string {
  return center.id === selfId ? 'あなた' : `${center.name}さん`;
}

/** hop 1〜3 の人数（中心は数えない）。中心から何次かで数える（詳細の「あなたから◯次」とは別の値） */
export function countByHop(nodes: readonly Pick<NetworkNode, 'hop'>[]): { 1: number; 2: number; 3: number; total: number } {
  const c = { 1: 0, 2: 0, 3: 0, total: 0 };
  for (const n of nodes) {
    if (n.hop === 1 || n.hop === 2 || n.hop === 3) {
      c[n.hop] += 1;
      c.total += 1;
    }
  }
  return c;
}

export function summaryTitle(center: Center, selfId: string): string {
  return `${whoOf(center, selfId)}から見た人数`;
}

export function canvasLabel(center: Center, selfId: string): string {
  const who = center.id === selfId ? `あなた（${center.name}）` : `${center.name}さん`;
  return `つながりの図。中心は${who}。図の人は下の一覧からも選べます。`;
}

/** 線が1本も無い（中心だけ）の図か */
export function isEmptyNetwork(network: Network): boolean {
  return network.edges.length === 0 && network.nodes.length <= 1;
}

/** 空の図の見える文言（S1-2-27。エラーの見た目にしない） */
export function emptyMessage(center: Center, selfId: string): string {
  return center.id === selfId ? 'あなたには、まだつながりがありません' : `${center.name}さんには、まだつながりがありません`;
}

/** 中心を切り替えた後の読み上げ文（初回の表示では出さない） */
export function switchedMessage(center: Center, selfId: string): string {
  return `${whoOf(center, selfId)}を中心にした図を表示しました`;
}

/**
 * 選択中の行（graph.md §2.4）。「今の図には入っていません」は network が成功した時だけ判定する
 * （読み込み中・エラーでは図が読めていないだけで、図に入っていないとは限らないため）
 */
export function selectionLine(
  phase: GraphPhase,
  nodes: readonly Pick<NetworkNode, 'id'>[],
  selected: { id: string; name: string } | null,
  layout: PaneLayout,
  selfId: string,
): string {
  if (selected === null) return '';
  // 自分を「山田 太郎さん」と呼ばない。同名の別人と取り違えないよう名前ではなく id で判定する
  const who = selected.id === selfId ? `あなた（${selected.name}）` : `${selected.name}さん`;
  if (phase === 'ok' && !nodes.some((n) => n.id === selected.id)) {
    const where = layout === 'pc' ? '右' : '下';
    return `${who}は今の図には入っていません（詳細は${where}に出ています）`;
  }
  return `${who}を選んでいます`;
}

/** 凡例の項目（graph.md §2.5）。「あなた」の2つの項目は network が成功した時だけ出し分ける */
export function legendItems(
  phase: GraphPhase,
  nodes: readonly Pick<NetworkNode, 'id'>[],
  centerId: string,
  selfId: string,
): { key: string; text: string }[] {
  const items = [
    { key: 'ring', text: '輪: 中心の人に近い順に 1次・2次・3次（1次＝直接のつながり）' },
    { key: 'size', text: '円の大きさ: 直接のつながりの多さ' },
    { key: 'edge', text: '線の太さ: 似ている度の高さ' },
  ];
  const centerIsSelf = centerId === selfId;
  if (centerIsSelf) {
    items.push({ key: 'self', text: '濃い枠のオレンジの円: あなた' });
  } else if (phase === 'ok') {
    const selfInGraph = nodes.some((n) => n.id === selfId);
    items.push(
      selfInGraph
        ? { key: 'self', text: '濃い枠のオレンジの円: あなた' }
        : { key: 'self-out', text: 'あなたはこの図に入っていません' },
    );
  }
  if (!centerIsSelf) items.push({ key: 'center', text: '真ん中の濃い灰色の円: 中心の人' });
  return items;
}

/** 一覧の段の見出し（graph.md §2.6 の表） */
export function hopHeading(hop: 1 | 2 | 3, count: number, center: Center, selfId: string): string {
  const base = center.id === selfId ? '' : `${center.name}さんから・`;
  return `${hop}次（${base}${count === 0 ? 'いません' : `${count}人`}）`;
}
