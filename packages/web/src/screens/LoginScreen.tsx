// ログイン画面（login.md）。デモユーザーの一覧から1人を選ぶとログインする
import type { Me, PeerSummary } from '@scb/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchPeers } from '../api/peers';
import { createSession } from '../api/session';
import { StatusCard } from '../components/StatusCard';
import { StatusView } from '../components/StatusView';
import { type ConnectionStatus, type ErrorStatus, statusFromError } from '../connection-status';
import { LOADING, type LoadState, RETRY_HINT, RETRY_LABEL, isPeerNotFound, toErrorLoad } from '../load-state';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { groupBySubnet, matchesPeerFilter } from '../login/filter';
import { LOGIN_TITLE_ID } from './focus-targets';

export type LoginNotice = 'logged-out' | 'session-ended';

const NOTICE_TEXT: Record<LoginNotice, string> = {
  'logged-out': 'ログアウトしました。',
  'session-ended': 'ログインが解除されました。もう一度、一覧から選んでログインしてください。',
};

/** 件数の読み上げは入力が止まってから更新する（1文字ごとに読み上げない。login.md §3.3） */
const COUNT_ANNOUNCE_DELAY_MS = 500;

type LoginError = { status: ErrorStatus; notFound: boolean };

type Props = {
  /** 接続状態のカードに出す health の結果（ログイン画面に切り替えると決めた時点で呼び始めたもの） */
  health: Promise<ConnectionStatus>;
  notice: LoginNotice | null;
  onLoggedIn: (me: Me) => void;
};

export function LoginScreen({ health, notice, onLoggedIn }: Props) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [healthStatus, setHealthStatus] = useState<ConnectionStatus>({ kind: 'checking' });
  const [peers, setPeers] = useState<LoadState<PeerSummary[]>>(LOADING);
  const [filter, setFilter] = useState('');
  const [announcedFilter, setAnnouncedFilter] = useState('');
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [loginError, setLoginError] = useState<LoginError | null>(null);
  const [showNotice, setShowNotice] = useState(notice !== null);
  // 二重送信を止める印。state は次の描画まで反映されないため、同じ描画の中の2回目の操作も止められるように ref で持つ
  const submittingRef = useRef(false);
  const peersRequests = useRequestTracker();

  useEffect(() => {
    let active = true;
    void health.then((s) => {
      if (active) setHealthStatus(s);
    });
    return () => {
      active = false;
    };
  }, [health]);

  const requestPeers = useCallback(() => {
    const isCurrent = peersRequests.start();
    fetchPeers().then(
      (res) => {
        if (isCurrent()) setPeers({ kind: 'ok', data: res.peers });
      },
      (err: unknown) => {
        if (isCurrent()) setPeers(toErrorLoad(err));
      },
    );
  }, [peersRequests]);

  useEffect(() => {
    requestPeers();
    return () => peersRequests.cancel();
  }, [peersRequests, requestPeers]);

  useEffect(() => {
    const timer = setTimeout(() => setAnnouncedFilter(filter), COUNT_ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [filter]);

  /** 一覧を読み込み直す（「もう一度読み込む」「一覧を読み込み直す」）。押したボタンが消えるので見出しへフォーカスを移す */
  function reloadPeers() {
    setLoginError(null);
    setPeers(LOADING);
    titleRef.current?.focus();
    requestPeers();
  }

  async function login(peer: PeerSummary) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmittingId(peer.id);
    setLoginError(null);
    setShowNotice(false);
    try {
      const me = await createSession(peer.id);
      onLoggedIn(me);
    } catch (err) {
      submittingRef.current = false;
      setSubmittingId(null);
      setLoginError({ status: statusFromError(err), notFound: isPeerNotFound(toErrorLoad(err)) });
    }
  }

  const list = useMemo(() => (peers.kind === 'ok' ? peers.data : []), [peers]);
  const matched = useMemo(() => list.filter((p) => matchesPeerFilter(p, filter)), [list, filter]);
  const announcedCount = useMemo(
    () => list.filter((p) => matchesPeerFilter(p, announcedFilter)).length,
    [list, announcedFilter],
  );
  const hasPeers = peers.kind === 'ok' && list.length > 0;

  return (
    <>
      <div className="notice-band" role="status">
        {showNotice && notice !== null && <p className="notice-band__text">{NOTICE_TEXT[notice]}</p>}
      </div>
      <main className="login-main">
        <section className="login-card" aria-labelledby={LOGIN_TITLE_ID}>
          <h2 id={LOGIN_TITLE_ID} className="login-card__title" tabIndex={-1} ref={titleRef}>
            デモユーザーを選んでログイン
          </h2>
          <p className="login-card__lead">
            これはデモです。パスワードは不要で、一覧から選んだ人としてログインします。
          </p>

          {hasPeers && (
            <div className="login-filter">
              <label htmlFor="login-filter" className="login-filter__label">
                名前・所属で絞り込む
              </label>
              <input
                id="login-filter"
                className="login-filter__input"
                type="search"
                autoComplete="off"
                aria-describedby="login-filter-example"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                onKeyDown={(e) => {
                  // 入力のたびに絞るので、Enter で何かを送信しない
                  if (e.key === 'Enter') e.preventDefault();
                }}
              />
              <p id="login-filter-example" className="login-filter__example">
                例: 山田
              </p>
              <p className="login-count" role="status">
                {list.length}人中 {announcedCount}人を表示
              </p>
            </div>
          )}

          <div className="login-error" role="alert">
            {loginError && (
              <>
                <p className="login-error__message">{loginError.status.message}</p>
                <p className="login-error__hint">
                  {loginError.notFound
                    ? '一覧が古くなっている可能性があります。「一覧を読み込み直す」を押してください'
                    : 'しばらくしてから、もう一度選んでください'}
                </p>
                {loginError.notFound && (
                  <button type="button" className="button-sub" onClick={reloadPeers}>
                    一覧を読み込み直す
                  </button>
                )}
              </>
            )}
          </div>

          <PeersStatus peers={peers} />
          {peers.kind === 'error' && (
            <button type="button" className="button-retry" onClick={reloadPeers}>
              {RETRY_LABEL}
            </button>
          )}

          {peers.kind === 'ok' && list.length === 0 && (
            <p className="login-empty">
              表示できる人がいません。デモ用のデータが入っているか、開発担当の方に確認してください。
            </p>
          )}
          {hasPeers && matched.length === 0 && (
            <p className="login-empty">「{filter}」に当てはまる人はいません</p>
          )}
          {hasPeers &&
            groupBySubnet(matched).map((g) => (
              <section key={g.subnet} className="peer-group" aria-label={g.subnet}>
                <h3 className="peer-group__title">
                  {g.subnet}（{g.peers.length}人）
                </h3>
                <ul className="peer-list">
                  {g.peers.map((p) => (
                    <li key={p.id}>
                      <PeerOption
                        peer={p}
                        busy={submittingId !== null}
                        submitting={submittingId === p.id}
                        onSelect={() => void login(p)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </section>
        <StatusCard status={healthStatus} />
      </main>
    </>
  );
}

/** 一覧の状態表示。読み上げ領域を作り直さないよう、1つの要素で中身だけを替える */
function PeersStatus({ peers }: { peers: LoadState<PeerSummary[]> }) {
  return (
    <StatusView
      state={peers.kind === 'error' ? peers.state : peers.kind === 'loading' ? 'checking' : 'idle'}
      message={peers.kind === 'error' ? peers.message : '一覧を読み込み中…'}
      hint={peers.kind === 'error' ? RETRY_HINT : undefined}
    />
  );
}

type OptionProps = { peer: PeerSummary; busy: boolean; submitting: boolean; onSelect: () => void };

function PeerOption({ peer, busy, submitting, onSelect }: OptionProps) {
  // 送信中は disabled ではなく aria-disabled にする（disabled だと押したボタンからフォーカスが外れるため。login.md §3.2）
  const sub = submitting ? 'ログインしています…' : peer.affiliation.trim();
  return (
    <button
      type="button"
      className="peer-option"
      aria-disabled={busy ? 'true' : undefined}
      onClick={() => {
        if (!busy) onSelect();
      }}
    >
      <span className="peer-option__name">{peer.name}</span>
      {sub !== '' && (
        <>
          {' '}
          <span className="peer-option__sub">{sub}</span>
        </>
      )}
    </button>
  );
}
