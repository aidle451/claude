// グラフのペイン（graph.md §2・§3）。中心の行・指標のまとめ・キャンバス・選択中の行・凡例・図の人の一覧
import type { Network } from '@scb/shared';
import { useRef, useState } from 'react';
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
  selectionLine,
  summaryTitle,
  switchedMessage,
} from '../graph/view-text';
import { type LoadState, RETRY_HINT, RETRY_LABEL, isPeerNotFound } from '../load-state';
import { GraphCanvas, type GraphCanvasControl } from './GraphCanvas';
import { GRAPH_CENTER_TITLE_ID, DETAIL_TITLE_ID } from './focus-targets';
import { PeopleList } from './PeopleList';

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
};

type Props = {
  selfId: string;
  center: Center;
  graph: GraphState;
  selected: (SelectedItem & { kind: 'peer' | 'group' }) | null;
  layout: PaneLayout;
  /** 詳細のペインが選んでいるものの詳細を出しているか（「（詳細は右に出ています）」を付けるか。graph.md §2.4） */
  detailShown: boolean;
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
  onBackToSelf: () => void;
  onRetry: () => void;
};

const MISSING_PEER_HINT = 'この人は見つかりませんでした。「自分を中心に戻す」を押してください';

export function GraphPane({
  selfId,
  center,
  graph,
  selected,
  layout,
  detailShown,
  onSelect,
  onBackToSelf,
  onRetry,
}: Props) {
  // 一覧の開閉は中心ごとではなくペインの状態として1つ持つ（中心を変えても開いたままにする。graph.md §2.6）
  const [peopleOpen, setPeopleOpen] = useState(false);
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

  return (
    <section className="graph-pane" aria-labelledby={GRAPH_CENTER_TITLE_ID}>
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
        <div className="graph-summary-row">
          <h3 className="graph-summary__title">{summaryTitle(center, selfId)}</h3>
          {load.kind === 'loading' ? (
            <p className="graph-summary__loading">人数を読み込み中…</p>
          ) : (
            <dl className="graph-summary">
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
        </div>
      )}

      <div className="graph-stage">
        <GraphCanvas
          network={network}
          selfId={selfId}
          selectedId={selected?.id ?? null}
          label={canvasLabel(center, selfId, groups.length)}
          onSelect={onSelect}
          controlRef={canvasControl}
        />
        {/* 状態の重ね場所はキャンバス（role="img"）の兄弟に置く。子にすると読み上げ・操作ができなくなる */}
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
            {empty && <span className="graph-message__empty">{emptyMessage(center, selfId)}</span>}
          </div>
        </div>
      </div>

      <p className="graph-selection">
        {line !== '' && <span>{line}</span>}
        {line !== '' && layout === 'mobile' && (
          <>
            {' '}
            <a href={`#${DETAIL_TITLE_ID}`} className="graph-selection__jump">
              詳細へ移動
            </a>
          </>
        )}
      </p>

      <ul className="graph-legend" aria-label="図の見方">
        {legendItems(phase, nodes, center.id, selfId, groups.length).map((item) => (
          <li key={item.key} className={`graph-legend__item graph-legend__item--${item.key}`}>
            {item.text}
          </li>
        ))}
      </ul>

      <PeopleList
        phase={phase}
        nodes={nodes}
        groups={groups}
        center={center}
        selfId={selfId}
        selectedId={selected?.id ?? null}
        open={peopleOpen}
        onToggle={setPeopleOpen}
        onSelect={onSelect}
      />
    </section>
  );
}
