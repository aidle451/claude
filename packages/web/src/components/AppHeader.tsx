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
  /** ログイン中なら名前と操作。ログイン前は渡さない（右側は空） */
  session?: Session;
};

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
      <div className="app-header__actions">
        {session && (
          <>
            <button
              type="button"
              className="header-button header-button--notice"
              aria-controls="detail"
              onClick={session.onOpenNotices}
            >
              <BellIcon />
              <span>お知らせ</span>
              {/* 0件の時はバッジも隠した文も出さない。件数が変わっても読み上げない（aria-live にしない） */}
              {session.unread > 0 && (
                <>
                  <span className="count-badge" aria-hidden="true">
                    {badgeText(session.unread)}
                  </span>
                  <span className="visually-hidden">（未読 {session.unread}件）</span>
                </>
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
        )}
      </div>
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
