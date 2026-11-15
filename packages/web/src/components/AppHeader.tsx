// ヘッダー。右側の操作部はメイン画面だけ「お知らせ」「ピアグループを作る」「ログイン中の人」とログアウトを置く（app-shell.md §5・§5.1）
type Session = {
  name: string;
  loggingOut: boolean;
  onLogout: () => void;
  /** 未読のお知らせの件数 */
  unread: number;
  onOpenNotices: () => void;
  onOpenCreate: () => void;
};

type Props = {
  /** ログイン中（PC の配置）なら名前と操作。ログイン前・スマホの配置では渡さない（右側を描かない） */
  session?: Session;
};

/**
 * 「お知らせ」のボタンの読み上げの名前（未読が無ければ文言のまま）。隠した文（visually-hidden）は位置を外した箱なので、
 * ブラウザは名前を組み立てる時に前に空白を入れる（「お知らせ （未読 3件）」）。名前を決まった形にするため aria-label で渡し、
 * 隠した文は置かない（名前の元を1つにする。Sprint 5 の E2E で分かり、サイクル2 で隠した文を消した。
 * app-shell.md §5.1・mobile.md §3.2 の「お知らせ（未読 3件）」）
 */
export function noticeLabel(unread: number): string | undefined {
  return unread > 0 ? `お知らせ（未読 ${unread}件）` : undefined;
}

/** 件数のバッジの数字（100件以上は「99+」。読み上げは実際の件数） */
export function badgeText(count: number): string {
  return count >= 100 ? '99+' : String(count);
}

export function AppHeader({ session }: Props) {
  return (
    <header className="app-header">
      <div className="app-header__brand">
        <h1 className="app-header__title">SCB つながりマップ</h1>
        <span className="demo-badge">デモモード</span>
      </div>
      {/* ログイン前とスマホの配置では右側を描かない（スマホは下のタブと「自分」のタブ。mobile.md §2） */}
      {session && (
        <div className="app-header__actions">
          <>
            <button
              type="button"
              className="header-button header-button--notice"
              aria-controls="detail"
              aria-label={noticeLabel(session.unread)}
              onClick={session.onOpenNotices}
            >
              <BellIcon />
              <span>お知らせ</span>
              {/* 0件の時はバッジを出さない。件数は名前（aria-label）で読む。件数が変わっても読み上げない（aria-live にしない） */}
              {session.unread > 0 && (
                <span className="count-badge" aria-hidden="true">
                  {badgeText(session.unread)}
                </span>
              )}
            </button>
            <button type="button" className="header-button" onClick={session.onOpenCreate}>
              ピアグループを作る
            </button>
            <p className="app-header__user">
              <span className="app-header__user-label">ログイン中</span>{' '}
              <span className="app-header__user-name">{session.name}</span>
            </p>
            <button
              type="button"
              className="header-button"
              // disabled にするとフォーカスがボタンから外れるため aria-disabled にする（app-shell.md §5）。
              // 送信中の2回目のクリックは呼び出し側の送信中の判定で止める
              aria-disabled={session.loggingOut}
              onClick={session.onLogout}
            >
              {session.loggingOut ? 'ログアウト中…' : 'ログアウト'}
            </button>
          </>
        </div>
      )}
    </header>
  );
}

/** 鈴の印（飾り。文字の「お知らせ」を必ず出すので読み上げない） */
function BellIcon() {
  return (
    <svg
      className="header-button__icon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </svg>
  );
}
