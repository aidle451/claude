// ピアの詳細の「つながる」の欄（connections.md §2・§4）。あなたとしての申請・取り消し・承認・辞退と、
// 「ピアグループとして申請する」。自分の詳細では描かない（呼び出し側が出し分ける）
import { type ConnectionRequest, ERROR_CODE, type PeerDetail } from '@scb/shared';
import { useRef, useState } from 'react';
import { isUnauthorized } from '../../api/client';
import { createConnectionRequest, respondToConnectionRequest } from '../../api/connections';
import {
  errorCode,
  isAlreadySettled,
  isUnreachable,
  plainError,
  retryLaterError,
} from '../../connections/action-error';
import { messageError, normalizeMessage } from '../../connections/message';
import { peerConnectState } from '../../connections/view';
import { formatJpDateTime } from '../../format/date';
import { shouldRefreshSearchAfterError } from '../../search/refresh-on-error';
import type { ApiGuard } from '../api-guard';
import { MessageField } from '../MessageField';
import { GroupAsForm } from './GroupAsForm';
import { SectionFeedbackView } from './SectionFeedbackView';
import { sendFailure } from './send-failure';
import { useSectionFeedback } from './useSectionFeedback';

const REQUEST_FORM_ID = 'connect-form';

type Busy = 'send' | 'cancel' | 'accept' | 'decline';

type Props = {
  guard: ApiGuard;
  selfId: string;
  peer: PeerDetail;
  /** 応答から詳細を作り直す（GET し直さない） */
  patch: (fn: (peer: PeerDetail) => PeerDetail) => void;
  /** 詳細の静かな取り直し（成功は新しい詳細、失敗は null） */
  refresh: () => Promise<PeerDetail | null>;
  /** つながりができた（図の静かな取り直し） */
  onConnected: () => void;
  /** 件数を取り直す（GET /me） */
  refreshCount: () => void;
  /**
   * 自分との関係が変わった（申請・取り消し・承認・辞退の成功）、または 409・404 で失敗した（探した結果を探し直す。search.md §5）。
   * 失敗の時も呼ぶので、応答の中身を前提にしない
   */
  onRelationChanged: () => void;
  onOpenGroup: (group: { id: string; name: string }) => void;
};

export function PeerConnectSection({
  guard,
  selfId,
  peer,
  patch,
  refresh,
  onConnected,
  refreshCount,
  onRelationChanged,
  onOpenGroup,
}: Props) {
  const { sectionRef, feedback } = useSectionFeedback();
  const [openForm, setOpenForm] = useState<'request' | 'group-as' | null>(null);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Busy | null>(null);
  const busyRef = useRef(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  const state = peerConnectState(peer, selfId);
  const name = peer.name;
  const pending = peer.relationToMe.pendingRequest;

  /** 申請中の状態を応答から作る（GET し直さない。§2.3） */
  function setPending(res: ConnectionRequest | null) {
    patch((p) => ({
      ...p,
      relationToMe: {
        ...p.relationToMe,
        pendingRequest:
          res === null ? null : { id: res.id, direction: 'outgoing', message: res.message, createdAt: res.createdAt },
      },
    }));
  }

  /**
   * つながったことを手元の詳細に入れる（返事待ちを消し、1次にする）。静かな取り直しが失敗しても、
   * 「承認する」「つながりを申請する」が残って押すと 409 になる、という食い違いを起こさないため
   */
  function setConnected() {
    patch((p) => ({ ...p, relationToMe: { ...p.relationToMe, hop: 1, pendingRequest: null } }));
  }

  /** 静かに取り直して最新にする。失敗したら今の表示のまま補足を足す（detail-pane.md §9.3） */
  async function refreshQuietly() {
    const d = await refresh();
    if (!feedback.isMounted()) return;
    if (d === null) feedback.refreshFailed();
    feedback.focusIfLost();
  }

  /** 送信中の印を立てる。もう送信中なら false（2回目は何もしない） */
  function begin(kind: Busy): boolean {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(kind);
    feedback.clear();
    return true;
  }

  function end() {
    busyRef.current = false;
    setBusy(null);
  }

  function openRequestForm() {
    const next = openForm === 'request' ? null : 'request';
    setOpenForm(next);
    // 開いたらメッセージの欄へ移す（下書きは閉じても残す。§2.2）
    if (next === 'request') setTimeout(() => messageRef.current?.focus(), 0);
  }

  function cancelForm() {
    if (busy !== null) return;
    setDraft('');
    setFieldError(null);
    setOpenForm(null);
    openerRef.current?.focus();
  }

  async function send() {
    if (busyRef.current) return;
    const err = messageError(draft);
    if (err !== null) {
      setFieldError(err);
      messageRef.current?.focus();
      return;
    }
    setFieldError(null);
    if (!begin('send')) return;
    try {
      const res = await guard(createConnectionRequest(peer.id, normalizeMessage(draft)));
      // 探し直し・図と件数の取り直しは、応答の前に詳細を離れていても呼ぶ（左の一覧と図のため。search.md §5・§9）
      onRelationChanged();
      if (res.status === 'accepted') {
        onConnected();
        refreshCount();
      }
      if (!feedback.isMounted()) return;
      setDraft('');
      setOpenForm(null);
      if (res.status === 'accepted') {
        // 相互の申請の自動成立。手元をつながった状態にしてから、詳細を取り直す（§2.3）
        setConnected();
        feedback.succeed({ text: `${name}さんからも申請が届いていたので、すぐにつながりました。` });
        void refreshQuietly();
        return;
      }
      setPending(res);
      feedback.succeed({ text: `つながりを申請しました。${name}さんの返事を待っています。` });
    } catch (e) {
      if (isUnauthorized(e)) return;
      // 409・404 は関係がもう変わっていたので、一覧も今の状態にそろえる（search.md §5）
      if (shouldRefreshSearchAfterError(e)) onRelationChanged();
      if (!feedback.isMounted()) return;
      const { code, status } = errorCode(e);
      if (code === ERROR_CODE.REQUEST_ALREADY_PENDING || code === ERROR_CODE.ALREADY_CONNECTED) {
        // 打ち切りの後の送り直しなど。最新の状態にして申請中・つながっているの見た目にする（ADR 0010 の 6）
        feedback.fail(plainError(e));
        setDraft('');
        void refreshQuietly();
      } else if (code === ERROR_CODE.REQUEST_SELF || status === 404) {
        feedback.fail(plainError(e));
      } else {
        feedback.fail(sendFailure(e, isUnreachable(e)));
      }
    } finally {
      end();
    }
  }

  async function respond(action: 'cancel' | 'accept' | 'decline') {
    if (pending === null || !begin(action)) return;
    try {
      await guard(respondToConnectionRequest(pending.id, action));
      // 画面に出ていなくても探し直す（結果は左のペインに出る）。図と件数の取り直しも同じ（search.md §9）
      onRelationChanged();
      if (action === 'accept') onConnected();
      if (action !== 'cancel') refreshCount();
      if (!feedback.isMounted()) return;
      if (action === 'cancel') {
        setPending(null);
        feedback.succeed({ text: '申請を取り消しました。もう一度申請できます。' });
      } else if (action === 'decline') {
        setPending(null);
        feedback.succeed({ text: `${name}さんの申請を辞退しました。` });
      } else {
        setConnected();
        feedback.succeed({ text: `${name}さんとつながりました。` });
        void refreshQuietly();
      }
    } catch (e) {
      if (isUnauthorized(e)) return;
      if (shouldRefreshSearchAfterError(e)) onRelationChanged();
      if (!feedback.isMounted()) return;
      // 404（申請がもう無い）も 409 と同じく、message を出して詳細を今の状態で取り直す（T5-3-01）
      if (isAlreadySettled(e, [ERROR_CODE.REQUEST_NOT_PENDING])) {
        feedback.fail(plainError(e));
        void refreshQuietly();
      } else {
        feedback.fail(retryLaterError(e));
      }
    } finally {
      end();
    }
  }

  const aria = (on: boolean) => (on ? ('true' as const) : undefined);
  const any = busy !== null;

  return (
    <section className="connect" aria-labelledby="connect-title" ref={sectionRef}>
      <h4 id="connect-title" className="detail__heading">
        つながる
      </h4>
      <SectionFeedbackView feedback={feedback} onOpenGroup={onOpenGroup} />

      {state === 'connected' && <p className="connect__state">あなたと{name}さんはつながっています。</p>}

      {state === 'can-request' && (
        <>
          <button
            type="button"
            className="button-main connect__toggle"
            aria-expanded={openForm === 'request'}
            aria-controls={REQUEST_FORM_ID}
            ref={openerRef}
            onClick={openRequestForm}
          >
            つながりを申請する
          </button>
          {openForm === 'request' && (
            <form
              id={REQUEST_FORM_ID}
              className="connect__form"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <MessageField
                id="connect-message"
                value={draft}
                onChange={(v) => {
                  setDraft(v);
                  if (fieldError !== null) setFieldError(messageError(v));
                }}
                error={fieldError}
                inputRef={messageRef}
              />
              <div className="connect__buttons">
                <button type="submit" className="button-main" aria-disabled={aria(busy === 'send')}>
                  {busy === 'send' ? '送っています…' : '申請を送る'}
                </button>
                <button type="button" className="button-sub" aria-disabled={aria(busy === 'send')} onClick={cancelForm}>
                  やめる
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {(state === 'outgoing' || state === 'incoming') && pending !== null && (
        <div className="connect__box" data-state={state}>
          <p className="connect__state" tabIndex={-1}>
            {state === 'outgoing'
              ? `${name}さんに、つながりを申請しています。`
              : `${name}さんから、つながりの申請が届いています。`}
          </p>
          <time className="connect__time" dateTime={pending.createdAt}>
            {formatJpDateTime(pending.createdAt, new Date())}
            {state === 'outgoing' ? ' に送りました' : ''}
          </time>
          <blockquote className="connect__message">
            <span className="connect__message-label">メッセージ: </span>
            {pending.message === '' ? '（メッセージはありません）' : pending.message}
          </blockquote>
          <div className="connect__buttons">
            {state === 'outgoing' ? (
              <button
                type="button"
                className="button-sub"
                aria-disabled={aria(any)}
                onClick={() => void respond('cancel')}
              >
                {busy === 'cancel' ? '取り消しています…' : '申請を取り消す'}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="button-main"
                  aria-disabled={aria(any)}
                  onClick={() => void respond('accept')}
                >
                  {busy === 'accept' ? '承認しています…' : '承認する'}
                </button>
                <button
                  type="button"
                  className="button-sub"
                  aria-disabled={aria(any)}
                  onClick={() => void respond('decline')}
                >
                  {busy === 'decline' ? '辞退しています…' : '辞退する'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      <GroupAsForm
        guard={guard}
        selfId={selfId}
        target={{ kind: 'peer', id: peer.id, groups: peer.groups }}
        open={openForm === 'group-as'}
        onToggle={(open) => setOpenForm(open ? 'group-as' : null)}
        feedback={feedback}
        onCreated={() => {}}
      />
    </section>
  );
}
