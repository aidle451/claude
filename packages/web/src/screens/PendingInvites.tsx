// ピアグループの詳細の「返事待ちの誘い」（peer-group.md §7.2。FB2-2-20）。メンバーの時だけ出す（呼び出し側が出し分ける）
import type { PendingInvitation } from '@scb/shared';
import { formatJpDate } from '../format/date';

type Props = {
  invitations: readonly PendingInvitation[];
  selfId: string;
  now: Date;
  /** 名前を押した（そのピアを選んだのと同じ動き。押したボタンが消えるので呼び出し側が見出しへ移す） */
  onSelectPeer: (id: string, name: string) => void;
};

export function PendingInvites({ invitations, selfId, now, onSelectPeer }: Props) {
  return (
    <section className="detail__section" aria-labelledby="pending-invites-title">
      <h4 id="pending-invites-title" className="detail__heading">
        {invitations.length === 0 ? '返事待ちの誘い' : `返事待ちの誘い（${invitations.length}人）`}
      </h4>
      {invitations.length === 0 ? (
        <p className="value-unset">返事待ちの誘いはありません。</p>
      ) : (
        <ul className="pending-list">
          {invitations.map((inv) => (
            <li key={inv.id} className="pending-list__item">
              <button type="button" className="person-chip" onClick={() => onSelectPeer(inv.to.id, inv.to.name)}>
                {inv.to.name}
              </button>
              <span className="pending-list__sub">
                {inv.from.id === selfId ? 'あなた' : `${inv.from.name}さん`}が誘いました・
                <time dateTime={inv.createdAt}>{formatJpDate(inv.createdAt, now)}</time>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
