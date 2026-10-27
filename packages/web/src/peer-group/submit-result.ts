// 「作る」の送信の結果の分け方と文言（peer-group.md §2.6・§2.6.1・§2.6.2）。
// 送信を持つ hook（useGroupCreate）・メイン画面・表示の部品（GroupCreateView）から読む（コードレビュー C2 提案2）
import { API_UNREACHABLE, ApiClientError } from '../api/client';
import { statusFromError } from '../connection-status';

/**
 * 送信のエラー表示。unknownResult は「作れたかどうか分からない」失敗（API_UNREACHABLE。§2.6.2）で、確かめるボタンを出す。
 * sentName は送った名前（前後の空白を除いた値）。確かめる時は今の入力ではなく、この名前で判定する
 */
export type SubmitError = { message: string; hint: string; unknownResult: boolean; sentName: string };

const UNKNOWN_RESULT_HINT =
  '作れたかどうかを確かめられませんでした。作れていることもあるので、すぐには送り直さず、少し時間をおいてから「作れたか確かめる」を押してください。';

/**
 * 応答が届かず、api が作ったかどうか分からない失敗か（打ち切り・接続できない）。
 * 400・503 などは api が「作っていない」と答えたものなので含めない（§2.6 の表）
 */
export function isUnknownResult(err: unknown): boolean {
  return !(err instanceof ApiClientError) || err.code === API_UNREACHABLE;
}

/** 送信の失敗から、送信のエラー表示の主文言と補足を作る（§2.6 の表・§2.6.2） */
export function submitErrorOf(err: unknown, sentName: string): SubmitError {
  const invalid = err instanceof ApiClientError && err.status === 400;
  const unknownResult = isUnknownResult(err);
  return {
    message: statusFromError(err).message,
    hint: unknownResult
      ? UNKNOWN_RESULT_HINT
      : invalid
        ? '入力を見直して、もう一度「作る」を押してください'
        : '入力はそのまま残っています。しばらくしてから、もう一度「作る」を押してください',
    unknownResult,
    sentName,
  };
}

/** 作るの応答が、ほかの表示へ移った後に届いた時の読み上げ（§2.6.1 (3)） */
export function createdElsewhereMessage(name: string): string {
  return `ピアグループ「${name}」を作りました。図や一覧から選ぶと、詳細を見られます。`;
}

/** 失敗が、ほかの表示へ移った後に届いた時の読み上げ。作れたかどうか分からない失敗は確かめ方へ案内する（§2.6.1 (3)・§2.6.2） */
export function failedElsewhereMessage(err: unknown, name: string): string {
  return isUnknownResult(err)
    ? `ピアグループ「${name}」を作れたかどうかを確かめられませんでした。「ピアグループを作る」を開くと、確かめ方が出ています。`
    : `ピアグループ「${name}」を作れませんでした。もう一度「ピアグループを作る」を開いて、送り直してください。`;
}
