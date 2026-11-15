// お知らせ（notifications.md §8）。詳細のペインに一覧を出す。1件ずつ折りたたみ、開いた1件だけを既読にする。
// 開くたびに作り直す（MainScreen が key を替える）ので、一覧の取得の世代はこの部品の中で数える。
// 件数の表示は MainScreen が1つの世代で持つ（beginCount で「後から始めた要求の応答」だけを使う）。
// 30秒ごとの取り直し（§8.5）は MainScreen の時計から、一覧を出している間だけ pollRef の関数を呼んでもらう
import {
  type ConnectionRequest,
  ERROR_CODE,
  type GroupConnectionRequest,
  type GroupInvitation,
  type Me,
  type Notification,
} from '@scb/shared';
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../api/client';
import { respondToConnectionRequest, respondToGroupConnectionRequest } from '../api/connections';
import { respondToInvitation } from '../api/groups';
import { fetchNotifications, markNotificationsRead } from '../api/notifications';
import { fetchMe } from '../api/session';
import { StatusView } from '../components/StatusView';
import {
  type ActionError,
  errorCode,
  isAlreadySettled,
  plainError,
  retryLaterError,
} from '../connections/action-error';
import { involvesMeAsPeer } from '../connections/view';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { LOADING, type LoadState, RETRY_HINT, RETRY_LABEL, toErrorLoad } from '../load-state';
import { applyReply, hasFreshNotices, shouldMarkReadOnOpen } from '../notifications/view';
import { shouldRefreshSearchAfterError } from '../search/refresh-on-error';
import type { ApiGuard } from './api-guard';
import { focusDetailTitle } from './focus-targets';
import { NoticeItem, type NoticeOpenTarget, type ReplyChoice } from './NoticeItem';

/** 項目ごとの返事の状態（送信中・エラー）。一覧を取り直しても同じお知らせの id に残す */
export type NoticeItemState = { busy: ReplyChoice | null; error: ActionError | null };

/** 30秒ごとの取り直しの口（一覧を出していない時は false を返し、時計は GET /me を呼ぶ） */
export type NoticesPoll = () => Promise<boolean>;

type Props = {
  guard: ApiGuard;
  /** ログイン中の自分（端・きっかけの人が自分なら「あなた」と書く） */
  selfId: string;
  /** 件数の要求を1つ始める。戻り値の関数に応答の件数を渡すと、まだ最新の要求なら件数の表示に使う */
  beginCount: () => (count: number) => void;
  /** つながり・接続・グループへの参加ができた（図を静かに取り直す。graph.md §4.2・§8.3） */
  onConnected: () => void;
  /**
   * 自分（ピア）の関係が変わる返事をした（つながりの申請・自分あての接続の申請の承認・辞退、誘いの参加・辞退）、
   * またはその返事が 409・404 で失敗した。探した結果を探し直す。メンバーとしての賛否では呼ばない（search.md §5・notifications.md §9.4）
   */
  onRelationChanged: () => void;
  onOpenGroup: (group: NoticeOpenTarget) => void;
  onOpenPeer: (peer: NoticeOpenTarget) => void;
  onClose: () => void;
  /**
   * 詳細のペインの表示の読み上げを1つ始める（読み込みを始める時に呼ぶ）。戻り値の関数に文を渡すと、
   * 始めた後に作るの結果の読み上げが入っていなければ読み上げに使う（peer-group.md §2.6.1 (3)）
   */
  beginAnnounce: () => (text: string) => void;
  /** 30秒ごとの取り直しの口を差し込む所 */
  pollRef?: RefObject<NoticesPoll | null>;
  /**
   * スマホの返事の後の「図で見る」（つながりのタブに替える。mobile.md §10・notifications.md §10）。
   * PC は null（出さない）
   */
  onViewGraph?: (() => void) | null;
};

const READ_FAILED_NOTE = 'お知らせを既読にできませんでした。閉じてからもう一度開くと、既読にし直します。';
const PENDING_WITH_GROUP_HINT =
  '先に、このピアグループとの接続の申請を取り消すか、申請が終わる（成立・不成立）のを待ってください。辞退はできます。';

function statusElementId(noticeId: string): string {
  return `notice-status-${noticeId}`;
}

function shownMessage(unread: number): string {
  return `お知らせを表示しました。${unread > 0 ? `未読は ${unread}件です。` : '未読はありません。'}`;
}

/** 誘いの返事の応答で項目を替える（状態・人数。API が既読にしたので「未読」の印も外す） */
function applyInvitation(n: Notification, res: GroupInvitation): Notification {
  if (
    n.kind !== 'group_invitation' &&
    n.kind !== 'group_invitation_accepted' &&
    n.kind !== 'group_invitation_declined'
  ) {
    return n;
  }
  return {
    ...n,
    read: true,
    actionRequired: false,
    invitation: { ...n.invitation, status: res.status },
    group: { ...n.group, memberCount: res.group.memberCount },
  };
}

/** 返事の応答（誘い・ピアどうしの申請・接続の申請）を項目に当てる */
type Reply =
  | { api: 'invitation'; res: GroupInvitation }
  | { api: 'request'; res: ConnectionRequest }
  | { api: 'group-request'; res: GroupConnectionRequest };

function applyAnyReply(n: Notification, reply: Reply): Notification {
  return reply.api === 'invitation' ? applyInvitation(n, reply.res) : applyReply(n, reply.res);
}

export function NoticesView({
  guard,
  selfId,
  beginCount,
  onConnected,
  onRelationChanged,
  onOpenGroup,
  onOpenPeer,
  onClose,
  beginAnnounce,
  pollRef,
  onViewGraph = null,
}: Props) {
  const [list, setList] = useState<LoadState<Notification[]>>(LOADING);
  // 一覧が届いた時刻（日時の「今年」の判定に使う。描画のたびに時計を読まない）
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [items, setItems] = useState<Record<string, NoticeItemState>>({});
  // 開閉はお知らせの id ごとに持つ。無い id は最初の開閉（= actionRequired）で決める（§8.2）
  const [openState, setOpenState] = useState<Record<string, boolean>>({});
  // 新しいお知らせの案内（§8.5）。一度出したら、押すか開き直すまで残す
  const [fresh, setFresh] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ id: string } | null>(null);
  // 返事で図の静かな取り直しを始めた項目（スマホで「図で見る」を出す。一覧を読み直すと消える。mobile.md §10）
  const [graphJumps, setGraphJumps] = useState<ReadonlySet<string>>(() => new Set());
  // 一覧の取得（開く・もう一度読み込む・409 の後・誘いの承認の後の取り直し）は最後に始めたものだけを使う
  const listRequests = useRequestTracker();
  // 送信中の2回目の操作を止める印（state は次の描画まで反映されないため ref でも持つ）
  const busyRef = useRef(new Set<string>());
  // 既読の要求が応答待ちの項目（同じ項目をもう一度開いても重ねて送らない。§8.3）
  const readPendingRef = useRef(new Set<string>());
  // 返事が成功した項目の結果と、成功した順の番号。一覧の取り直しの応答がその返事より前に読まれたものでも、
  // 手元の結果を古い状態で上書きしないために使う
  const answersRef = useRef(new Map<string, { reply: Reply; seq: number }>());
  const answerSeqRef = useRef(0);
  // 応答待ちの既読の要求。返事の後の GET /me は、これが終わってから送る
  // （既読の書き込みより先に件数を読むと、既読にする前の多い件数が残るため。コードレビュー C1 提案2）
  const readsRef = useRef(new Set<Promise<void>>());
  // 表示中の一覧（取り直しの比べ方に使う。§8.5）
  const shownRef = useRef<Notification[] | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    shownRef.current = list.kind === 'ok' ? list.data : null;
  }, [list]);

  /**
   * 一覧を取る。quiet は 409 の後・誘いの承認の後の取り直し（読み込み中を出さず、届いたら差し替える）。
   * focusAfter は差し替えでボタンが消えたらフォーカスを移す項目（§3.4）
   */
  const load = useCallback(
    (quiet: boolean, focusAfter: string | null = null) => {
      const isCurrent = listRequests.start();
      const setCount = beginCount();
      // 読み込みを始めた時点で読み上げの順番を取る。届く前に作るの結果の読み上げが入ったら、それを上書きしない
      const announce = quiet ? null : beginAnnounce();
      const answeredBefore = answerSeqRef.current;
      guard(fetchNotifications()).then(
        (res) => {
          if (!isCurrent()) return;
          // 取り直しを始めた後に返事が成功した項目は、応答より手元の結果のほうが新しい
          const data = res.notifications.map((n) => {
            const a = answersRef.current.get(n.id);
            return a && a.seq > answeredBefore ? applyAnyReply(n, a.reply) : n;
          });
          setList({ kind: 'ok', data });
          // 開閉は id ごとに保つ。新しく来た項目だけ最初の開閉（= actionRequired）にする（§8.2）
          setOpenState((m) => {
            const next = { ...m };
            for (const n of data) if (next[n.id] === undefined) next[n.id] = n.actionRequired;
            return next;
          });
          setLoadedAt(new Date());
          setCount(res.unreadCount);
          announce?.(shownMessage(res.unreadCount));
          if (focusAfter !== null) {
            const item = data.find((n) => n.id === focusAfter);
            // 差し替えで返事のボタンが消えたら、フォーカスはその項目の状態の文へ移す
            if (item && !item.actionRequired) setFocusRequest({ id: focusAfter });
          }
        },
        (err: unknown) => {
          if (!isCurrent() || isUnauthorized(err)) return;
          // 取り直しの失敗は、今の一覧を残す（操作の妨げにしない）
          if (!quiet) setList(toErrorLoad(err));
        },
      );
    },
    [beginAnnounce, beginCount, guard, listRequests],
  );

  // 開いた時に1回だけ取る（もう一度「お知らせ」を押した時は、MainScreen がこの部品ごと作り直す）
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  }, [load]);
  useEffect(() => {
    loadRef.current(false);
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      // 閉じた後に届いた応答で、一覧も件数も書き換えない
      mountedRef.current = false;
      listRequests.cancel();
    };
  }, [listRequests]);

  // 30秒ごとの取り直し（§8.5）。一覧を出している時だけ GET /notifications で比べ、一覧は差し替えない
  useEffect(() => {
    if (!pollRef) return;
    pollRef.current = async () => {
      const shown = shownRef.current;
      if (shown === null) return false;
      const setCount = beginCount();
      try {
        const res = await guard(fetchNotifications());
        if (!mountedRef.current) return true;
        setCount(res.unreadCount);
        if (hasFreshNotices(shown, res.notifications, busyRef.current)) setFresh(true);
      } catch {
        // 失敗しても何も出さない（次の間隔でまた呼ぶ。401 は guard がログイン画面へ戻す）
      }
      return true;
    };
    return () => {
      pollRef.current = null;
    };
  }, [beginCount, guard, pollRef]);

  // フォーカスは描画と同じ時点で移す（useLayoutEffect）。useEffect だと、結果の文が画面に入った後、フォーカスが移るまでに
  // 間が空くことがあり、その間は文だけ見えてフォーカスが元のまま（全件のテストで5回に1回落ちた原因。sprint-3-C1-dev-web-fix.md）
  useLayoutEffect(() => {
    if (focusRequest !== null) document.getElementById(statusElementId(focusRequest.id))?.focus();
  }, [focusRequest]);

  function retry() {
    setList(LOADING);
    setFresh(false);
    setGraphJumps(new Set());
    beginAnnounce()('');
    // 押したボタンが読み込み中に消えるので、ペインの見出しへ移す（errors.md §2.2）
    focusDetailTitle();
    load(false);
  }

  function setItem(id: string, next: NoticeItemState) {
    setItems((m) => ({ ...m, [id]: next }));
  }

  function isOpen(n: Notification): boolean {
    return openState[n.id] ?? n.actionRequired;
  }

  /** 見出しの行を押した。閉じている未読の項目を開いた時だけ、その1件を既読にする（§8.3） */
  function toggle(n: Notification) {
    const opening = !isOpen(n);
    setOpenState((m) => ({ ...m, [n.id]: opening }));
    if (opening && shouldMarkReadOnOpen(n, readPendingRef.current)) {
      const p = markRead(n.id);
      readsRef.current.add(p);
      void p.finally(() => readsRef.current.delete(p));
    }
  }

  async function markRead(id: string) {
    readPendingRef.current.add(id);
    const setCount = beginCount();
    try {
      const res = await guard(markNotificationsRead([id]));
      if (!mountedRef.current) return;
      setList((l) =>
        l.kind === 'ok' ? { kind: 'ok', data: l.data.map((n) => (n.id === id ? { ...n, read: true } : n)) } : l,
      );
      setCount(res.unreadCount);
      setReadFailed(false);
    } catch (err) {
      // 未読の見た目と件数はそのまま。一覧の上の一文で伝える（エラー色・再試行のボタンは出さない。FB2-6-21）
      if (mountedRef.current && !isUnauthorized(err)) setReadFailed(true);
    } finally {
      readPendingRef.current.delete(id);
    }
  }

  /** 返事の成功の後: 件数を取り直す（手元で数え直さない）。失敗しても何も出さない */
  function refreshCount() {
    // 件数の世代は送る時に始める（応答待ちの既読や一覧の取り直しより後から始めた要求として扱う）
    void Promise.allSettled([...readsRef.current]).then(() => {
      if (!mountedRef.current) return;
      const setCount = beginCount();
      guard<Me>(fetchMe()).then(
        (me) => setCount(me.unreadNotificationCount),
        () => {},
      );
    });
  }

  async function reply(n: Notification, choice: ReplyChoice, target: { api: Reply['api']; id: string }) {
    if (busyRef.current.has(n.id)) return;
    busyRef.current.add(n.id);
    setItem(n.id, { busy: choice, error: null });
    try {
      const done = await send(target, choice);
      answerSeqRef.current += 1;
      answersRef.current.set(n.id, { reply: done, seq: answerSeqRef.current });
      setList((l) =>
        l.kind === 'ok' ? { kind: 'ok', data: l.data.map((x) => (x.id === n.id ? applyAnyReply(x, done) : x)) } : l,
      );
      setItem(n.id, { busy: null, error: null });
      // 返事をして返事が要らなくなっても開いたままにする（状態の文と「見る」が見える。§8.2）
      setOpenState((m) => ({ ...m, [n.id]: true }));
      // 結果はフォーカスの移動だけで伝える（状態の文が読まれる。§3.4・§6）
      setFocusRequest({ id: n.id });
      if (isConnected(done)) {
        onConnected();
        setGraphJumps((s) => new Set(s).add(n.id));
      }
      if (changesMyRelation(done, selfId)) onRelationChanged();
      // 誘いを承認した時は、加わったグループの返事待ちの接続の申請のお知らせが届くので一覧を静かに取り直す（PG-7-36）
      if (done.api === 'invitation' && done.res.status === 'accepted') load(true);
      // 件数は GET /me で取り直す（手元で数え直さない）。一覧の取り直しより後に始めて、こちらの件数を使う
      refreshCount();
    } catch (err) {
      if (isUnauthorized(err)) return;
      // 409・404 は関係がもう変わっていたので、探した結果も今の状態にそろえる。お知らせを閉じた後でも呼ぶ（search.md §5）
      if (isMyRelationReply(n, target.api, selfId) && shouldRefreshSearchAfterError(err)) onRelationChanged();
      // 閉じた後は、項目のエラーも一覧の取り直しも要らない
      if (!mountedRef.current) return;
      const { code } = errorCode(err);
      // 404（申請・誘いがもう無い）も 409 と同じく一覧を静かに取り直す（notifications.md §10.3。T5-3-20 (4)）
      if (
        isAlreadySettled(err, [
          ERROR_CODE.INVITATION_NOT_PENDING,
          ERROR_CODE.REQUEST_NOT_PENDING,
          ERROR_CODE.ALREADY_VOTED,
        ])
      ) {
        // すでに終わっている。一覧を取り直して最新の状態にし、その項目に message を残す（PG-4-23・S3-2-21）
        setItem(n.id, { busy: null, error: plainError(err) });
        load(true, n.id);
        return;
      }
      if (code === ERROR_CODE.PENDING_REQUEST_WITH_GROUP) {
        // 項目は返事待ちのまま。取り直さない（PG-7-35 (2)）
        setItem(n.id, { busy: null, error: { ...plainError(err), hint: PENDING_WITH_GROUP_HINT } });
        return;
      }
      setItem(n.id, { busy: null, error: retryLaterError(err) });
    } finally {
      busyRef.current.delete(n.id);
    }
  }

  async function send(target: { api: Reply['api']; id: string }, choice: ReplyChoice): Promise<Reply> {
    if (target.api === 'invitation') {
      const res = await guard(respondToInvitation(target.id, choice === 'approve' ? 'accept' : 'decline'));
      return { api: 'invitation', res };
    }
    if (target.api === 'request') {
      const res = await guard(respondToConnectionRequest(target.id, choice === 'approve' ? 'accept' : 'decline'));
      return { api: 'request', res };
    }
    const res = await guard(respondToGroupConnectionRequest(target.id, choice));
    return { api: 'group-request', res };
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
      {fresh && list.kind === 'ok' && (
        <div className="notice-view__fresh-row">
          <p className="notice-view__fresh" role="status">
            新しいお知らせが届いています。
          </p>
          <button type="button" className="button-sub" onClick={retry}>
            読み込む
          </button>
        </div>
      )}
      {list.kind === 'ok' && list.data.length === 0 && <p className="notice-view__empty">お知らせはまだありません。</p>}
      {list.kind === 'ok' && loadedAt !== null && list.data.length > 0 && (
        <ol className="notice-list" aria-label="お知らせの一覧（新しい順）">
          {list.data.map((n) => (
            <NoticeItem
              key={n.id}
              notice={n}
              now={loadedAt}
              selfId={selfId}
              open={isOpen(n)}
              state={items[n.id] ?? { busy: null, error: null }}
              statusId={statusElementId(n.id)}
              onToggle={() => toggle(n)}
              onReply={(choice, target) => void reply(n, choice, target)}
              onOpenGroup={onOpenGroup}
              onOpenPeer={onOpenPeer}
              onViewGraph={onViewGraph !== null && graphJumps.has(n.id) ? onViewGraph : null}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

/** 自分（ピア）の関係が変わる返事か（探し直す。グループのメンバーとしての賛否では false） */
function changesMyRelation(reply: Reply, selfId: string): boolean {
  return reply.api !== 'group-request' || involvesMeAsPeer(reply.res, selfId);
}

/**
 * 失敗した返事が、自分（ピア）の関係の操作だったか。失敗には応答が無いので、押す前のお知らせの申請の向きで分ける
 * （接続の申請の approve・reject は、本人としての承認・辞退とメンバーとしての賛否の両方に使うため。search.md §5）
 */
function isMyRelationReply(n: Notification, api: Reply['api'], selfId: string): boolean {
  if (api !== 'group-request') return true;
  return 'groupRequest' in n && involvesMeAsPeer(n.groupRequest, selfId);
}

/** つながり・接続・参加ができた返事か（図を静かに取り直す） */
function isConnected(reply: Reply): boolean {
  return reply.res.status === 'accepted';
}
