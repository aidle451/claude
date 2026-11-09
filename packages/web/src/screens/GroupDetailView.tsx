// ピアグループの詳細（peer-group.md §3）。ピアの詳細とは、見出し・種類の印・項目の違いで見分けられるようにする。
// 「何次か」「共通の知人」「この人のつながりを見る」はグループに定義が無いので出さない（PG-5-20）
import type { GroupConnectionRequest, PeerGroupDetail, PeerSummary } from '@scb/shared';
import { useMemo, useState } from 'react';
import { InterfaceGroups, KindBadge } from '../components/InterfaceGroups';
import { formatJpDate } from '../format/date';
import type { ApiGuard } from './api-guard';
import { GroupConnectSection } from './connect/GroupConnectSection';
import { RequestList } from './connect/RequestList';
import { InvitePanel, type InviteProps } from './InvitePanel';
import { PendingInvites } from './PendingInvites';
import { SimilarityItem } from './PeerDetailView';

/** 「つながる」の欄・「接続の申請」の一覧が使う口（MainScreen が渡す） */
export type GroupConnectProps = {
  guard: ApiGuard;
  /** 応答から詳細を作り直す（GET し直さない） */
  patch: (fn: (group: PeerGroupDetail) => PeerGroupDetail) => void;
  /** 詳細の静かな取り直し（成功は新しい詳細、失敗は null。peer-group.md §7.7） */
  refresh: () => Promise<PeerGroupDetail | null>;
  /** 接続が成立した（図の静かな取り直し） */
  onConnected: () => void;
  /** 件数を取り直す（GET /me） */
  refreshCount: () => void;
  /** 自分というピアとの関係が変わった、または 409・404 で失敗した（探した結果を探し直す。search.md §5） */
  onRelationChanged: () => void;
  onOpenGroup: (group: { id: string; name: string }) => void;
};

/**
 * 出す接続の申請。取り直しの応答（返事待ちだけ）に、このペインを出している間に手元で終わった項目を足し戻す
 * （connections.md §6.2 の最後の行）。並びは申請の新しい順
 */
export function mergeRequests(
  list: readonly GroupConnectionRequest[],
  finished: ReadonlyMap<string, GroupConnectionRequest>,
): GroupConnectionRequest[] {
  const ids = new Set(list.map((r) => r.id));
  const extra = [...finished.values()].filter((r) => !ids.has(r.id));
  if (extra.length === 0) return [...list];
  return [...list, ...extra].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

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
  invite: Omit<InviteProps, 'group' | 'initialOpen' | 'onInvited'>;
  connect: GroupConnectProps;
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

export function GroupDetailView({ group, selfId, inGraph, justCreated, onSelectPeer, now, invite, connect }: Props) {
  const rel = group.relationToMe;
  const creator = group.createdBy;
  // このペインを出している間に手元で終わった接続の申請（取り直しの後も残す）
  const [finished, setFinished] = useState<ReadonlyMap<string, GroupConnectionRequest>>(() => new Map());
  const requests = useMemo(
    () => mergeRequests(group.connectionRequests, finished),
    [group.connectionRequests, finished],
  );
  const { patch } = connect;

  /** 賛否・取り消しの応答でその項目を替える。あなたが端のピアで成立したら「接続している」にする（§6.2） */
  function updated(res: GroupConnectionRequest) {
    patch((g) => ({
      ...g,
      connectionRequests: g.connectionRequests.map((r) => (r.id === res.id ? res : r)),
      relationToMe:
        res.status === 'accepted' && res.to.kind === 'peer' && res.to.peer.id === selfId
          ? { ...g.relationToMe, connected: true }
          : g.relationToMe,
    }));
    if (res.status !== 'pending') setFinished((m) => new Map(m).set(res.id, res));
  }
  return (
    <div className="detail">
      <KindBadge kind="group" />
      <h3 className="detail__name">{group.name}</h3>
      {inGraph === false && <p className="detail__note">（今の図には入っていません）</p>}

      <GroupConnectSection
        guard={connect.guard}
        selfId={selfId}
        group={group}
        requests={requests}
        onCreated={(res) => patch((g) => ({ ...g, connectionRequests: [res, ...g.connectionRequests] }))}
        refresh={connect.refresh}
        // onRelationChanged（探し直す）は、あなた（ピア）としての申請の成功と 409・404 の失敗の時だけ呼ぶ。ピアグループとしての申請は
        // 自分というピアとの関係ではないので呼ばない。onCreated（一覧に足す）は、あなたとしての申請とピアグループとしての申請の両方で呼ぶ（search.md §5）
        onRelationChanged={connect.onRelationChanged}
        onOpenGroup={connect.onOpenGroup}
      />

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
          {rel.connected && (
            <div className="relation__item">
              <dt>接続</dt>
              <dd>
                <span className="relation__main">あなたとこのピアグループは接続しています</span>
                <span className="relation__sub">申請と賛成でできたつながりです。何次かには数えません。</span>
              </dd>
            </div>
          )}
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

      {rel.isMember && (
        <PendingInvites invitations={group.pendingInvitations} selfId={selfId} now={now} onSelectPeer={onSelectPeer} />
      )}

      <RequestList
        guard={connect.guard}
        selfId={selfId}
        requests={requests}
        now={now}
        onUpdated={updated}
        refresh={connect.refresh}
        onConnected={connect.onConnected}
        refreshCount={connect.refreshCount}
        onRelationChanged={connect.onRelationChanged}
      />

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
      {rel.isMember && (
        <InvitePanel
          {...invite}
          group={group}
          initialOpen={justCreated}
          onInvited={(inv) =>
            // 返事待ちの誘いの一覧に応答から足す（GET し直さない。peer-group.md §7.2）
            patch((g) => ({
              ...g,
              pendingInvitations: [
                ...g.pendingInvitations,
                { id: inv.id, from: inv.from, to: inv.to, createdAt: inv.createdAt },
              ],
            }))
          }
        />
      )}
    </div>
  );
}
