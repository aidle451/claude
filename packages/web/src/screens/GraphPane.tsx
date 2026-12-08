// グラフのペイン（graph.md §2・§3・§9）。中心の行・指標のまとめ・キャンバス・選択中の行・凡例。
// 図の人の一覧は Sprint 4 で左のペイン（SidePane）へ移した（一覧を開いてもキャンバスの大きさが変わらないように。FB3-2）。
// スマホでは下のタブ「つながり」のパネル（全画面のグラフ）になり、凡例は図の左上の「図の見方」に重ね、選択中の行の右に
// 「詳細を開く」を出す（mobile.md §4）。
// 図の上には重ねる帯（.graph-overlay）を置き、スマホの「図の見方」・図の表示の切り替え・状態の文をこの順に流れで並べる（graph.md §11.2）
import type { Network } from '@scb/shared';
import { useRef, useState } from 'react';
import { focusHint, focusTarget } from '../graph/focus';
import { StatusView } from '../components/StatusView';
import {
  type Center,
  type GraphPhase,
  type PaneLayout,
  canvasLabel,
  countByHop,
  emptyMessage,
  type SelectedItem,
  isEmptyNetwork,
  legendItems,
  matchLegendText,
  type LegendItem,
  selectionLine,
  summaryTitle,
  switchedMessage,
} from '../graph/view-text';
import type { GraphView } from '../graph/view-layout';
import { type LoadState, RETRY_HINT, RETRY_LABEL, isPeerNotFound } from '../load-state';
import { GraphCanvas, type GraphCanvasControl, type MatchSets } from './GraphCanvas';
import { GRAPH_CENTER_TITLE_ID } from './focus-targets';
import { type SheetSize, type TabPanel, tabPanelAttrs } from './mobile-nav';

/**
 * 脈打ちを取り直しの成功まで待つ印（成立のお知らせの「見る」。graph-style.md §11.3・§11.4）。
 * hold: 待っている（token はその「見る」ごとの番号）。release: その token の取り直しが成功して図を作り直す。none: 待っていない
 */
export type PulseHold = { mode: 'none' | 'hold' | 'release'; token: number };

export const NO_PULSE_HOLD: PulseHold = { mode: 'none', token: 0 };

export type GraphState = {
  centerId: string;
  load: LoadState<Network>;
  /** 中心を切り替えた結果か（成功した時に読み上げ文を出す。初回の表示では出さない） */
  switched: boolean;
  /**
   * 図の静かな取り直しの間か（作った直後・承認の直後。graph.md §4.2）。
   * 今の図をそのまま出し、「読み込み中」も「今の図には入っていません」も出さない
   */
  refreshing: boolean;
  /** 脈打ちを取り直しの成功まで待っているか（成立のお知らせの「見る」だけ） */
  pulseHold: PulseHold;
};

type Props = {
  selfId: string;
  center: Center;
  graph: GraphState;
  selected: (SelectedItem & { kind: 'peer' | 'group' }) | null;
  layout: PaneLayout;
  /** 探した候補（無ければ空の集合） */
  match: MatchSets;
  /** 図にいる探した候補の数（探した結果が無い時は null。凡例。graph.md §9.6） */
  matchCounts: { peers: number; groups: number } | null;
  /**
   * 詳細のペインが選んでいるものの詳細を出しているか（「（詳細は右に出ています）」を付けるか。graph.md §2.4）。
   * スマホでは詳細シートが開いている時だけ（mobile.md §4.3）
   */
  detailShown: boolean;
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
  onBackToSelf: () => void;
  onRetry: () => void;
  /** スマホの下のタブのパネルとしての状態（PC は null） */
  tabPanel: TabPanel | null;
  /** 図が見えているか（PC か、スマホで「つながり」のタブ。graph-style.md §15.5） */
  visible: boolean;
  /** スマホの詳細シートの高さ（PC は closed）と、その位置を測る関数（graph-style.md §15.6） */
  sheet: SheetSize;
  measureSheet: () => DOMRect | null;
  /** シートの上端が動くたびに1つ増える数（GraphCanvas へそのまま渡す） */
  sheetMoved?: number;
  /** スマホの「詳細を開く」（選んでいてシートが閉じている時だけ。PC は null。mobile.md §4.3） */
  onOpenDetail: (() => void) | null;
  /** 図の表示（同心円・ネットワーク。graph.md §11）と、その切り替え */
  view: GraphView;
  onViewChange: (view: GraphView) => void;
};

const MISSING_PEER_HINT = 'この人は見つかりませんでした。「自分を中心に戻す」を押してください';

/** 図の表示の切り替えの選択肢（graph.md §11.2。文言はストーリーの言葉のまま） */
const VIEW_OPTIONS: readonly [GraphView, string][] = [
  ['concentric', '同心円'],
  ['network', 'ネットワーク'],
];

/** 見た目だけ隠す時は .visually-hidden を足す（display: none にしないのは、読み上げと画面のテストに残すため） */
function withHidden(className: string, hidden: boolean): string {
  return hidden ? `${className} visually-hidden` : className;
}

/**
 * 凡例の1項目の中身。表示で替わる項目は、両方の文を同じ升に重ねて置き、今でない方を読み上げから外す
 * （項目の幅を表示で変えず、凡例の行の数とキャンバスの大きさを保つ。graph.md §11.3）
 */
function legendContent(item: LegendItem) {
  if (item.altText === undefined) return item.text;
  return (
    <span className="graph-legend__swap">
      <span>{item.text}</span>
      <span aria-hidden="true">{item.altText}</span>
    </span>
  );
}

export function GraphPane({
  selfId,
  center,
  graph,
  selected,
  layout,
  match,
  matchCounts,
  detailShown,
  onSelect,
  onBackToSelf,
  onRetry,
  tabPanel,
  visible,
  sheet,
  measureSheet,
  sheetMoved,
  onOpenDetail,
  view,
  onViewChange,
}: Props) {
  const canvasControl = useRef<GraphCanvasControl | null>(null);

  const { load } = graph;
  const phase: GraphPhase = load.kind;
  const network = load.kind === 'ok' ? load.data : null;
  const nodes = network?.nodes ?? [];
  const groups = network?.groups ?? [];
  const centerIsSelf = center.id === selfId;
  const notFound = isPeerNotFound(load) && !centerIsSelf;
  const empty = network !== null && isEmptyNetwork(network);
  const counts = countByHop(nodes);
  // 静かな取り直しの間は、図にいるかを判定しない（読み込み中と同じ扱い。graph.md §2.4）
  const linePhase: GraphPhase = graph.refreshing && load.kind === 'ok' ? 'refreshing' : phase;
  const line = selectionLine(linePhase, nodes, selected, layout, selfId, { groups, showWhere: detailShown });
  const connectionCount = network ? network.groupConnections.length + network.groupGroupConnections.length : 0;

  // 注目の点（graph-style.md §11.1）。選んだ点が今の図にいればその点、それ以外は図の中心
  const selectedGroup = selected?.kind === 'group' ? groups.find((g) => g.id === selected.id) : undefined;
  const selectedInGraph =
    selected !== null &&
    (selected.kind === 'group' ? selectedGroup !== undefined : nodes.some((n) => n.id === selected.id));
  const focusId = focusTarget({
    selectedId: selected?.id ?? null,
    selectedInGraph,
    centerId: network ? network.center : null,
  });

  // 選択中の行の後ろの説明（graph.md §8.6）。静かな取り直しの間は、前に出ていた説明をそのまま残す
  const [keptHint, setKeptHint] = useState('');
  const freshHint = graph.refreshing
    ? null
    : network === null
      ? ''
      : focusHint({
          focusKind: selected ? selected.kind : 'peer',
          focusName: selected ? selected.name : center.name,
          isSelf: selected ? selected.id === selfId : center.id === selfId,
          selected: selected !== null,
          selectedInGraph,
          groupDegree: selectedGroup?.degree ?? null,
        });
  // 前の描画の値を覚えておく（取り直しの間に使う）。描画の中で直すのは React の「前の描画の値を持つ」決まった形
  if (freshHint !== null && freshHint !== keptHint) setKeptHint(freshHint);
  const hint = freshHint ?? keptHint;
  const fullLine = `${line}${line !== '' && hint !== '' ? '。' : ''}${hint}`;
  const mobile = layout === 'mobile';
  // スマホでつながりが無い時だけ、人数のまとめの代わりに空の文を図の外に見せる（Sprint 7 T7-5 案1。mobile.md §17）。
  // 文字 200% では図の中に置くと中心の点に重なるため。出し分けは @media でなく layout で決める（見える文が2つ・0個にならないように。§17.9）。
  // 見出しと人数は読み上げと PC と同じ中身のために DOM に残し、見た目だけ隠す
  const emptyInSummary = mobile && empty;

  const legend = (
    <ul className="graph-legend" aria-label="図の見方">
      {legendItems(
        phase,
        nodes,
        center.id,
        selfId,
        groups.length,
        connectionCount,
        matchCounts ? matchLegendText(matchCounts.peers, matchCounts.groups) : null,
        view,
      ).map((item) => (
        <li key={item.key} className={`graph-legend__item graph-legend__item--${item.key}`}>
          {legendContent(item)}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="graph-pane" aria-labelledby={GRAPH_CENTER_TITLE_ID} {...tabPanelAttrs(tabPanel)}>
      <div className="graph-toolbar">
        <h2 id={GRAPH_CENTER_TITLE_ID} className="graph-center" tabIndex={-1}>
          中心: <span className="graph-center__name">{center.name}</span>
          {centerIsSelf ? '（あなた）' : 'さん'}
        </h2>
        <div className="graph-toolbar__actions">
          {!centerIsSelf && (
            <button type="button" className="button-sub" onClick={onBackToSelf}>
              自分を中心に戻す
            </button>
          )}
          <button
            type="button"
            className="button-sub"
            disabled={network === null}
            onClick={() => canvasControl.current?.resetView()}
          >
            全体を表示
          </button>
        </div>
      </div>

      {load.kind !== 'error' && (
        <div className="graph-summary-row" data-empty={emptyInSummary ? 'true' : undefined}>
          <h3 className={withHidden('graph-summary__title', emptyInSummary)}>{summaryTitle(center, selfId)}</h3>
          {load.kind === 'loading' ? (
            <p className="graph-summary__loading">人数を読み込み中…</p>
          ) : (
            <dl className={withHidden('graph-summary', emptyInSummary)}>
              {(
                [
                  ['1次', counts[1]],
                  ['2次', counts[2]],
                  ['3次', counts[3]],
                  ['合計', counts.total],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="graph-summary__item">
                  <dt>{label}</dt>
                  <dd>{n}人</dd>
                </div>
              ))}
            </dl>
          )}
          {/* 見える文は読み上げない（読み上げは帯の中の .graph-message の1回だけ。mobile.md §17.5） */}
          {emptyInSummary && (
            <p className="graph-summary__empty" aria-hidden="true">
              {emptyMessage(center, selfId)}
            </p>
          )}
        </div>
      )}

      <div className="graph-stage">
        <GraphCanvas
          network={network}
          selfId={selfId}
          selectedId={selected?.id ?? null}
          focusId={focusId}
          pulseHold={graph.pulseHold}
          match={match}
          label={canvasLabel(center, selfId, groups.length, matchCounts !== null, layout, view)}
          onSelect={onSelect}
          controlRef={canvasControl}
          visible={visible}
          sheet={sheet}
          measureSheet={measureSheet}
          sheetMoved={sheetMoved}
          view={view}
        />
        {/* 図の上に重ねる帯。押す操作は通し、中の押せる物だけ押せるようにする（graph.md §11.2）。
            並び（文書の順＝見た目の順＝Tab の順）: 図の見方（スマホ）→ 図の表示の切り替え → 状態の文 */}
        <div className="graph-overlay">
          {/* スマホの凡例は図の左上の折りたたみに重ねる（キャンバスの大きさを変えない。最初は閉じる。mobile.md §4.2）。
            開閉は <details> のまま持つ（この部品は中心を替えても作り直さないので、開閉が保たれる）。
            状態の重ね場所より前に置くのは、見た目の上から下の順（図の見方の下から状態の文）と Tab の順
            （図の見方 → 図の表示 → もう一度読み込む。graph.md §11.6）をそろえるため。PC では描かないが、条件付きの位置は残るので
            PC/スマホの切り替えで状態の重ね場所（読み上げ領域）は作り直されない */}
          {mobile && (
            <details className="graph-legend-toggle">
              <summary className="graph-legend-toggle__summary">図の見方</summary>
              <div className="graph-legend-toggle__card">{legend}</div>
            </details>
          )}
          {/* 図の表示の切り替え（graph.md §11.2）。ふつうのラジオを2つつなげたボタンの形に見せる（矢印キー・読み上げは標準のまま）。
            読み込み中・エラーの時も押せ、届いた時に選ばれている表示で描く（S2-3-28） */}
          <div className="graph-view-switch" role="radiogroup" aria-label="図の表示">
            {VIEW_OPTIONS.map(([value, name]) => (
              <label key={value} className="graph-view-switch__option">
                <input
                  type="radio"
                  className="visually-hidden"
                  name="graph-view"
                  value={value}
                  checked={view === value}
                  onChange={() => onViewChange(value)}
                />
                <span>{name}</span>
              </label>
            ))}
          </div>
          {/* 状態の重ね場所はキャンバス（role="img"）の兄弟（の帯の中）に置く。子にすると読み上げ・操作ができなくなる */}
          <div className="graph-state">
            {/* 読み上げ領域を作り直さないよう、状態表示は1か所に置いて中身だけ替える */}
            <StatusView
              state={load.kind === 'error' ? load.state : load.kind === 'loading' ? 'checking' : 'idle'}
              message={load.kind === 'error' ? load.message : 'つながりを読み込み中…'}
              hint={load.kind === 'error' ? (notFound ? MISSING_PEER_HINT : RETRY_HINT) : undefined}
            />
            {load.kind === 'error' && !notFound && (
              <button type="button" className="button-retry" onClick={onRetry}>
                {RETRY_LABEL}
              </button>
            )}
            <div className="graph-message" role="status">
              {load.kind === 'ok' && graph.switched && (
                <span className="visually-hidden">{switchedMessage(center, selfId)}</span>
              )}
              {empty && (
                <span className={withHidden('graph-message__empty', emptyInSummary)}>
                  {emptyMessage(center, selfId)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2行に固定し、入り切らない時は「…」で切るので、全文を title に入れる（graph.md §9.4・mobile.md §4.3） */}
      <div className="graph-selection-row">
        <p className="graph-selection" title={line !== '' || hint !== '' ? fullLine : undefined}>
          {line !== '' && <span>{line}</span>}
          {hint !== '' && (
            <span className="graph-selection__hint">
              {line !== '' ? '。' : ''}
              {hint}
            </span>
          )}
        </p>
        {mobile && onOpenDetail !== null && (
          <button type="button" className="button-sub graph-open-detail" onClick={onOpenDetail}>
            詳細を開く
          </button>
        )}
      </div>

      {!mobile && legend}
    </section>
  );
}
