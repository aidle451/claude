// Cytoscape.js のスタイル（docs/design/ui/graph-style.md §5〜§7）。
// 値は GRAPH_TOKENS だけから作り、生の色コード・大きさを書かない（種類を表す値と z-index は除く）。
// 縮尺で変わる値（円・線・輪の大きさ、重なり順）は要素のデータに入れるので、スタイルは縮尺によらない。
// 後に書いた規則が勝つので、並びは §7 の表のとおりにする（選択中の二重枠は色の規則より後）
import type { GraphTokens } from './tokens';

/** 名前を隠すクラス（graph/labels.ts が付け外しする。graph-style.md §13.5） */
export const LABEL_HIDDEN_CLASS = 'label-hidden';
/** 名前を点の上に出すクラス（graph/labels.ts が付け外しする。graph-style.md §13.6 の 10a） */
export const LABEL_ABOVE_CLASS = 'label-above';

/** 線の太さを、もとの太さ（data の width）に足して求める関数（注目の線。data に項目を足さないため） */
type EdgeWidthFn = (edge: { data: (name: string) => unknown }) => number;

/**
 * 拡大率で割った値を返す関数（graph-style.md §13.2。名前を画面でいつも同じ大きさにする）。
 * Cytoscape.js は関数の値を、規則が当たっている間はスタイルの当て直しのたびに計算し直す
 */
type ZoomFn = (ele: { cy: () => { zoom: () => number }; hasClass?: (name: string) => boolean }) => number;

export type GraphStyleRule = {
  selector: string;
  style: Record<string, string | number | readonly number[] | EdgeWidthFn | ZoomFn>;
};

function perZoom(value: number): ZoomFn {
  return (ele) => value / ele.cy().zoom();
}

/**
 * 点と名前の間（§13.2・§13.6）。上に出す時は負にする。
 * 照合テストは拡大率 1 の値をトークンと比べるので、上に出す時の負の値も同じ関数で作る（クラスで向きを決める）
 */
function labelMargin(gap: number): ZoomFn {
  return (ele) => ((ele.hasClass?.(LABEL_ABOVE_CLASS) ?? false) ? -gap : gap) / ele.cy().zoom();
}

/** 図の動きの設定（graph-style.md §11.3。Cytoscape.js は CSS の @media を読めないため、アプリが読んで渡す） */
export type GraphStyleOptions = { reducedMotion: boolean };

function widthPlus(extra: number): EdgeWidthFn {
  return (edge) => Number(edge.data('width')) + extra;
}

export function buildGraphStyle(
  t: GraphTokens,
  options: GraphStyleOptions = { reducedMotion: false },
): GraphStyleRule[] {
  // 太さの移り変わりは脈打つ1回の半分（750ms。§11.4 の 8d の 0.75秒）。動きを減らす時は 0。
  // Cytoscape.js は単位の無い数をミリ秒として読むので、秒に直さずミリ秒の数で渡す
  const transitionMs = options.reducedMotion ? 0 : t.highlightPulseMs / 2;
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
        'font-size': perZoom(t.labelSize),
        'font-family': t.fontFamily,
        'text-valign': 'bottom',
        'text-halign': 'center',
        'text-margin-y': labelMargin(t.labelGap),
        'text-background-color': t.colorLabelBg,
        'text-background-opacity': 1,
        'text-background-padding': perZoom(t.labelPad),
        'text-background-shape': 'roundrectangle',
        'text-wrap': 'ellipsis',
        'text-max-width': perZoom(t.labelMaxWidth),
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
    // 探した候補（7b・7c。§12.2）。塗りは変えず、黄色の帯と濃い黄の細い線を外に足す（何次かの色・中心の印を保つ）。
    // z-index は書かない（人の重なり順のまま）
    {
      selector: 'node.match',
      style: {
        'underlay-color': t.colorMatch,
        'underlay-opacity': 1,
        'underlay-padding': t.matchHalo,
        'underlay-shape': 'ellipse',
        'outline-width': t.matchOutline,
        'outline-color': t.colorMatchStrong,
        'outline-offset': 0,
        'text-background-color': t.colorMatchBg,
        'text-border-width': perZoom(1),
        'text-border-color': t.colorMatchStrong,
        'text-border-opacity': 1,
      },
    },
    { selector: 'node.match[?isGroup]', style: { 'underlay-shape': 'round-rectangle' } },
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
    // 接続の線（8b。Sprint 3）。申請と承認でできた線なのでつながりと同じ実線。8a の後に置き、点線が混ざらない
    {
      selector: 'edge[?isGroupConnection], edge[?isGroupGroupConnection]',
      style: { 'line-style': 'solid', 'line-color': t.colorGroupConnection, 'z-index': 10 },
    },
    // 注目の線・控えめの線（8c〜8e。§11.4）。模様（line-style）は書かず、種類の見分けを残す
    { selector: 'edge.is-dim-edge', style: { 'line-color': t.colorGraphDim } },
    {
      selector: 'edge.is-focus-edge',
      style: {
        'line-color': t.colorGraphHighlight,
        width: widthPlus(t.highlightExtra),
        'z-index': 15,
        'transition-property': 'width',
        'transition-duration': transitionMs,
      },
    },
    { selector: 'edge.is-focus-edge.is-pulse', style: { width: widthPlus(t.highlightPulse) } },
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
    // 名前の間引き（§13.5）。名前の文字と白の背景を両方消す
    { selector: `node.${LABEL_HIDDEN_CLASS}`, style: { label: '' } },
    // 下がふさがっている時は点の上に出す（10a。§13.6）
    {
      selector: `node.${LABEL_ABOVE_CLASS}`,
      style: { 'text-valign': 'top', 'text-margin-y': labelMargin(t.labelGap) },
    },
    // 選択中は白の内側の枠＋濃い外側の枠。どの塗りの色でも選択が分かる（§5）。
    // 隠すクラスより後に置き、選択中の人は縮小しても名前を出す。z-index は人とグループの z（奥の帯 620〜1380・手前の帯 1400〜1960。elements.ts の frontZ）より上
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
