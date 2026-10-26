// ヘッダー。右側の操作部はメイン画面だけ「ログイン中の人」とログアウトを置く（app-shell.md §5）
type Props = {
  /** ログイン中なら名前とログアウトの操作。ログイン前は渡さない（右側は空） */
  session?: { name: string; loggingOut: boolean; onLogout: () => void };
};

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
