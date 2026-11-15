// アプリ全体の画面の切り替え（app-shell.md）。起動中・起動エラー・ログイン・メインのどれか1つを出す
import type { Me } from '@scb/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { isUnauthorized } from './api/client';
import { deleteSession, fetchMe } from './api/session';
import { AlertBand } from './components/AlertBand';
import { AppHeader } from './components/AppHeader';
import { type ConnectionStatus, type ErrorStatus, statusFromError } from './connection-status';
import { startHealthCheck } from './health-check';
import { useIsPc } from './hooks/useIsPc';
import { useRequestTracker } from './hooks/useRequestTracker';
import { BootView } from './screens/BootView';
import { BOOT_TITLE_ID, GRAPH_CENTER_TITLE_ID, LOGIN_TITLE_ID, focusById } from './screens/focus-targets';
import { type LoginNotice, LoginScreen } from './screens/LoginScreen';
import type { ApiGuard } from './screens/api-guard';
import { type MainControl, MainScreen } from './screens/MainScreen';
import './screens/screens.css';
import './screens/groups.css';
import './screens/connect.css';
import './screens/search.css';
import './screens/mobile.css';

type AppState =
  | { screen: 'boot' }
  | { screen: 'boot-error'; error: ErrorStatus }
  | { screen: 'login'; notice: LoginNotice | null; health: Promise<ConnectionStatus> }
  | { screen: 'main'; me: Me; unread: number };

type LogoutState = { sending: boolean; error: ErrorStatus | null };

const LOGOUT_IDLE: LogoutState = { sending: false, error: null };
const LOGOUT_HINT = 'ログアウトはまだ終わっていません。しばらくしてから、もう一度「ログアウト」を押してください';

/** ログイン画面へ切り替える状態。接続状態のカードの health は、切り替えると決めた時点で呼び始める */
function loginState(notice: LoginNotice | null): AppState {
  return { screen: 'login', notice, health: startHealthCheck() };
}

export default function App() {
  const [state, setState] = useState<AppState>({ screen: 'boot' });
  const [logout, setLogout] = useState<LogoutState>(LOGOUT_IDLE);
  // 次の描画の後にフォーカスを移す見出しの id（画面が切り替わるとフォーカスしていた要素が消えるため。app-shell.md §4）
  const focusNext = useRef<string | null>(null);
  // 起動の確認の要求（再試行や StrictMode の二重実行で、古い応答を捨てるため）
  const bootRequests = useRequestTracker();
  // ログインの番号。ログアウト・401 の後に、前のログインで出した要求の 401 が届いても画面を書き換えない
  const sessionGen = useRef(0);
  // ヘッダーの「お知らせ」「ピアグループを作る」から、メイン画面の詳細のペインを切り替える口
  const mainControl = useRef<MainControl | null>(null);
  // スマホの配置ではヘッダーの右側を描かない（お知らせは下のタブ、作る・ログイン中の人・ログアウトは「自分」のタブ。mobile.md §2）
  const isPc = useIsPc();

  const enterMain = useCallback((me: Me) => {
    sessionGen.current++;
    setLogout(LOGOUT_IDLE);
    // 未読の件数はログイン・画面を開いた時の Me の値から始める（notifications.md §3.3）
    setState({ screen: 'main', me, unread: me.unreadNotificationCount });
  }, []);

  /** 未読の件数を替える。ログインし直した後に前のログインの応答で書き換えないよう、同じ人の時だけ */
  const setUnread = useCallback((peerId: string, count: number) => {
    setState((s) => (s.screen === 'main' && s.me.peer.id === peerId ? { ...s, unread: count } : s));
  }, []);

  const enterLogin = useCallback((notice: LoginNotice | null) => {
    sessionGen.current++;
    setLogout(LOGOUT_IDLE);
    setState(loginState(notice));
  }, []);

  const runBoot = useCallback(
    (retried: boolean) => {
      const isCurrent = bootRequests.start();
      fetchMe().then(
        (me) => {
          if (!isCurrent()) return;
          // 開いた直後はブラウザの既定に任せ、再試行の後だけ見出しへ移す（見出しが消えるため）
          if (retried) focusNext.current = GRAPH_CENTER_TITLE_ID;
          enterMain(me);
        },
        (err: unknown) => {
          if (!isCurrent()) return;
          if (isUnauthorized(err)) {
            if (retried) focusNext.current = LOGIN_TITLE_ID;
            enterLogin(null);
            return;
          }
          // 401 以外の失敗ではログイン画面を出さない（/peers・/session・/health を呼ばない。S1-1-28）
          setState({ screen: 'boot-error', error: statusFromError(err) });
        },
      );
    },
    [bootRequests, enterLogin, enterMain],
  );

  useEffect(() => {
    runBoot(false);
    return () => bootRequests.cancel();
  }, [bootRequests, runBoot]);

  useEffect(() => {
    const id = focusNext.current;
    if (id === null) return;
    focusNext.current = null;
    focusById(id);
  }, [state]);

  /** 起動エラーからの再試行。見出しは同じ要素のまま残るので、押した直後に見出しへ移す */
  function retryBoot() {
    setState({ screen: 'boot' });
    focusById(BOOT_TITLE_ID);
    runBoot(true);
  }

  function onLoggedIn(me: Me) {
    focusNext.current = GRAPH_CENTER_TITLE_ID;
    enterMain(me);
  }

  /** ログイン後の API の 401 は、どの部品から呼んだものでもログイン画面へ戻す（S1-1-24） */
  const guard: ApiGuard = useCallback(
    <T,>(request: Promise<T>): Promise<T> => {
      const gen = sessionGen.current;
      return request.catch((err: unknown) => {
        if (isUnauthorized(err) && gen === sessionGen.current) {
          focusNext.current = LOGIN_TITLE_ID;
          enterLogin('session-ended');
        }
        throw err;
      });
    },
    [enterLogin],
  );

  async function onLogout() {
    if (logout.sending) return;
    const gen = sessionGen.current;
    setLogout({ sending: true, error: null });
    try {
      await deleteSession();
      if (gen !== sessionGen.current) return;
      focusNext.current = LOGIN_TITLE_ID;
      enterLogin('logged-out');
    } catch (err) {
      // Cookie が残っている可能性があるので、ログイン中の画面のまま失敗を知らせる（S1-1-22）
      if (gen === sessionGen.current) setLogout({ sending: false, error: statusFromError(err) });
    }
  }

  const screen = state.screen;
  return (
    <div className="app" data-screen={screen} data-layout={isPc ? 'pc' : 'mobile'}>
      <AppHeader
        session={
          state.screen === 'main' && isPc
            ? {
                name: state.me.peer.name,
                loggingOut: logout.sending,
                onLogout: () => void onLogout(),
                unread: state.unread,
                onOpenNotices: () => mainControl.current?.openNotices(),
                onOpenCreate: () => mainControl.current?.openCreate(),
              }
            : undefined
        }
      />
      {(state.screen === 'boot' || state.screen === 'boot-error') && (
        <BootView error={state.screen === 'boot-error' ? state.error : null} onRetry={retryBoot} />
      )}
      {state.screen === 'login' && <LoginScreen health={state.health} notice={state.notice} onLoggedIn={onLoggedIn} />}
      {state.screen === 'main' && (
        <>
          <AlertBand
            error={logout.error}
            hint={LOGOUT_HINT}
            onClose={() => setLogout((l) => ({ ...l, error: null }))}
          />
          {/* 自分が変わったら作り直す（中心・選択・詳細を前の人のまま残さない。コードレビュー C2 提案1） */}
          <MainScreen
            key={state.me.peer.id}
            me={state.me}
            guard={guard}
            onUnreadChange={(count) => setUnread(state.me.peer.id, count)}
            controlRef={mainControl}
            unread={state.unread}
            session={{ loggingOut: logout.sending, onLogout: () => void onLogout() }}
          />
        </>
      )}
    </div>
  );
}
