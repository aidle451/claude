// 起動中・起動エラー（app-shell.md §3）。
// 見出しと状態表示は起動中から起動エラーまで同じ要素を使い続け、文言だけを替える
// （再試行の後にフォーカスした見出しが消えないように。読み上げ領域を作り直さないように）
import { StatusView } from '../components/StatusView';
import type { ErrorStatus } from '../connection-status';
import { RETRY_HINT, RETRY_LABEL } from '../load-state';
import { BOOT_TITLE_ID } from './focus-targets';

type Props = {
  /** null なら起動中 */
  error: ErrorStatus | null;
  onRetry: () => void;
};

export function BootView({ error, onRetry }: Props) {
  return (
    <main className="app-main">
      <section className="status-card boot-card" aria-labelledby={BOOT_TITLE_ID}>
        <h2
          id={BOOT_TITLE_ID}
          tabIndex={-1}
          className={error ? 'status-card__title' : 'status-card__title visually-hidden'}
        >
          {error ? '画面を表示できませんでした' : '読み込み中'}
        </h2>
        {error ? (
          <StatusView state={error.kind} message={error.message} hint={RETRY_HINT} />
        ) : (
          <StatusView state="checking" message="読み込み中…" />
        )}
        {error && (
          <button type="button" className="button-main boot-card__retry" onClick={onRetry}>
            {RETRY_LABEL}
          </button>
        )}
      </section>
    </main>
  );
}
