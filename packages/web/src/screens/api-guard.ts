/** 401 をアプリ全体の「ログイン画面へ戻す」につなぐための包み（app-shell.md §7）。ログイン後の API はすべてこれを通す */
export type ApiGuard = <T>(request: Promise<T>) => Promise<T>;
