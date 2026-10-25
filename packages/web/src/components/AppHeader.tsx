// ヘッダー。Sprint 1 で右側の操作部（通知・ユーザー切替）を足す前提の構造（UI 仕様 §5）
export function AppHeader() {
  return (
    <header className="app-header">
      <div className="app-header__brand">
        <h1 className="app-header__title">SCB つながりマップ</h1>
        <span className="demo-badge">デモモード</span>
      </div>
      <div className="app-header__actions" />
    </header>
  );
}
