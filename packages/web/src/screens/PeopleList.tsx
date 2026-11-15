// 図の人を一覧で選ぶ（graph.md §2.6）。キャンバスを使わずにキーボードと読み上げで同じ人を選べるようにする
import type { NetworkGroup, NetworkNode } from '@scb/shared';
import { degreeLabel } from '../detail/labels';
import { type Center, type GraphPhase, hopHeading, peopleSummary } from '../graph/view-text';
import { DETAIL_TITLE_ID } from './focus-targets';

type Props = {
  /** 静かな取り直しの間は、見えている図の一覧のまま出す（'ok' を渡す） */
  phase: Exclude<GraphPhase, 'refreshing'>;
  nodes: readonly NetworkNode[];
  /** 図のピアグループ（groups の順。名前の文字コード順） */
  groups: readonly NetworkGroup[];
  center: Center;
  selfId: string;
  selectedId: string | null;
  /** 図に接続の線があるか（ピアグループの段の補足の最後の文を替える。graph.md §8.2） */
  hasConnections: boolean;
  open: boolean;
  onToggle: (open: boolean) => void;
  /** 選んだ行の「詳細へ移動」を出すか（PC だけ。スマホは行を押すとシートが開きフォーカスも移る。mobile.md §0） */
  showJump: boolean;
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
};

export function PeopleList({
  phase,
  nodes,
  groups,
  center,
  selfId,
  selectedId,
  hasConnections,
  open,
  onToggle,
  showJump,
  onSelect,
}: Props) {
  const others = nodes.filter((n) => n.hop !== 0);
  const summary = peopleSummary(phase, others.length, phase === 'ok' ? groups.length : 0);
  const selectPeer = (id: string, name: string) => onSelect('peer', id, name);

  // <details> は状態に関係なく置き続け、開閉はアプリの状態で持つ（中心を変えても開いたままにするため）
  return (
    <details className="graph-people" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary className="graph-people__summary">{summary}</summary>
      <div className="graph-people__body">
        {phase === 'loading' && <p className="graph-people__note">読み込みが終わると、ここに図の人が出ます</p>}
        {phase === 'error' && <p className="graph-people__note">図を読み込めなかったため、一覧も出せません</p>}
        {phase === 'ok' && (
          <>
            <HopGroup
              title="中心（1人）"
              nodes={nodes.filter((n) => n.hop === 0)}
              {...{ selfId, selectedId, showJump }}
              onSelect={selectPeer}
            />
            {([1, 2, 3] as const).map((hop) => {
              const group = nodes.filter((n) => n.hop === hop);
              return (
                <HopGroup
                  key={hop}
                  title={hopHeading(hop, group.length, center, selfId)}
                  nodes={group}
                  {...{ selfId, selectedId, showJump }}
                  onSelect={selectPeer}
                />
              );
            })}
            {groups.length > 0 && (
              <GroupSection
                groups={groups}
                selectedId={selectedId}
                showJump={showJump}
                hasConnections={hasConnections}
                onSelect={(id, name) => onSelect('group', id, name)}
              />
            )}
          </>
        )}
      </div>
    </details>
  );
}

type GroupProps = {
  title: string;
  nodes: readonly NetworkNode[];
  selfId: string;
  selectedId: string | null;
  showJump: boolean;
  onSelect: (id: string, name: string) => void;
};

function HopGroup({ title, nodes, selfId, selectedId, showJump, onSelect }: GroupProps) {
  return (
    <section className="graph-people__group">
      <h3 className="graph-people__title">{title}</h3>
      {nodes.length > 0 && (
        <ul className="person-list">
          {nodes.map((n) => {
            const selected = n.id === selectedId;
            return (
              <li key={n.id} className="person-list__item">
                <button
                  type="button"
                  className="person-option"
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => onSelect(n.id, n.name)}
                >
                  <span className="person-option__name">
                    {n.name}
                    {n.id === selfId ? '（あなた）' : ''}
                  </span>{' '}
                  <span className="person-option__sub">つながり {degreeLabel(n.degree)}</span>
                </button>
                {/* 選んだ行から Tab 1回で詳細へ移れるようにする（一覧が長くても残りの行を送らずに済む） */}
                {selected && showJump && (
                  <a href={`#${DETAIL_TITLE_ID}`} className="person-option__jump">
                    詳細へ移動
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type GroupSectionProps = {
  groups: readonly NetworkGroup[];
  selectedId: string | null;
  showJump: boolean;
  hasConnections: boolean;
  onSelect: (id: string, name: string) => void;
};

/** 一覧のピアグループの段（graph.md §2.6.1）。人の段の後に置き、行の文字でも人と見分けられるようにする */
function GroupSection({ groups, selectedId, showJump, hasConnections, onSelect }: GroupSectionProps) {
  return (
    <section className="graph-people__group">
      <h3 className="graph-people__title">ピアグループ（{groups.length}個）</h3>
      <p className="graph-people__hint">
        輪には数えません。四角の大きさは接続の数です（円とは大きさの決め方が違います）。
        {hasConnections ? 'メンバーと点線で、接続した相手と実線で結んでいます。' : 'メンバーと点線で結んでいます。'}
      </p>
      <ul className="person-list">
        {groups.map((g) => {
          const selected = g.id === selectedId;
          return (
            <li key={g.id} className="person-list__item">
              <button
                type="button"
                className="person-option"
                data-kind="group"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelect(g.id, g.name)}
              >
                <span className="shape-icon shape-icon--group" aria-hidden="true" />
                <span className="person-option__name">{g.name}</span>{' '}
                {/* 多さ（接続の数）は四角の大きさと同じ情報。0 も出す（graph.md §8.2） */}
                <span className="person-option__sub">
                  ピアグループ・メンバー {g.memberCount}人・接続 {g.degree}
                </span>
              </button>
              {selected && showJump && (
                <a href={`#${DETAIL_TITLE_ID}`} className="person-option__jump">
                  詳細へ移動
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
