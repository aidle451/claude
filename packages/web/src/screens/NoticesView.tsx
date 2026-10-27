// お知らせ（notifications.md）。詳細のペインに一覧を出し、表示した直後に返事待ちの誘い以外の未読を既読にする。
// 開くたびに作り直す（MainScreen が key を替える）ので、一覧の取得・既読の一連の要求の世代はこの部品の中で数える。
// 件数の表示は MainScreen が1つの世代で持つ（beginCount で「後から始めた要求の応答」だけを使う）
import { ERROR_CODE, type GroupInvitation, type Me, type Notification, type PeerGroupSummary } from '@scb/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError, isUnauthorized } from '../api/client';
import { respondToInvitation } from '../api/groups';
import { fetchNotifications, markNotificationsRead } from '../api/notifications';
import { fetchMe } from '../api/session';
import { StatusView } from '../components/StatusView';
import { statusFromError } from '../connection-status';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { LOADING, type LoadState, RETRY_HINT, RETRY_LABEL, toErrorLoad } from '../load-state';
import { idsToMarkRead, isPendingInvitation, noticeView } from '../notifications/view';
import type { ApiGuard } from './api-guard';
import { focusDetailTitle } from './focus-targets';

type Answer = 'accept' | 'decline';

/** 項目ごとの返事の状態（送信中・エラー）。一覧を取り直しても同じお知らせの id に残す */
type ItemState = { busy: Answer | null; error: { message: string; hint: string | null } | null };

type Props = {
  guard: ApiGuard;
  /** 件数の要求を1つ始める。戻り値の関数に応答の件数を渡すと、まだ最新の要求なら件数の表示に使う */
  beginCount: () => (count: number) => void;
  /** 誘いを承認した（図を静かに取り直す。graph.md §4.2） */
  onAccepted: () => void;
  onOpenGroup: (group: PeerGroupSummary) => void;
  onClose: () => void;
  /**
   * 詳細のペインの表示の読み上げを1つ始める（読み込みを始める時に呼ぶ）。戻り値の関数に文を渡すと、
   * 始めた後に作るの結果の読み上げが入っていなければ読み上げに使う（peer-group.md §2.6.1 (3)）
   */
  beginAnnounce: () => (text: string) => void;
};

const READ_FAILED_NOTE = 'お知らせを既読にできませんでした。次にお知らせを開いた時に、もう一度既読にします。';

function statusElementId(noticeId: string): string {
  return `notice-status-${noticeId}`;
}

function shownMessage(unread: number): string {
  return `お知らせを表示しました。${unread > 0 ? `未読は ${unread}件です。` : '未読はありません。'}`;
}

/** 返事の応答で項目を替える（状態・人数。API が既読にしたので「未読」の印も外す） */
function applyAnswer(list: Notification[], noticeId: string, res: GroupInvitation): Notification[] {
  return list.map((n) =>
    n.id === noticeId && n.invitation
      ? {
          ...n,
          read: true,
          invitation: { ...n.invitation, status: res.status },
          group: { ...n.group, memberCount: res.group.memberCount },
        }
      : n,
  );
}

export function NoticesView({ guard, beginCount, onAccepted, onOpenGroup, onClose, beginAnnounce }: Props) {
  const [list, setList] = useState<LoadState<Notification[]>>(LOADING);
  // 一覧が届いた時刻（日時の「今年」の判定に使う。描画のたびに時計を読まない）
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [items, setItems] = useState<Record<string, ItemState>>({});
  const [focusRequest, setFocusRequest] = useState<{ id: string } | null>(null);
  // 一覧の取得（開く・もう一度読み込む・409 の後の取り直し）と既読の一連の要求は、それぞれ最後に始めたものだけを使う
  const listRequests = useRequestTracker();
  const readChains = useRequestTracker();
  // 送信中の2回目の操作を止める印（state は次の描画まで反映されないため ref でも持つ）
  const busyRef = useRef(new Set<string>());
  // 返事が成功した項目の結果と、成功した順の番号。一覧の取り直しの応答がその返事より前に読まれたものでも、
  // 手元の結果を古い状態で上書きしないために使う（コードレビュー C1 提案）
  const answersRef = useRef(new Map<string, { res: GroupInvitation; seq: number }>());
  const answerSeqRef = useRef(0);
  // 進行中の既読の一連の要求（終わると解決する）。返事の後の GET /me は、これが終わってから送る
  // （既読の書き込みより先に件数を読むと、自動で既読にした分を含む古い件数が残るため。コードレビュー C1 提案）
  const readChainRef = useRef<Promise<void>>(Promise.resolve());

  const markRead = useCallback(
    async (notices: Notification[]) => {
      const chunks = idsToMarkRead(notices);
      if (chunks.length === 0) return;
      const isCurrent = readChains.start();
      for (let i = 0; i < chunks.length; i += 1) {
        if (!isCurrent()) return;
        // 件数の表示に使うのは、一連の要求の最後の応答だけ（notifications.md §3.1）
        const setCount = i === chunks.length - 1 ? beginCount() : null;
        try {
          const res = await guard(markNotificationsRead(chunks[i]!));
          if (setCount && isCurrent()) setCount(res.unreadCount);
        } catch (err) {
          // 失敗しても件数の表示は変えず、一覧はそのまま使える。残りは送らない（次に開いた時にもう一度既読にする）
          if (isCurrent() && !isUnauthorized(err)) setReadFailed(true);
          return;
        }
      }
    },
    [beginCount, guard, readChains],
  );

  /** 一覧を取る。quiet は 409 の後の取り直し（読み込み中を出さず、届いたら差し替える） */
  const load = useCallback(
    (quiet: boolean, focusAfter: string | null = null) => {
      const isCurrent = listRequests.start();
      const setCount = beginCount();
      // 読み込みを始めた時点で読み上げの順番を取る。届く前に作るの結果の読み上げが入ったら、それを上書きしない
      const announce = beginAnnounce();
      const answeredBefore = answerSeqRef.current;
      guard(fetchNotifications()).then(
        (res) => {
          if (!isCurrent()) return;
          // 取り直しを始めた後に返事が成功した項目は、応答より手元の結果のほうが新しい
          let data = res.notifications;
          for (const [id, a] of answersRef.current) {
            if (a.seq > answeredBefore) data = applyAnswer(data, id, a.res);
          }
          setList({ kind: 'ok', data });
          setLoadedAt(new Date());
          setCount(res.unreadCount);
          if (!quiet) announce(shownMessage(res.unreadCount));
          if (focusAfter !== null) {
            const item = data.find((n) => n.id === focusAfter);
            // 差し替えで返事のボタンが消えたら、フォーカスはその項目の状態の文へ移す（§3.4）
            if (item && !isPendingInvitation(item)) setFocusRequest({ id: focusAfter });
          }
          readChainRef.current = markRead(data);
        },
        (err: unknown) => {
          if (!isCurrent() || isUnauthorized(err)) return;
          // 取り直しの失敗は、今の一覧を残す（操作の妨げにしない）
          if (!quiet) setList(toErrorLoad(err));
        },
      );
    },
    [beginAnnounce, beginCount, guard, listRequests, markRead],
  );

  // 開いた時に1回だけ取る（もう一度「お知らせ」を押した時は、MainScreen がこの部品ごと作り直す）
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);
  useEffect(() => {
    loadRef.current(false);
  }, []);
  useEffect(
    () => () => {
      // 閉じた後に届いた応答で、一覧も件数も書き換えない。既読の残りも送らない
      listRequests.cancel();
      readChains.cancel();
    },
    [listRequests, readChains],
  );

  useEffect(() => {
    if (focusRequest !== null) document.getElementById(statusElementId(focusRequest.id))?.focus();
  }, [focusRequest]);

  function retry() {
    setList(LOADING);
    beginAnnounce()('');
    // 押したボタンが読み込み中に消えるので、ペインの見出しへ移す（errors.md §2.2）
    focusDetailTitle();
    load(false);
  }

  function setItem(id: string, next: ItemState) {
    setItems((m) => ({ ...m, [id]: next }));
  }

  async function answer(n: Notification, choice: Answer) {
    if (!n.invitation || busyRef.current.has(n.id)) return;
    busyRef.current.add(n.id);
    setItem(n.id, { busy: choice, error: null });
    try {
      const res = await guard(respondToInvitation(n.invitation.id, choice));
      answerSeqRef.current += 1;
      answersRef.current.set(n.id, { res, seq: answerSeqRef.current });
      setList((l) => (l.kind === 'ok' ? { kind: 'ok', data: applyAnswer(l.data, n.id, res) } : l));
      setItem(n.id, { busy: null, error: null });
      // 結果はフォーカスの移動だけで伝える（状態の文が読まれる。§3.4・§6）
      setFocusRequest({ id: n.id });
      // 件数を取り直す。失敗しても件数の表示は変えず、何も出さない（401 だけはアプリ全体の規則）
      // 進行中の既読の要求が終わってから送る（件数の世代はその時に始める）
      void readChainRef.current.then(() => {
        const setCount = beginCount();
        guard<Me>(fetchMe()).then(
          (me) => setCount(me.unreadNotificationCount),
          () => {},
        );
      });
      if (res.status === 'accepted') onAccepted();
    } catch (err) {
      if (isUnauthorized(err)) return;
      const message = statusFromError(err).message;
      const code = err instanceof ApiClientError ? err.code : null;
      const status = err instanceof ApiClientError ? err.status : 0;
      if (code === ERROR_CODE.INVITATION_NOT_PENDING) {
        // すでに返事をしている。一覧を取り直して最新の状態にし、その項目に message を残す（PG-4-23）
        setItem(n.id, { busy: null, error: { message, hint: null } });
        load(true, n.id);
        return;
      }
      const hint = status === 403 || status === 404 ? null : 'しばらくしてから、もう一度押してください';
      setItem(n.id, { busy: null, error: { message, hint } });
    } finally {
      busyRef.current.delete(n.id);
    }
  }

  return (
    <div className="notice-view">
      <div className="notice-view__tools">
        <button type="button" className="button-sub" onClick={onClose}>
          閉じる
        </button>
      </div>
      <StatusView
        state={list.kind === 'error' ? list.state : list.kind === 'loading' ? 'checking' : 'idle'}
        message={list.kind === 'error' ? list.message : 'お知らせを読み込み中…'}
        hint={list.kind === 'error' ? RETRY_HINT : undefined}
      />
      {list.kind === 'error' && (
        <button type="button" className="button-retry" onClick={retry}>
          {RETRY_LABEL}
        </button>
      )}
      <p className="notice-view__note" role="status">
        {readFailed ? READ_FAILED_NOTE : ''}
      </p>
      {list.kind === 'ok' && list.data.length === 0 && <p className="notice-view__empty">お知らせはまだありません。</p>}
      {list.kind === 'ok' && loadedAt !== null && list.data.length > 0 && (
        <ol className="notice-list" aria-label="お知らせの一覧（新しい順）">
          {list.data.map((n) => (
            <NoticeItem
              key={n.id}
              notice={n}
              now={loadedAt}
              state={items[n.id] ?? { busy: null, error: null }}
              onAnswer={(choice) => void answer(n, choice)}
              onOpenGroup={() => onOpenGroup(n.group)}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

type ItemProps = {
  notice: Notification;
  now: Date;
  state: ItemState;
  onAnswer: (choice: Answer) => void;
  onOpenGroup: () => void;
};

function NoticeItem({ notice, now, state, onAnswer, onOpenGroup }: ItemProps) {
  const v = noticeView(notice, now);
  const kind: string = notice.kind;
  const busy = state.busy !== null;
  const accepted = notice.invitation?.status === 'accepted';
  return (
    <li className="notice" data-kind={kind} data-unread={notice.read ? undefined : 'true'}>
      <div className="notice__head">
        {v.badges.map((b) => (
          <span key={b} className={b === '未読' ? 'notice__badge notice__badge--unread' : 'notice__badge'}>
            {b}
          </span>
        ))}
        <span className="notice__kind">{v.kindLabel}</span>
        <time className="notice__time" dateTime={notice.createdAt}>
          {v.time}
        </time>
      </div>
      <p className="notice__text">{v.text}</p>
      {v.sub !== null && <p className="notice__sub">{v.sub}</p>}
      {kind === 'group_invitation' && (
        <div className="notice__result" role="alert">
          {state.error && (
            <>
              <p className="notice__result-message">{state.error.message}</p>
              {state.error.hint !== null && <p className="notice__result-hint">{state.error.hint}</p>}
            </>
          )}
        </div>
      )}
      {v.actions && (
        <div className="notice__actions">
          {/* 送信中も disabled にしない（押したボタンからフォーカスが外れるため。app-shell.md §5） */}
          <button
            type="button"
            className="button-main"
            aria-disabled={busy ? 'true' : undefined}
            onClick={() => {
              if (!busy) onAnswer('accept');
            }}
          >
            {state.busy === 'accept' ? '参加しています…' : '参加する'}
          </button>
          <button
            type="button"
            className="button-sub"
            aria-disabled={busy ? 'true' : undefined}
            onClick={() => {
              if (!busy) onAnswer('decline');
            }}
          >
            {state.busy === 'decline' ? '辞退しています…' : '辞退する'}
          </button>
        </div>
      )}
      {v.status !== null && (
        <p
          id={statusElementId(notice.id)}
          className={accepted ? 'notice__status notice__status--accepted' : 'notice__status'}
          tabIndex={-1}
        >
          <span className="notice__status-icon" aria-hidden="true">
            {accepted ? '✓' : '―'}
          </span>
          {v.status}
        </p>
      )}
      {v.groupButton !== null && (
        <button type="button" className="button-sub notice__open" onClick={onOpenGroup}>
          {v.groupButton}
        </button>
      )}
    </li>
  );
}
