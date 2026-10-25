// 接続状態のカード。role="status" の入れ物は常に置き、中身だけ入れ替える（UI 仕様 §3）
import type { ConnectionStatus } from '../connection-status';
import { StatusIcon } from './StatusIcon';

const HINT = 'しばらくしてから、ページを再読み込みしてください';

function messageOf(status: ConnectionStatus): string {
  switch (status.kind) {
    case 'checking':
      return '確認中…';
    case 'ok':
      return '接続OK';
    case 'db-error':
    case 'api-error':
      return status.message;
  }
}

type Props = { status: ConnectionStatus };

export function StatusCard({ status }: Props) {
  const isError = status.kind === 'db-error' || status.kind === 'api-error';
  return (
    <section className="status-card" aria-labelledby="status-card-title">
      <h2 className="status-card__title" id="status-card-title">
        サーバーとの接続
      </h2>
      <div className="status" role="status" data-state={status.kind}>
        <StatusIcon kind={status.kind} />
        <div className="status__body">
          <p className="status__message">{messageOf(status)}</p>
          {isError && <p className="status__hint">{HINT}</p>}
        </div>
      </div>
    </section>
  );
}
