// ピアの詳細（detail-pane.md §2〜§4）。「あなたにとって」この人はどういう人かを、ログイン中の自分を基準に出す
import type { PeerDetail, PeerSummary } from '@scb/shared';
import { InterfaceGroups, KindBadge } from '../components/InterfaceGroups';
import { DEGREE_NOTE, degreeLabel, hopLabel, isUnset, networkButtonLabel, similarityPercent } from '../detail/labels';
import type { ApiGuard } from './api-guard';
import { PeerConnectSection } from './connect/PeerConnectSection';

/** 「つながる」の欄が使う口（MainScreen が渡す。connections.md §2） */
export type PeerConnectProps = {
  guard: ApiGuard;
  /** 応答から詳細を作り直す（GET し直さない） */
  patch: (fn: (peer: PeerDetail) => PeerDetail) => void;
  /** 詳細の静かな取り直し（成功は新しい詳細、失敗は null。detail-pane.md §9.3） */
  refresh: () => Promise<PeerDetail | null>;
  /** つながりができた（図の静かな取り直し） */
  onConnected: () => void;
  /** 件数を取り直す（GET /me） */
  refreshCount: () => void;
  /** 自分との関係が変わった（申請・取り消し・承認・辞退の成功）、または 409・404 で失敗した（探した結果を探し直す。search.md §5） */
  onRelationChanged: () => void;
};

/** 自分かどうか（「これはあなたです。」・読み上げ文で同じ判定を使う。detail-pane.md §2.1） */
export function isSelfPeer(peer: PeerDetail, selfId: string): boolean {
  return peer.id === selfId || peer.relationToMe.hop === 0;
}

/** 詳細を出した時の読み上げ文（detail-pane.md §6）。自分には「さん」を付けない */
export function peerShownMessage(peer: PeerDetail, selfId: string): string {
  return isSelfPeer(peer, selfId)
    ? `あなた（${peer.name}）の詳細を表示しました`
    : `${peer.name}さんの詳細を表示しました`;
}

type Props = {
  peer: PeerDetail;
  selfId: string;
  centerId: string;
  /** 詳細の人が今の図にいるか。図の読み込みが成功していない時は null（判定しない） */
  inGraph: boolean | null;
  /** 共通の知人を押した（押したボタンが消えるので、呼び出し側がフォーカスを見出しへ移す） */
  onSelectPeer: (id: string, name: string) => void;
  onViewNetwork: (id: string, name: string) => void;
  /** 入っているピアグループ・「「◯◯」を見る」を押した（グループを選んだのと同じ動き） */
  onSelectGroup: (id: string, name: string) => void;
  connect: PeerConnectProps;
};

export function PeerDetailView({
  peer,
  selfId,
  centerId,
  inGraph,
  onSelectPeer,
  onViewNetwork,
  onSelectGroup,
  connect,
}: Props) {
  const isSelf = isSelfPeer(peer, selfId);
  const buttonLabel = networkButtonLabel(peer.id, centerId, selfId);
  return (
    <div className="detail">
      <KindBadge kind="peer" />
      <h3 className="detail__name">
        {peer.name}
        {isSelf && (
          <>
            {' '}
            <span className="self-badge">あなた</span>
          </>
        )}
      </h3>
      {inGraph === false && <p className="detail__note">（今の図には入っていません）</p>}
      {/* 「つながる」の欄は名前のすぐ下（届いた申請がすぐ目に入るように。detail-pane.md §9.1）。自分には出さない */}
      {!isSelf && (
        <PeerConnectSection {...connect} selfId={selfId} peer={peer} onOpenGroup={(g) => onSelectGroup(g.id, g.name)} />
      )}
      {buttonLabel !== null && (
        <div className="detail__actions">
          <button type="button" className="button-main" onClick={() => onViewNetwork(peer.id, peer.name)}>
            {buttonLabel}
          </button>
        </div>
      )}

      {isSelf ? <p className="relation-self">これはあなたです。</p> : <Relation peer={peer} onSelect={onSelectPeer} />}

      <section className="detail__section">
        <h4 className="detail__heading">プロフィール</h4>
        <dl className="profile">
          <Item label="所属" value={peer.affiliation} />
          <Item label="サブネット" value={peer.subnet} />
          <Item label="地域" value={peer.area} />
          <div className="profile__item">
            <dt>つながりの多さ</dt>
            <dd>
              {degreeLabel(peer.degree)} <span className="profile__note">{DEGREE_NOTE}</span>
            </dd>
          </div>
          <Item label="自己紹介" value={peer.bio} multiline />
        </dl>
      </section>

      <section className="detail__section">
        <h4 className="detail__heading">インターフェース</h4>
        {/* 初めて見る言葉なので、何を指すかを1文で言う（detail-pane.md §3.3） */}
        <p className="section-hint">つながるもとになる、思い・技術・活動です</p>
        <InterfaceGroups interfaces={peer.interfaces} />
      </section>

      <PeerGroups groups={peer.groups} onSelect={onSelectGroup} />
    </div>
  );
}

/** 入っているピアグループ（detail-pane.md §9.2。FB2-5-20）。押すとそのグループを選んだのと同じ動き */
function PeerGroups({
  groups,
  onSelect,
}: {
  groups: PeerDetail['groups'];
  onSelect: (id: string, name: string) => void;
}) {
  return (
    <section className="detail__section" aria-labelledby="peer-groups-title">
      <h4 id="peer-groups-title" className="detail__heading">
        {groups.length === 0 ? '入っているピアグループ' : `入っているピアグループ（${groups.length}個）`}
      </h4>
      {groups.length === 0 ? (
        <p className="value-unset">どのピアグループにも入っていません</p>
      ) : (
        <ul className="chip-list member-list">
          {groups.map((g) => (
            <li key={g.id}>
              <button type="button" className="person-chip" data-kind="group" onClick={() => onSelect(g.id, g.name)}>
                <span className="shape-icon shape-icon--group" aria-hidden="true" />
                {g.name}（{g.memberCount}人）
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Item({ label, value, multiline = false }: { label: string; value: string; multiline?: boolean }) {
  return (
    <div className="profile__item">
      <dt>{label}</dt>
      <dd className={multiline ? 'profile__value--multiline' : undefined}>
        {isUnset(value) ? <span className="value-unset">未登録</span> : value}
      </dd>
    </div>
  );
}

function Relation({ peer, onSelect }: { peer: PeerDetail; onSelect: (id: string, name: string) => void }) {
  const rel = peer.relationToMe;
  const hop = hopLabel(rel.hop);
  const mutual: PeerSummary[] = rel.mutualConnections;
  return (
    <section className="relation" aria-labelledby="relation-title">
      <h4 id="relation-title" className="detail__heading">
        あなたとの関係
      </h4>
      <dl className="relation__list">
        <div className="relation__item">
          <dt>つながりの近さ</dt>
          <dd>
            <span className="relation__main">{hop.main}</span>
            <span className="relation__sub">{hop.sub}</span>
          </dd>
        </div>
        <SimilarityItem
          similarity={rel.similarity}
          note="あなたとインターフェースが重なっている割合です"
          zeroNote="同じインターフェースはありません"
        />
        <div className="relation__item">
          <dt>{mutual.length === 0 ? '共通の知人' : `共通の知人（${mutual.length}人）`}</dt>
          <dd>
            {mutual.length === 0 ? (
              'いません'
            ) : (
              <ul className="chip-list">
                {mutual.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="person-chip" onClick={() => onSelect(m.id, m.name)}>
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** 似ている度の項目（ピアの詳細とピアグループの詳細で同じ見た目。detail-pane.md §3.1・peer-group.md §3.4） */
export function SimilarityItem({ similarity, note, zeroNote }: { similarity: number; note: string; zeroNote: string }) {
  const percent = similarityPercent(similarity);
  return (
    <div className="relation__item">
      <dt>似ている度</dt>
      <dd>
        <span className="relation__main">{percent}</span>
        <span className="meter" aria-hidden="true">
          <span className="meter__fill" style={{ width: percent }} />
        </span>
        {similarity === 0 && <span className="relation__sub">{zeroNote}</span>}
        <span className="relation__sub">{note}</span>
      </dd>
    </div>
  );
}
