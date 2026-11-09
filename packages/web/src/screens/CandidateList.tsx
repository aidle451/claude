// 探した結果の候補の一覧（docs/design/ui/search.md §3.2〜§3.5）。ピアとピアグループを分けて、応答の順のまま出す
import type { SearchGroupCandidate, SearchPeerCandidate, SearchResult } from '@scb/shared';
import {
  type Badge,
  NOT_IN_GRAPH,
  affiliationLine,
  emptyGroupsText,
  groupBadges,
  groupOptionLabel,
  hopLabel,
  peerBadges,
  purposeLine,
  similarityLabel,
  subnetNote,
  totalNote,
} from '../search/view';
import { DETAIL_TITLE_ID } from './focus-targets';

type Props = {
  result: SearchResult;
  /** 最後に成功した条件のサブネット（空なら「すべて」） */
  subnet: string;
  /** 今の図にいない候補の id（図が出ていない時は null で、「図にいません」を出さない） */
  outside: ReadonlySet<string> | null;
  selectedId: string | null;
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
};

export function CandidateList({ result, subnet, outside, selectedId, onSelect }: Props) {
  const peerNote = totalNote('peer', result.peers.length, result.peerTotal);
  const groupNote = totalNote('group', result.groups.length, result.groupTotal);
  return (
    <>
      <h4 id="search-peers-title" className="search-list__title">
        ピア（{result.peers.length}人）
      </h4>
      <p className="search-hint">似ている度の高い順です（同じなら、あなたから近い順）。</p>
      {peerNote && <p className="search-hint">{peerNote}</p>}
      {result.peers.length === 0 ? (
        <p className="search-hint">当てはまるピアはいません。</p>
      ) : (
        <ul className="candidate-list" aria-labelledby="search-peers-title">
          {result.peers.map((c) => (
            <PeerRow
              key={c.id}
              c={c}
              notInGraph={outside?.has(c.id) ?? false}
              selected={selectedId === c.id}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}

      <h4 id="search-groups-title" className="search-list__title">
        ピアグループ（{result.groups.length}個）
      </h4>
      {subnet !== '' && <p className="search-hint">{subnetNote(subnet)}</p>}
      <p className="search-hint">似ている度の高い順です（同じなら、メンバーの多い順）。</p>
      {groupNote && <p className="search-hint">{groupNote}</p>}
      {result.groups.length === 0 ? (
        <p className="search-hint">{emptyGroupsText(subnet)}</p>
      ) : (
        <ul className="candidate-list" aria-labelledby="search-groups-title">
          {result.groups.map((c) => (
            <GroupRow
              key={c.id}
              c={c}
              notInGraph={outside?.has(c.id) ?? false}
              selected={selectedId === c.id}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function Badges({ badges }: { badges: Badge[] }) {
  return (
    <>
      {badges.map((b) => (
        <span key={b.text} className={b.action ? 'search-badge search-badge--action' : 'search-badge'}>
          {b.text}
        </span>
      ))}
    </>
  );
}

/** 選んでいる行の「詳細へ移動」（図の一覧と同じ。PC・スマホとも） */
function DetailJump() {
  return (
    <a href={`#${DETAIL_TITLE_ID}`} className="person-option__jump">
      詳細へ移動
    </a>
  );
}

type RowProps<C> = {
  c: C;
  notInGraph: boolean;
  selected: boolean;
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
};

function PeerRow({ c, notInGraph, selected, onSelect }: RowProps<SearchPeerCandidate>) {
  return (
    <li className="candidate-list__item">
      <button
        type="button"
        className="candidate-option"
        data-kind="peer"
        aria-current={selected ? 'true' : undefined}
        onClick={() => onSelect('peer', c.id, c.name)}
      >
        <span className="candidate-option__line">
          <span className="candidate-mark candidate-mark--peer" aria-hidden="true" />
          <span className="candidate-option__name">{c.name}</span>{' '}
          <span className="candidate-option__similarity">{similarityLabel(c.similarity)}</span>
        </span>{' '}
        <span className="candidate-option__sub">{affiliationLine(c)}</span>{' '}
        <span className="candidate-option__tags">
          <span>{hopLabel(c.hop)}</span> <Badges badges={peerBadges(c)} />
          {notInGraph && <span className="candidate-option__outside"> {NOT_IN_GRAPH}</span>}
        </span>
      </button>
      {selected && <DetailJump />}
    </li>
  );
}

function GroupRow({ c, notInGraph, selected, onSelect }: RowProps<SearchGroupCandidate>) {
  const purposeId = `cand-purpose-${c.id}`;
  return (
    <li className="candidate-list__item">
      <button
        type="button"
        className="candidate-option"
        data-kind="group"
        aria-current={selected ? 'true' : undefined}
        // 目的は長いので名前に入れず、説明として結ぶ（search.md §3.3）
        aria-label={groupOptionLabel(c, notInGraph)}
        aria-describedby={purposeId}
        onClick={() => onSelect('group', c.id, c.name)}
      >
        <span className="candidate-option__line">
          <span className="candidate-mark candidate-mark--group" aria-hidden="true" />
          <span className="candidate-option__name">{c.name}</span>{' '}
          <span className="candidate-option__similarity">{similarityLabel(c.similarity)}</span>
        </span>{' '}
        <span id={purposeId} className="candidate-option__purpose">
          {purposeLine(c.purpose)}
        </span>{' '}
        <span className="candidate-option__tags">
          <span>メンバー {c.memberCount}人</span> <Badges badges={groupBadges(c)} />
          {notInGraph && <span className="candidate-option__outside"> {NOT_IN_GRAPH}</span>}
        </span>
      </button>
      {selected && <DetailJump />}
    </li>
  );
}
