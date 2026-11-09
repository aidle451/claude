// 自分の操作が失敗した時に探し直すか（search.md §5・§9、ADR 0011 決定13 のサイクル2 設計 追記）。
// 409・404 は「ほかの人の操作で関係がもう変わっていた」ことを示すので、一覧の札も古い。コードで分けると漏れやすいので
// 状態の番号だけで決める。403・400・413 は関係が変わっていない・入力の誤り、401 はログイン画面へ戻る、
// 5xx・通信の失敗は探しても同じく失敗しやすく、探すの失敗の表示で一覧を消してしまうため呼ばない。
// 自分というピアとの関係の操作の catch だけで使い、メンバーとしての賛否の catch では使わない
import { errorCode } from '../connections/action-error';

export function shouldRefreshSearchAfterError(err: unknown): boolean {
  const { status } = errorCode(err);
  return status === 409 || status === 404;
}
