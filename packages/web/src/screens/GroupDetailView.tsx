// ピアグループの詳細（peer-group.md §3）。ピアの詳細とは、見出し・種類の印・項目の違いで見分けられるようにする。
// 「何次か」「共通の知人」「この人のつながりを見る」はグループに定義が無いので出さない（PG-5-20）
import type { PeerGroupDetail, PeerSummary } from '@scb/shared';
import { InterfaceGroups, KindBadge } from '../components/InterfaceGroups';
import { formatJpDate } from '../format/date';
import { InvitePanel, type InviteProps } from './InvitePanel';
import { SimilarityItem } from './PeerDetailView';

type Props = {
  group: PeerGroupDetail;
  selfId: string;
  /** グループが今の図にいるか。図が読めていない・静かな取り直しの間は null（判定しない） */
  inGraph: boolean | null;
  /** 作った直後か（作ったところの案内を出し、「仲間を誘う」を開いた状態で出す。§3.6・§4.5） */
  justCreated: boolean;
  /** メンバーを押した（ピアの詳細へ切り替える。押したボタンが消えるので、呼び出し側が見出しへフォーカスを移す） */
  onSelectPeer: (id: string, name: string) => void;
  now: Date;
  invite: Omit<InviteProps, 'group' | 'initialOpen'>;
};

/** メンバーのボタンの文言（§3.5）。作った人・自分の印を名前の後に付ける（ボタンの中の文字なので読み上げにも入る） */
export function memberLabel(member: PeerSummary, createdById: string, selfId: string): string {
  const marks = [member.id === createdById ? '作った人' : null, member.id === selfId ? 'あなた' : null].filter(
    (m): m is string => m !== null,
  );
  return marks.length === 0 ? member.name : `${member.name}（${marks.join('・')}）`;
}

/** 詳細を出した時の読み上げ文（§3.6・§3.8） */
export function groupShownMessage(group: PeerGroupDetail, justCreated: boolean): string {
  return justCreated
    ? `ピアグループ「${group.name}」を作りました。続けて、仲間を誘えます。`
    : `ピアグループ「${group.name}」の詳細を表示しました`;
}

export function GroupDetailView({ group, selfId, inGraph, justCreated, onSelectPeer, now, invite }: Props) {
  const rel = group.relationToMe;
  const creator = group.createdBy;
  return (
    <div className="detail">
      <KindBadge kind="group" />
      <h3 className="detail__name">{group.name}</h3>
      {inGraph === false && <p className="detail__note">（今の図には入っていません）</p>}

      <section className="relation" aria-labelledby="group-relation-title">
        <h4 id="group-relation-title" className="detail__heading">
          あなたとの関係
        </h4>
        <dl className="relation__list">
          <div className="relation__item">
            <dt>メンバー</dt>
            <dd>
              <span className="relation__main">
                {rel.isMember ? 'あなたはメンバーです' : 'あなたはメンバーではありません'}
              </span>
            </dd>
          </div>
          <SimilarityItem
            similarity={rel.similarity}
            note="あなたとこのグループで、インターフェースが重なっている割合です"
            zeroNote="同じインターフェースはありません"
          />
        </dl>
      </section>

      <section className="detail__section">
        <h4 className="detail__heading">目的・志</h4>
        <p className="group-purpose">{group.purpose}</p>
      </section>

      <section className="detail__section">
        <h4 className="detail__heading">インターフェース</h4>
        <InterfaceGroups interfaces={group.interfaces} />
      </section>

      <section className="detail__section">
        <h4 className="detail__heading">メンバー（{group.memberCount}人）</h4>
        <ul className="chip-list member-list">
          {group.members.map((m) => (
            <li key={m.id}>
              <button type="button" className="person-chip" onClick={() => onSelectPeer(m.id, m.name)}>
                {memberLabel(m, creator.id, selfId)}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="detail__section">
        <h4 className="detail__heading">作ったとき</h4>
        <dl className="profile">
          <div className="profile__item">
            <dt>作った人</dt>
            <dd>{creator.id === selfId ? `あなた（${creator.name}）` : creator.name}</dd>
          </div>
          <div className="profile__item">
            <dt>作った日</dt>
            <dd>
              <time dateTime={group.createdAt}>{formatJpDate(group.createdAt, now)}</time>
            </dd>
          </div>
        </dl>
      </section>

      {/* 作ったところの案内と「仲間を誘う」は詳細の最後に置く。開いた一覧が長くても、作った内容が上にまとまって見える（§3.2・§3.6） */}
      {justCreated && (
        <p className="form-success">
          <span className="form-success__icon" aria-hidden="true">
            ✓
          </span>
          ピアグループを作りました。作った内容は上に出ています。続けて、下の「仲間を誘う」から、ほかのピアを誘えます。
        </p>
      )}
      {rel.isMember && <InvitePanel {...invite} group={group} initialOpen={justCreated} />}
    </div>
  );
}
