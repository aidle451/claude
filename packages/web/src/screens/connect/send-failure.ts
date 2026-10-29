// 申請を送った時の失敗のうち、欄のエラーの補足を決めるもの（connections.md §2.3 の 400・503・API_UNREACHABLE の行）
import { errorCode } from '../../connections/action-error';
import { statusFromError } from '../../connection-status';
import type { SectionAlert } from './useSectionFeedback';

const INVALID_HINT = 'メッセージを見直して、もう一度「申請を送る」を押してください。';
const RETRY_HINT = 'メッセージはそのまま残っています。しばらくしてから、もう一度「申請を送る」を押してください。';
// 打ち切りの後に送り直しても 409 になり、申請が2つにならない（ADR 0010 の 6）ので、送り直してよいと伝える
const UNREACHABLE_HINT =
  '申請できたかどうかを確かめられませんでした。もう一度「申請を送る」を押しても、申請が2つになることはありません（申請できていれば、申請中と出ます）。';

export function sendFailure(err: unknown, unreachable: boolean): SectionAlert {
  const message = statusFromError(err).message;
  if (unreachable) return { message, hint: UNREACHABLE_HINT };
  const { status } = errorCode(err);
  if (status === 404) return { message, hint: null };
  if (status === 400) return { message, hint: INVALID_HINT };
  return { message, hint: RETRY_HINT };
}
