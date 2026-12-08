// 開発サーバーの /api の中継（vite.config.ts）が使う名前解決（T3-3）。
// 中継先（api）の名前を、Node のスレッドプールを使わない DNS 問い合わせ（resolve4）で引く。
// 既定の名前解決（OS の getaddrinfo）はスレッドプールで動くため、Windows のバインドマウントで
// ポーリングの stat が詰まると名前解決が待たされ、中継が1件ごとに 0.3〜1秒遅れた（Sprint 2 C3 動作確認 要修正1）。
//
// 失敗の扱い（T3-3-01 の決めごと。サイクル1 の開発で実測して決めた）:
// - api のコンテナが止まっていると、compose 内の DNS は名前を外の DNS へ回し、約 9〜10秒たってから ENOTFOUND を返す
//   （compose 内の名前は 1ms 前後で答える）。そのため resolve4 を NAME_TIMEOUT_MS で打ち切り、
//   「名前が無い」（ENOTFOUND・ENODATA）と「打ち切り」（ETIMEOUT）はすぐ失敗を返す。
//   ここで従来の名前解決（getaddrinfo）に回すと、さらに約4秒待ってから同じ失敗になっていた
// - それ以外の失敗（ESERVFAIL・ECONNREFUSED など、DNS がたまたま答えられなかったもの）・住所が0件:
//   従来の名前解決に任せる（中継そのものを失敗させないため。Sprint 2 と同じ動き）
//
// 前提（Sprint 3 総合レビュー B6・T7-9-03）: 中継先は compose のサービス名（api。vite.config.ts の固定の値）であること。
// localhost や外の名前に替えると、名前が無い（ENOTFOUND・ENODATA）・打ち切りの時に従来の名前解決（hosts のファイルなど）に回らず、
// すぐ失敗になる。中継先を替える予定は無いので、すぐ失敗をサービス名の時だけにする分け方はしていない
import { lookup as systemLookup, resolve4, type LookupAddress, type LookupOptions } from 'node:dns';

export type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/** compose 内の名前の問い合わせを打ち切るまでの時間（ミリ秒）。ふだんは 1ms 前後で答えるので十分に長い */
export const NAME_TIMEOUT_MS = 500;

/** すぐ失敗にするコード（「名前が無い」と「打ち切り」） */
const FAIL_FAST_CODES = new Set(['ENOTFOUND', 'ENODATA', 'ETIMEOUT']);

function timeoutError(hostname: string): NodeJS.ErrnoException {
  const err = new Error(`queryA ETIMEOUT ${hostname}`) as NodeJS.ErrnoException;
  err.code = 'ETIMEOUT';
  return err;
}

export function lookupWithoutThreadPool(hostname: string, options: LookupOptions, callback: LookupCallback): void {
  let settled = false;
  // 打ち切った後に届いた答えは使わない（callback は1回だけ呼ぶ）
  const finish = (fn: () => void) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    fn();
  };
  const timer = setTimeout(() => finish(() => callback(timeoutError(hostname), '', 4)), NAME_TIMEOUT_MS);
  resolve4(hostname, (err, addresses) => {
    finish(() => {
      if (err && FAIL_FAST_CODES.has(err.code ?? '')) {
        callback(err, '', 4);
        return;
      }
      if (err || addresses.length === 0) {
        systemLookup(hostname, options, callback);
        return;
      }
      if (options.all) {
        callback(
          null,
          addresses.map((address) => ({ address, family: 4 })),
        );
        return;
      }
      callback(null, addresses[0]!, 4);
    });
  });
}
