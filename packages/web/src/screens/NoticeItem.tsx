// お知らせの1件（notifications.md §8.2）。見出しの行（開閉のボタン）・状態の文・開いた中身（人数・メッセージ・いま・賛否・
// 結果・返事・「見る」）。文言は noticeView（純関数）が決め、ここでは種類で分岐しない
import type { Notification } from '@scb/shared';
import { Fragment } from 'react';
import { type NoticeReplyTarget, noticeView } from '../notifications/view';
import type { NoticeItemState } from './NoticesView';

export type ReplyChoice = 'approve' | 'reject';

/** 「見る」で開くもの。redrawGraph は図も静かに取り直すか（成立のお知らせだけ。graph.md §8.3） */
export type NoticeOpenTarget = { id: string; name: string; redrawGraph: boolean };

type Props = {
  notice: Notification;
  now: Date;
  selfId: string;
  open: boolean;
  state: NoticeItemState;
  /** 状態の文の id（返事の後のフォーカスの移り先） */
  statusId: string;
  onToggle: () => void;
  onReply: (choice: ReplyChoice, target: NoticeReplyTarget) => void;
  onOpenGroup: (group: NoticeOpenTarget) => void;
  onOpenPeer: (peer: NoticeOpenTarget) => void;
  /** 状態の文の下の「図で見る」（スマホで、返事で図を取り直した項目だけ。無ければ null。mobile.md §10） */
  onViewGraph: (() => void) | null;
};

/** 返事の操作がありうる種類（結果・エラーの入れ物を状態によらず常に置く。§8.2） */
const REPLY_KINDS = new Set([
  'group_invitation',
  'connection_request',
  'group_request_proposed',
  'group_request_received',
]);

/** 成立・承認・参加の結果か（状態の文の先頭の印をチェックにする） */
function isPositive(notice: Notification): boolean {
  const loose = notice as unknown as {
    invitation?: { status: string };
    request?: { status: string };
    groupRequest?: { status: string };
  };
  return [loose.invitation, loose.request, loose.groupRequest].some((x) => x?.status === 'accepted');
}

export function NoticeItem({
  notice,
  now,
  selfId,
  open,
  state,
  statusId,
  onToggle,
  onReply,
  onOpenGroup,
  onOpenPeer,
  onViewGraph,
}: Props) {
  const v = noticeView(notice, now, selfId);
  const kind: string = notice.kind;
  const busy = state.busy !== null;
  const bodyId = `notice-${notice.id}-body`;
  const target = v.replyTarget;
  return (
    <li
      className="notice"
      data-kind={kind}
      data-unread={notice.read ? undefined : 'true'}
      data-open={open ? 'true' : undefined}
    >
      {/* ボタンの中の部品はすべて span（段落を置けず、読み上げで名前が切れるため。§8.2） */}
      <button type="button" className="notice__toggle" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
        <span className="notice__head">
          {v.badges.map((b) => (
            <span key={b} className={b === '未読' ? 'notice__badge notice__badge--unread' : 'notice__badge'}>
              {b}
            </span>
          ))}
          <span className="notice__kind">{v.kindLabel}</span>
          <time className="notice__time" dateTime={notice.createdAt}>
            {v.time}
          </time>
          <span className="notice__chevron" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
        </span>
        <span className="notice__text">{v.text}</span>
      </button>
      {v.status !== null && (
        <p
          id={statusId}
          className={isPositive(notice) ? 'notice__status notice__status--accepted' : 'notice__status'}
          tabIndex={-1}
        >
          <span className="notice__status-icon" aria-hidden="true">
            {isPositive(notice) ? '✓' : '―'}
          </span>
          {v.status}
        </p>
      )}
      {onViewGraph !== null && (
        <div className="notice__graph-jump">
          <button type="button" className="button-sub" onClick={onViewGraph}>
            図で見る
          </button>
        </div>
      )}
      <div id={bodyId} className="notice__body" hidden={!open}>
        {v.sub !== null && <p className="notice__sub">{v.sub}</p>}
        {v.message !== null && (
          <blockquote className="connect__message notice__message">
            <span className="connect__message-label">メッセージ: </span>
            {v.message}
          </blockquote>
        )}
        {v.stage !== null && <p className="votes__stage">{v.stage}</p>}
        {v.votes.length > 0 && (
          <div className="votes">
            {/* 行の間に空白を置き、文字として続けて読んだ時に行がつながらないようにする */}
            {v.votes.map((line, i) => (
              <Fragment key={i}>
                {i > 0 && ' '}
                <p className="votes__line">{line}</p>
              </Fragment>
            ))}
          </div>
        )}
        {REPLY_KINDS.has(kind) && (
          <div className="notice__result" role="alert">
            {state.error && (
              <>
                <p className="notice__result-message">{state.error.message}</p>
                {state.error.hint !== null && <p className="notice__result-hint">{state.error.hint}</p>}
              </>
            )}
          </div>
        )}
        {v.reply !== null && target !== null && (
          <>
            <div className="notice__actions">
              {/* 送信中も disabled にしない（押したボタンからフォーカスが外れるため。app-shell.md §5） */}
              <button
                type="button"
                className="button-main"
                aria-disabled={busy ? 'true' : undefined}
                onClick={() => {
                  if (!busy) onReply('approve', target);
                }}
              >
                {state.busy === 'approve' ? v.replyBusy?.approve : v.reply.approve}
              </button>
              <button
                type="button"
                className="button-sub"
                aria-disabled={busy ? 'true' : undefined}
                onClick={() => {
                  if (!busy) onReply('reject', target);
                }}
              >
                {state.busy === 'reject' ? v.replyBusy?.reject : v.reply.reject}
              </button>
            </div>
            {v.replyNote !== null && <p className="notice__reply-note">{v.replyNote}</p>}
          </>
        )}
        {v.viewButtons.length > 0 && (
          <div className="notice__views">
            {v.viewButtons.map((b) => (
              <button
                key={`${b.kind}-${b.id}`}
                type="button"
                className="button-sub notice__open"
                onClick={() =>
                  b.kind === 'group'
                    ? onOpenGroup({ id: b.id, name: b.name, redrawGraph: v.redrawGraph })
                    : onOpenPeer({ id: b.id, name: b.name, redrawGraph: v.redrawGraph })
                }
              >
                {b.label}
              </button>
            ))}
          </div>
        )}
        {kind !== 'group_created' && v.viewButtons.length === 0 && v.reply === null && v.sub === null && (
          <p className="notice__sub">ほかに表示できる内容はありません。</p>
        )}
      </div>
    </li>
  );
}
