// 「ピアグループとして申請する」（connections.md §4。PG-7-31）。相手の詳細で、あなたが入っているピアグループを
// 申請する側に選んで申請する。開くたびに GET /peers/<自分> を呼び、その groups から選ぶ
import {
  type CreateGroupConnectionRequestRequest,
  ERROR_CODE,
  type GroupConnectionRequest,
  type PeerGroupSummary,
} from '@scb/shared';
import { useEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../../api/client';
import { createGroupConnectionRequest } from '../../api/connections';
import { fetchPeerDetail } from '../../api/peers';
import { StatusView } from '../../components/StatusView';
import { errorCode, isUnreachable, plainError } from '../../connections/action-error';
import { messageError, normalizeMessage } from '../../connections/message';
import { type GroupAsTarget, groupAsOptions, needToDecide, voteLines } from '../../connections/view';
import { LOADING, type LoadState, RETRY_LABEL, toErrorLoad } from '../../load-state';
import type { ApiGuard } from '../api-guard';
import { MessageField } from '../MessageField';
import { sendFailure } from './send-failure';
import type { SectionFeedback } from './useSectionFeedback';

export const GROUP_AS_FORM_ID = 'group-as-form';

type Props = {
  guard: ApiGuard;
  selfId: string;
  target: GroupAsTarget;
  open: boolean;
  onToggle: (open: boolean) => void;
  feedback: SectionFeedback;
  /** 申請できた（相手がグループなら、その詳細の「接続の申請」の先頭に足す） */
  onCreated: (request: GroupConnectionRequest) => void;
  /** 相手がグループの時の、詳細の静かな取り直し（409 の後） */
  onRefresh?: () => Promise<unknown>;
};

const LOAD_HINT = 'しばらくしてから、「もう一度読み込む」を押してください';

/**
 * 送った後の賛否の数の文（§4.3。例「賛成 1・反対 0（メンバー 4人）。3人が賛成すると相手に届きます（あと 2人）。」）。
 * 側がピア（1人のグループからピアへの申請で、すぐに段階 to になった時）は「〜さんの返事を待っています。」の行をそのまま使う
 * （connections.md §5 の「側がピア」の行。側の名前と数の行が無いので、グループの形に当てはめると文が消えるため）
 */
function votesSummary(request: GroupConnectionRequest, selfId: string): string {
  const lines = voteLines(request, selfId, { withMyVote: false });
  const side = request.votes.side === 'from' ? request.from : request.to;
  if (side.kind === 'peer') return lines.join('');
  const [, count, ...rest] = lines;
  return count === undefined ? '' : `${count}。${rest.join('')}`;
}

export function GroupAsForm({ guard, selfId, target, open, onToggle, feedback, onCreated, onRefresh }: Props) {
  const [myGroups, setMyGroups] = useState<LoadState<PeerGroupSummary[]>>(LOADING);
  const [chosen, setChosen] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const formRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const loadSeq = useRef(0);
  // 読み込みが終わったら、最初の選択肢（無ければその文）へフォーカスを移す
  const [focusFirst, setFocusFirst] = useState(0);

  function load() {
    const seq = ++loadSeq.current;
    setMyGroups(LOADING);
    guard(fetchPeerDetail(selfId)).then(
      (me) => {
        if (seq !== loadSeq.current || !feedback.isMounted()) return;
        setMyGroups({ kind: 'ok', data: me.groups });
        setFocusFirst((n) => n + 1);
      },
      (err: unknown) => {
        if (seq !== loadSeq.current || !feedback.isMounted() || isUnauthorized(err)) return;
        setMyGroups(toErrorLoad(err));
        setFocusFirst((n) => n + 1);
      },
    );
  }

  useEffect(() => {
    if (focusFirst === 0) return;
    const form = formRef.current;
    form?.querySelector<HTMLElement>('input[type="radio"], .group-as__message, .button-retry')?.focus();
  }, [focusFirst]);

  function toggle() {
    const next = !open;
    onToggle(next);
    // 開くたびに呼ぶ（誘いを承認した・グループを作った直後でも最新になる。§4.1）
    if (next) load();
  }

  const options = myGroups.kind === 'ok' ? groupAsOptions(myGroups.data, target) : { options: [], pendingWith: [] };
  const selected = options.options.find((g) => g.id === chosen) ?? options.options[0] ?? null;

  async function send() {
    if (busyRef.current || selected === null) return;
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
    const body: CreateGroupConnectionRequestRequest = {
      fromGroupId: selected.id,
      ...(target.kind === 'peer' ? { toPeerId: target.id } : { toGroupId: target.id }),
      message: normalizeMessage(draft),
    };
    const view = { id: selected.id, name: selected.name };
    try {
      const res = await guard(createGroupConnectionRequest(body));
      if (!feedback.isMounted()) return;
      setDraft('');
      onToggle(false);
      onCreated(res);
      const head = `ピアグループ「${selected.name}」として申請しました。`;
      const text =
        res.stage === 'from'
          ? `${head}今は「${selected.name}」のメンバーの賛否を集めています。${votesSummary(res, selfId)}`
          : `${head}メンバーはあなただけなので、すぐに相手に届きました。${votesSummary(res, selfId)}`;
      feedback.succeed({ text, viewGroup: view });
    } catch (e) {
      if (isUnauthorized(e) || !feedback.isMounted()) return;
      const { code } = errorCode(e);
      if (code === ERROR_CODE.ALREADY_CONNECTED) {
        feedback.fail({ ...plainError(e), hint: '選んだピアグループと相手は、すでに接続しています。' });
      } else if (code === ERROR_CODE.REQUEST_ALREADY_PENDING) {
        feedback.fail({
          ...plainError(e),
          hint: `選んだピアグループと相手の間に、返事を待っている申請があります。「${selected.name}」の詳細の「接続の申請」で確かめられます。`,
          viewGroup: view,
        });
        if (onRefresh) {
          const d = await onRefresh();
          if (feedback.isMounted() && d === null) feedback.refreshFailed();
        }
      } else if (
        code === ERROR_CODE.CONNECT_OWN_GROUP ||
        code === ERROR_CODE.REQUEST_SELF ||
        errorCode(e).status === 403
      ) {
        feedback.fail(plainError(e));
      } else {
        feedback.fail(sendFailure(e, isUnreachable(e)));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const memberCount = selected?.memberCount ?? 0;
  const hint =
    memberCount <= 1
      ? '選んだグループのメンバーはあなただけなので、すぐに相手に届きます。'
      : `申請は、まず選んだグループのメンバーの賛否を集めます。あなたの賛成を1人と数え、${needToDecide(memberCount)}人が賛成すると相手に届きます。`;

  return (
    <>
      <button
        type="button"
        className="button-sub connect__toggle"
        aria-expanded={open}
        aria-controls={GROUP_AS_FORM_ID}
        ref={toggleRef}
        onClick={toggle}
      >
        ピアグループとして申請する
      </button>
      {open && (
        <div id={GROUP_AS_FORM_ID} className="connect__form group-as" ref={formRef}>
          <StatusView
            state={myGroups.kind === 'error' ? myGroups.state : myGroups.kind === 'loading' ? 'checking' : 'idle'}
            message={myGroups.kind === 'error' ? myGroups.message : 'あなたのピアグループを読み込み中…'}
            hint={myGroups.kind === 'error' ? LOAD_HINT : undefined}
          />
          {myGroups.kind === 'error' && (
            <button
              type="button"
              className="button-retry"
              onClick={() => {
                toggleRef.current?.focus();
                load();
              }}
            >
              {RETRY_LABEL}
            </button>
          )}
          {myGroups.kind === 'ok' && myGroups.data.length === 0 && (
            <p className="group-as__message" tabIndex={-1}>
              あなたはまだどのピアグループにも入っていません。ヘッダーの「ピアグループを作る」から作れます。
            </p>
          )}
          {myGroups.kind === 'ok' && myGroups.data.length > 0 && options.options.length === 0 && (
            <p className="group-as__message" tabIndex={-1}>
              申請する側に選べるピアグループがありません（相手が入っているグループ・相手のグループ自身は選べません）。
              {options.pendingWith
                .map((g) => `「${g.name}」との申請は、下の「接続の申請」で返事を待っています。`)
                .join('')}
            </p>
          )}
          {selected !== null && (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              <fieldset className="group-as__choices">
                <legend className="form-field__label">どのピアグループとして申請しますか</legend>
                {options.options.map((g) => (
                  <label key={g.id} className="group-as__choice">
                    <input
                      type="radio"
                      name="group-as"
                      value={g.id}
                      checked={g.id === selected.id}
                      aria-describedby="group-as-hint"
                      onChange={() => setChosen(g.id)}
                    />
                    {g.name}（メンバー {g.memberCount}人）
                  </label>
                ))}
              </fieldset>
              <p id="group-as-hint" className="section-hint">
                {hint}
              </p>
              <MessageField
                id="group-as-message"
                value={draft}
                onChange={(v) => {
                  setDraft(v);
                  if (fieldError !== null) setFieldError(messageError(v));
                }}
                error={fieldError}
                inputRef={messageRef}
              />
              <div className="connect__buttons">
                <button type="submit" className="button-main" aria-disabled={busy ? 'true' : undefined}>
                  {busy ? '送っています…' : 'グループとして申請を送る'}
                </button>
                <button
                  type="button"
                  className="button-sub"
                  aria-disabled={busy ? 'true' : undefined}
                  onClick={() => {
                    if (busy) return;
                    setDraft('');
                    setFieldError(null);
                    onToggle(false);
                    toggleRef.current?.focus();
                  }}
                >
                  やめる
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </>
  );
}
