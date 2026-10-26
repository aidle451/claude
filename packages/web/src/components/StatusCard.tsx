// 接続状態のカード（Sprint 0。Sprint 1 からはログイン画面の下部に置く。connection-status.md・errors.md §1）
import type { ConnectionStatus } from '../connection-status';
import { StatusView } from './StatusView';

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
      <StatusView state={status.kind} message={messageOf(status)} hint={isError ? HINT : undefined} />
    </section>
  );
}
