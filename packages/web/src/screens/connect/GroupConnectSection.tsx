// ピアグループの詳細の「つながる」の欄（connections.md §3・§4）。あなたとしての接続の申請と、
// 「ピアグループとして申請する」。返事・賛否・取り消しは下の「接続の申請」の一覧で行う（§6）
import { ERROR_CODE, type GroupConnectionRequest, type PeerGroupDetail } from '@scb/shared';
import { useRef, useState } from 'react';
import { isUnauthorized } from '../../api/client';
import { createGroupConnectionRequest } from '../../api/connections';
import { errorCode, isUnreachable, plainError } from '../../connections/action-error';
import { messageError, normalizeMessage } from '../../connections/message';
import { type GroupConnectState, groupConnectState, needToDecide } from '../../connections/view';
import { shouldRefreshSearchAfterError } from '../../search/refresh-on-error';
import type { ApiGuard } from '../api-guard';
import { MessageField } from '../MessageField';
import { GroupAsForm } from './GroupAsForm';
import { SectionFeedbackView } from './SectionFeedbackView';
import { sendFailure } from './send-failure';
import { useSectionFeedback } from './useSectionFeedback';

const REQUEST_FORM_ID = 'connect-form';

/** あなたとしての状態の文（§3.1。申請できる・メンバーの時は出さない） */
const STATE_TEXT: Partial<Record<GroupConnectState, string>> = {
  connected: 'あなたとこのピアグループは接続しています。',
  outgoing:
    'このピアグループに、接続を申請しています（返事待ち）。賛否の数と取り消しは、下の「接続の申請」にあります。',
  incoming: 'このピアグループから、あなたへの接続の申請が届いています。下の「接続の申請」で承認か辞退を選べます。',
  'not-yet':
    'このピアグループが、あなたへの接続の申請についてメンバーの賛否を集めています。まだあなたには届いていません（メンバーの賛成が半数を超えると届きます）。',
};

type Props = {
  guard: ApiGuard;
  selfId: string;
  group: PeerGroupDetail;
  /** 一覧に出している接続の申請（手元で終わった項目を含む。§6.2） */
  requests: readonly GroupConnectionRequest[];
  /** 申請できた。あなた（ピア）としての申請とピアグループとしての申請の両方で呼ぶ。応答を「接続の申請」の先頭に足す（GET し直さない） */
  onCreated: (request: GroupConnectionRequest) => void;
  /** 詳細の静かな取り直し（成功は新しい詳細、失敗は null） */
  refresh: () => Promise<PeerGroupDetail | null>;
  /**
   * あなた（ピア）としての申請が成功した、または 409・404 で失敗した（探した結果を探し直す。search.md §5）。
   * 失敗の時も呼ぶので、応答の中身を前提にしない。ピアグループとしての申請では呼ばない
   */
  onRelationChanged: () => void;
  onOpenGroup: (group: { id: string; name: string }) => void;
};

export function GroupConnectSection({
  guard,
  selfId,
  group,
  requests,
  onCreated,
  refresh,
  onRelationChanged,
  onOpenGroup,
}: Props) {
  const { sectionRef, feedback } = useSectionFeedback();
  const [openForm, setOpenForm] = useState<'request' | 'group-as' | null>(null);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  const state = groupConnectState({ relationToMe: group.relationToMe, connectionRequests: requests }, selfId);
  const stateText = STATE_TEXT[state];

  async function refreshQuietly() {
    const d = await refresh();
    if (!feedback.isMounted()) return;
    if (d === null) feedback.refreshFailed();
    feedback.focusIfLost();
  }

  function openRequestForm() {
    const next = openForm === 'request' ? null : 'request';
    setOpenForm(next);
    if (next === 'request') setTimeout(() => messageRef.current?.focus(), 0);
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
    feedback.clear();
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await guard(createGroupConnectionRequest({ toGroupId: group.id, message: normalizeMessage(draft) }));
      // あなた（ピア）としての申請なので探し直す。応答の前に詳細を離れていても呼ぶ（search.md §5・§9）
      onRelationChanged();
      if (!feedback.isMounted()) return;
      setDraft('');
      setOpenForm(null);
      onCreated(res);
      feedback.succeed({ text: '接続を申請しました。メンバーの賛否は下の「接続の申請」で見られます。' });
    } catch (e) {
      if (isUnauthorized(e)) return;
      // 409・404 は関係がもう変わっていたので、一覧も今の状態にそろえる（search.md §5）
      if (shouldRefreshSearchAfterError(e)) onRelationChanged();
      if (!feedback.isMounted()) return;
      const { code } = errorCode(e);
      if (
        code === ERROR_CODE.REQUEST_ALREADY_PENDING ||
        code === ERROR_CODE.ALREADY_CONNECTED ||
        code === ERROR_CODE.CONNECT_OWN_GROUP
      ) {
        // 最新の状態で欄を出し直す（PG-7-30）
        feedback.fail(plainError(e));
        void refreshQuietly();
      } else {
        feedback.fail(sendFailure(e, isUnreachable(e)));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const aria = busy ? ('true' as const) : undefined;

  return (
    <section className="connect" aria-labelledby="connect-title" ref={sectionRef}>
      <h4 id="connect-title" className="detail__heading">
        つながる
      </h4>
      <SectionFeedbackView feedback={feedback} onOpenGroup={onOpenGroup} />
      {stateText !== undefined && (
        <p className="connect__state" tabIndex={-1}>
          {stateText}
        </p>
      )}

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
            このピアグループに接続を申請する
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
              <p className="section-hint">
                申請すると、このピアグループのメンバー（{group.memberCount}
                人）に届き、メンバーが1人ずつ賛成か反対を選びます。
                {needToDecide(group.memberCount)}人が賛成すると接続が成立します。
              </p>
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
                <button type="submit" className="button-main" aria-disabled={aria}>
                  {busy ? '送っています…' : '申請を送る'}
                </button>
                <button
                  type="button"
                  className="button-sub"
                  aria-disabled={aria}
                  onClick={() => {
                    if (busy) return;
                    setDraft('');
                    setFieldError(null);
                    setOpenForm(null);
                    openerRef.current?.focus();
                  }}
                >
                  やめる
                </button>
              </div>
            </form>
          )}
        </>
      )}

      <GroupAsForm
        guard={guard}
        selfId={selfId}
        target={{ kind: 'group', id: group.id, connectionRequests: requests }}
        open={openForm === 'group-as'}
        onToggle={(open) => setOpenForm(open ? 'group-as' : null)}
        feedback={feedback}
        onCreated={onCreated}
        onRefresh={refresh}
      />
    </section>
  );
}
