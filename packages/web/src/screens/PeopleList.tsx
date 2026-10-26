// 図の人を一覧で選ぶ（graph.md §2.6）。キャンバスを使わずにキーボードと読み上げで同じ人を選べるようにする
import type { NetworkNode } from '@scb/shared';
import { type Center, type GraphPhase, hopHeading } from '../graph/view-text';
import { DETAIL_TITLE_ID } from './focus-targets';

type Props = {
  phase: GraphPhase;
  nodes: readonly NetworkNode[];
  center: Center;
  selfId: string;
  selectedId: string | null;
  open: boolean;
  onToggle: (open: boolean) => void;
  onSelect: (id: string, name: string) => void;
};

export function PeopleList({ phase, nodes, center, selfId, selectedId, open, onToggle, onSelect }: Props) {
  const others = nodes.filter((n) => n.hop !== 0);
  const summary =
    phase === 'ok'
      ? `図の人を一覧で選ぶ（${others.length}人）`
      : phase === 'loading'
        ? '図の人を一覧で選ぶ（読み込み中…）'
        : '図の人を一覧で選ぶ';

  // <details> は状態に関係なく置き続け、開閉はアプリの状態で持つ（中心を変えても開いたままにするため）
  return (
    <details className="graph-people" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
      <summary className="graph-people__summary">{summary}</summary>
      <div className="graph-people__body">
        {phase === 'loading' && <p className="graph-people__note">読み込みが終わると、ここに図の人が出ます</p>}
        {phase === 'error' && <p className="graph-people__note">図を読み込めなかったため、一覧も出せません</p>}
        {phase === 'ok' && (
          <>
            <HopGroup title="中心（1人）" nodes={nodes.filter((n) => n.hop === 0)} {...{ selfId, selectedId, onSelect }} />
            {([1, 2, 3] as const).map((hop) => {
              const group = nodes.filter((n) => n.hop === hop);
              return (
                <HopGroup
                  key={hop}
                  title={hopHeading(hop, group.length, center, selfId)}
                  nodes={group}
                  {...{ selfId, selectedId, onSelect }}
                />
              );
            })}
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
  onSelect: (id: string, name: string) => void;
};

function HopGroup({ title, nodes, selfId, selectedId, onSelect }: GroupProps) {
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
                  <span className="person-option__sub">つながり {n.degree}人</span>
                </button>
                {/* 選んだ行から Tab 1回で詳細へ移れるようにする（一覧が長くても残りの行を送らずに済む） */}
                {selected && (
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
