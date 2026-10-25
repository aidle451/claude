// 状態表示のアイコン。意味は主文言が伝えるため読み上げない（UI 仕様 §2.2）
import type { ConnectionStatus } from '../connection-status';

type Props = { kind: ConnectionStatus['kind'] };

export function StatusIcon({ kind }: Props) {
  return (
    <svg
      className="status__icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {kind === 'checking' && <path d="M12 3a9 9 0 1 0 9 9" />}
      {kind === 'ok' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M8 12.5l2.5 2.5L16 9.5" />
        </>
      )}
      {kind === 'db-error' && (
        <>
          <ellipse cx="12" cy="5.5" rx="7" ry="2.5" />
          <path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13" />
          <path d="M12 10v4.5" />
          <path d="M12 17.5v.01" />
        </>
      )}
      {kind === 'api-error' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 9l6 6M15 9l-6 6" />
        </>
      )}
    </svg>
  );
}
