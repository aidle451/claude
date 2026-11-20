// グラフのペインに出す文言を決める純関数（graph.md §2・§6・§7）。
// matchMedia などの画面の状態は読まず、引数だけで決める（テストしやすくするため）
import type { Network, NetworkNode } from '@scb/shared';
import type { GraphView } from './view-layout';

/** 中心の人。名前は network の応答より先に分かっている（自分、または詳細で中心にした人） */
export type Center = { id: string; name: string };

/**
 * グラフの読み込みの状態のうち、文言の出し分けに要る部分。
 * refreshing は図の静かな取り直しの間（graph.md §4.2）。古い図は見えているが、図にいるかどうかは「分からない」扱いにする
 */
export type GraphPhase = 'loading' | 'ok' | 'error' | 'refreshing';

/** 選んでいるもの（人またはピアグループ。detail-pane.md §8 の Selection） */
export type SelectedItem = { kind?: 'peer' | 'group'; id: string; name: string };

export type PaneLayout = 'pc' | 'mobile';

/** 基準の人の呼び方（「あなた」または「佐藤 花子さん」） */
function whoOf(center: Center, selfId: string): string {
  return center.id === selfId ? 'あなた' : `${center.name}さん`;
}

/** hop 1〜3 の人数（中心は数えない）。中心から何次かで数える（詳細の「あなたから◯次」とは別の値） */
export function countByHop(nodes: readonly Pick<NetworkNode, 'hop'>[]): {
  1: number;
  2: number;
  3: number;
  total: number;
} {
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

/**
 * キャンバスの読み上げ名。図にピアグループがいる時だけ最後の文を替える（graph.md §2.3）。
 * スマホでは一覧が下のタブ「探す・一覧」にあるので、その言い方にする（graph.md §10.5・mobile.md §4.1）
 */
export function canvasLabel(
  center: Center,
  selfId: string,
  groupCount = 0,
  withMatch = false,
  layout: PaneLayout = 'pc',
  /** 図の表示。ネットワーク表示の時だけ先頭の文を替える（graph.md §11.5） */
  view: GraphView = 'concentric',
): string {
  const who = center.id === selfId ? `あなた（${center.name}）` : `${center.name}さん`;
  // 一覧は PC では左・スマホでは図の上にあり、PC では左をたたむこともあるので、向きの言葉を使わず、
  // 読み上げの順の「この図より前」と、たたんでも残る領域の名前「探す・一覧」と一覧の名前で言う（graph.md §2.3）
  const [shown, summary] =
    groupCount > 0
      ? [`図の人とピアグループ（${groupCount}個）`, '図の人とピアグループを一覧で選ぶ']
      : ['図の人', '図の人を一覧で選ぶ'];
  // 探した結果がある時だけ候補の見せ方を足す（数は凡例と一覧で読める。graph.md §9.6）
  const matchNote = withMatch ? '探した候補は黄色の輪で示しています。' : '';
  const where = layout === 'pc' ? 'この図より前の「探す・一覧」' : '下のタブの「探す・一覧」';
  const head =
    view === 'network'
      ? 'つながりの図（ネットワーク表示。似ている度の高い人ほど近くに置いています）。'
      : 'つながりの図。';
  return `${head}中心は${who}。${shown}は、${where}にある「${summary}」からも選べます。${matchNote}`;
}

/**
 * 凡例の探した候補の項目（graph-style.md §12.4・graph.md §9.6）。図にいる候補の人とグループの数で、0 の方は書かない
 */
export function matchLegendText(peers: number, groups: number): string {
  if (peers === 0 && groups === 0) return '探した候補は、今の図にはいません';
  const parts = [peers > 0 ? `${peers}人` : '', groups > 0 ? `${groups}個` : ''].filter((p) => p !== '');
  return `黄色の輪: 探した候補（図に ${parts.join('・')}）`;
}

/** 線が1本も無い（中心だけ）の図か */
export function isEmptyNetwork(network: Pick<Network, 'edges' | 'nodes'>): boolean {
  return network.edges.length === 0 && network.nodes.length <= 1;
}

/** 空の図の見える文言（S1-2-27。エラーの見た目にしない） */
export function emptyMessage(center: Center, selfId: string): string {
  return center.id === selfId
    ? 'あなたには、まだつながりがありません'
    : `${center.name}さんには、まだつながりがありません`;
}

/** 中心を切り替えた後の読み上げ文（初回の表示では出さない） */
export function switchedMessage(center: Center, selfId: string): string {
  return `${whoOf(center, selfId)}を中心にした図を表示しました`;
}

/** 選択中の行の補い（Sprint 2）。groups は図のピアグループ、showWhere は詳細のペインが選んでいるものの詳細を出しているか */
export type SelectionLineExtra = { groups?: readonly { id: string }[]; showWhere?: boolean };

/**
 * 選択中の行（graph.md §2.4）。「今の図には入っていません」は network が成功した時だけ判定する
 * （読み込み中・エラー・静かな取り直しの間では図が読めていないだけで、図に入っていないとは限らないため）
 */
export function selectionLine(
  phase: GraphPhase,
  nodes: readonly Pick<NetworkNode, 'id'>[],
  selected: SelectedItem | null,
  layout: PaneLayout,
  selfId: string,
  extra: SelectionLineExtra = {},
): string {
  if (selected === null) return '';
  const isGroup = selected.kind === 'group';
  // 自分を「山田 太郎さん」と呼ばない。同名の別人と取り違えないよう名前ではなく id で判定する
  const who = isGroup
    ? `ピアグループ「${selected.name}」`
    : selected.id === selfId
      ? `あなた（${selected.name}）`
      : `${selected.name}さん`;
  const inGraph = isGroup
    ? (extra.groups ?? []).some((g) => g.id === selected.id)
    : nodes.some((n) => n.id === selected.id);
  if (phase === 'ok' && !inGraph) {
    // 「（詳細は右に出ています）」は、詳細のペインが選んでいるものの詳細を出している時だけ付ける（graph.md §2.4）
    if (extra.showWhere === false) return `${who}は今の図には入っていません`;
    const where = layout === 'pc' ? '右' : '下';
    return `${who}は今の図には入っていません（詳細は${where}に出ています）`;
  }
  return `${who}を選んでいます`;
}

/** 凡例の項目。altText は今の表示でない方の文（表示で替わる項目だけ。同じ升に重ねて置き、読み上げから外す。graph.md §11.3） */
export type LegendItem = { key: string; text: string; altText?: string };

/** 表示で替わる凡例の文（graph.md §11.3 の表） */
const VIEW_LEGEND = {
  ring: {
    concentric: '輪: 中心の人に近い順に 1次・2次・3次（1次＝直接のつながり）',
    network: '近さ: 似ている度の高い人ほど近く・色: 濃い順に1次〜3次',
  },
  // 3周目の内側のメンバーの近くに置くので「置き場所は近さを表しません」は合わない（graph-style.md §14.6。FB2-7）
  'group-note': {
    concentric: '四角は輪には数えません（メンバーの近くに置きます）',
    network: '四角も、似ている人やメンバーの近くに置きます',
  },
} as const;

/** 表示で替わる項目の今の文ともう一方の文 */
function viewItem(key: keyof typeof VIEW_LEGEND, view: GraphView): LegendItem {
  const texts = VIEW_LEGEND[key];
  return { key, text: texts[view], altText: texts[view === 'network' ? 'concentric' : 'network'] };
}

/**
 * 凡例の項目（graph.md §2.5）。「あなた」の2つの項目は network が成功した時だけ出し分ける。
 * ピアグループの2項目は、成功した図に groups が1つ以上ある時だけ足す（groupCount。並びは §2.5 のとおり）。
 * 静かな取り直しの間は、見えている図の説明として今の図のまま出す
 */
export function legendItems(
  phase: GraphPhase,
  nodes: readonly Pick<NetworkNode, 'id'>[],
  centerId: string,
  selfId: string,
  groupCount = 0,
  /** 図の接続の線の数（groupConnections と groupGroupConnections の合計。Sprint 3） */
  connectionCount = 0,
  /** 探した候補の項目の文（matchLegendText。探した結果が無い時は null。graph.md §9.6） */
  matchText: string | null = null,
  /** 図の表示（最初の項目とピアグループの補足の文が替わる。graph.md §11.3） */
  view: GraphView = 'concentric',
): LegendItem[] {
  const shown = phase === 'ok' || phase === 'refreshing';
  const withGroups = shown && groupCount > 0;
  const items: LegendItem[] = [
    viewItem('ring', view),
    // 多さに接続も数え、四角も多さで描くので「円・四角の」とする（graph.md §8.1。ユーザー決定 2026-10-28）
    { key: 'size', text: '円・四角の大きさ: つながりの多さ' },
  ];
  if (withGroups) {
    // 補足は PC・スマホとも項目として出し、PC では CSS で隠す（PC は一覧に同じ説明がある。graph.md §2.5）
    items.push({ key: 'group', text: '四角: ピアグループ' }, viewItem('group-note', view));
  }
  items.push({ key: 'edge', text: '線の太さ: 似ている度の高さ' });
  const centerIsSelf = centerId === selfId;
  if (centerIsSelf) {
    items.push({ key: 'self', text: '濃い枠のオレンジの円: あなた' });
  } else if (shown) {
    const selfInGraph = nodes.some((n) => n.id === selfId);
    items.push(
      selfInGraph
        ? { key: 'self', text: '濃い枠のオレンジの円: あなた' }
        : { key: 'self-out', text: 'あなたはこの図に入っていません' },
    );
  }
  if (!centerIsSelf) items.push({ key: 'center', text: '真ん中の濃い灰色の円: 中心の人' });
  // 読み込み中（中心の切り替え）・図のエラーの時は出さない。静かな取り直しの間は前の図の文のまま（graph.md §9.6）
  if (shown && matchText !== null) items.push({ key: 'match', text: matchText });
  if (withGroups) items.push({ key: 'membership', text: '点線: メンバー' });
  if (shown && connectionCount > 0) items.push({ key: 'group-connection', text: '四角への実線: 接続' });
  return items;
}

/** 図の一覧の <summary>（graph.md §2.6・§2.6.1）。ピアグループがいる時だけ文言を替える */
export function peopleSummary(phase: GraphPhase, personCount: number, groupCount: number): string {
  if (phase === 'loading') return '図の人を一覧で選ぶ（読み込み中…）';
  if (phase === 'error') return '図の人を一覧で選ぶ';
  if (groupCount > 0) return `図の人とピアグループを一覧で選ぶ（${personCount}人・ピアグループ ${groupCount}個）`;
  return `図の人を一覧で選ぶ（${personCount}人）`;
}

/** 一覧の段の見出し（graph.md §2.6 の表） */
export function hopHeading(hop: 1 | 2 | 3, count: number, center: Center, selfId: string): string {
  const base = center.id === selfId ? '' : `${center.name}さんから・`;
  return `${hop}次（${base}${count === 0 ? 'いません' : `${count}人`}）`;
}
