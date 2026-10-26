// 状態表示（.status）。接続状態のカード・起動・一覧・グラフ・詳細で使い回す（errors.md §2）。
// role="status" の入れ物は常に置き、出すものが無い時（idle）は中身を空にして高さ0にする
// （後から出した読み上げ領域は読まれないことがあるため、hidden や display: none にしない）
import type { ConnectionStatus } from '../connection-status';
import { StatusIcon } from './StatusIcon';

export type StatusViewState = ConnectionStatus['kind'] | 'idle';

type Props = {
  state: StatusViewState;
  message?: string;
  /** 補足。主文言と続けて読ませるため .status の中に置く */
  hint?: string;
};

export function StatusView({ state, message, hint }: Props) {
  return (
    <div className="status" role="status" data-state={state}>
      {state !== 'idle' && (
        <>
          <StatusIcon kind={state} />
          <div className="status__body">
            <p className="status__message">{message}</p>
            {hint !== undefined && <p className="status__hint">{hint}</p>}
          </div>
        </>
      )}
    </div>
  );
}
