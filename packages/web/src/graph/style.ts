// Cytoscape.js のスタイル（docs/design/ui/graph-style.md §5〜§7）。
// 値は GRAPH_TOKENS だけから作り、生の色コード・大きさを書かない（種類を表す値と z-index は除く）。
// 縮尺で変わる値（円・線・輪の大きさ、重なり順）は要素のデータに入れるので、スタイルは縮尺によらない。
// 後に書いた規則が勝つので、並びは §7 の表のとおりにする（選択中の二重枠は色の規則より後）
import type { GraphTokens } from './tokens';

/** 名前を隠すクラス（graph/labels.ts が付け外しする。graph-style.md §6.1） */
export const LABEL_HIDDEN_CLASS = 'label-hidden';

export type GraphStyleRule = { selector: string; style: Record<string, string | number | readonly number[]> };

export function buildGraphStyle(t: GraphTokens): GraphStyleRule[] {
  return [
    {
      selector: 'node',
      style: {
        width: 'data(size)',
        height: 'data(size)',
        'background-color': t.colorDepth1,
        'border-width': 0,
        label: 'data(label)',
        color: t.colorNodeLabel,
        'font-size': t.labelSize,
        'font-family': t.fontFamily,
        'text-valign': 'bottom',
        'text-halign': 'center',
        'text-margin-y': t.labelGap,
        'text-background-color': t.colorLabelBg,
        'text-background-opacity': 1,
        'text-background-padding': t.labelPad,
        'text-background-shape': 'roundrectangle',
        'text-wrap': 'ellipsis',
        'text-max-width': t.labelMaxWidth,
        // min-zoomed-font-size は使わない。Cytoscape.js は画素比で境目を 2 のべき乗に丸めるため、
        // 画素比 2 以上の端末で最初から2次・3次の名前が出てしまう（サイクル1 不具合1）
        'z-index': 20,
        'z-index-compare': 'manual',
      },
    },
    { selector: 'node[hop = 2]', style: { 'background-color': t.colorDepth2 } },
    {
      selector: 'node[hop = 3]',
      style: {
        'background-color': t.colorDepth3,
        'border-width': t.depth3Border,
        'border-color': t.colorDepth3Border,
      },
    },
    // 上にいる人ほど手前に描く。名前はノードの下に出るので、名前にかかるのは下にいる人の円だけになり、
    // 下の人より後に描けば名前が円に隠れない（輪ごとの固定の順では2次と3次の上下両側を解決できない。不具合2）
    { selector: 'node[z]', style: { 'z-index': 'data(z)' } },
    {
      selector: 'node[?isCenter]',
      style: { 'background-color': t.colorCenter, 'border-width': 0, 'font-weight': 'bold' },
    },
    // 自分の塗りと2次の塗りは明るさがほぼ同じなので、濃い枠（形）でも見分けられるようにする
    {
      selector: 'node[?isSelf]',
      style: {
        'background-color': t.colorSelf,
        'border-width': t.selfBorder,
        'border-color': t.colorSelfBorder,
      },
    },
    // ピアグループ（7a）。点の塗りに新しい色相を足さず、形（角の丸い四角）と濃い枠で人と見分ける（§7・README C3-2 (4)）。
    // グループは hop・isSelf・isCenter を持たないので、それらの規則には当たらない
    {
      selector: 'node[?isGroup]',
      style: {
        shape: 'round-rectangle',
        'background-color': t.colorGroup,
        'border-width': t.groupBorder,
        'border-style': 'solid',
        'border-color': t.colorGroupBorder,
      },
    },
    {
      selector: 'edge',
      style: {
        width: 'data(width)',
        'line-color': t.colorEdge,
        'curve-style': 'straight',
        'z-index': 10,
        'z-index-compare': 'manual',
      },
    },
    // 所属の線（8a）。つながりの線（実線）と形で見分けるため点線にし、つながりの線より下に描く
    {
      selector: 'edge[?isMembership]',
      style: {
        'line-style': 'dashed',
        'line-dash-pattern': [t.membershipDash, t.membershipGap],
        'line-color': t.colorMembership,
        'z-index': 5,
      },
    },
    {
      selector: 'node.ring-guide',
      style: {
        // 人が並ぶ楕円と同じ形にする（横の縮尺と縦の縮尺が違うため、幅と高さを別に持つ）
        width: 'data(w)',
        height: 'data(h)',
        'background-opacity': 0,
        'border-width': t.ringGuideWidth,
        'border-style': 'dashed',
        'border-color': t.colorRingGuide,
        label: '',
        events: 'no',
        'z-index': 0,
      },
    },
    // 名前の出し分け（§6.1）。名前の文字と白の背景を両方消す
    { selector: `node.${LABEL_HIDDEN_CLASS}`, style: { label: '' } },
    // 選択中は白の内側の枠＋濃い外側の枠。どの塗りの色でも選択が分かる（§5）。
    // 隠すクラスより後に置き、選択中の人は縮小しても名前を出す。z-index は人の z（620〜1380）より上
    {
      selector: 'node.is-selected',
      style: {
        'border-width': t.selectedBorder,
        'border-color': t.colorSelectedInner,
        'outline-width': t.selectedOutline,
        'outline-color': t.colorSelectedOuter,
        'outline-offset': 0,
        'font-weight': 'bold',
        label: 'data(label)',
        'z-index': 2000,
      },
    },
  ];
}
