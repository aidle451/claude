// ヘッダーの下の帯（errors.md §4）。どの場所にも属さない失敗（ログアウト）だけをここに出す。
// role="alert" の入れ物は常に置き、失敗した時だけ中身を入れる
import type { ErrorStatus } from '../connection-status';
import { StatusIcon } from './StatusIcon';

type Props = {
  error: ErrorStatus | null;
  hint: string;
  onClose: () => void;
};

export function AlertBand({ error, hint, onClose }: Props) {
  return (
    <div className="alert-band" role="alert">
      {error && (
        <div className="alert-band__inner">
          <StatusIcon kind={error.kind} />
          <div className="alert-band__body">
            <p className="alert-band__message">{error.message}</p>
            <p className="alert-band__hint">{hint}</p>
          </div>
          <button type="button" className="alert-band__close" aria-label="お知らせを閉じる" onClick={onClose}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
      )}
    </div>
  );
}
