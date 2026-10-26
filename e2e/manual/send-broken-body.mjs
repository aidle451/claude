// 本文を送る途中で接続を切る要求を、実際のサーバーに送る（受入条件 S1-1-05 (7)・T1-1-06 の実サーバーでの補足。確認手順書 C1-32 の手順8）
// 自動テストは ReadableStream の error() で「途中の失敗」を模しているので、実際のサーバー（@hono/node-server）で
// 送り手が切った時も同じ扱い（400・ログなし）になることを、ここで確かめる。応答は送り手が切るので届かない。合否は api のログで見る
//
// 前提: 起動済み。Playwright は要らない（Node.js だけで動く）
// 例（Git Bash、リポジトリの直下）:
//   T0=$(date -u +%Y-%m-%dT%H:%M:%SZ); sleep 1
//   node e2e/manual/send-broken-body.mjs
//   sleep 2; docker compose logs --since "$T0" api | wc -l    # 出力の error が null・終了コード0 で、この行数が 0 なら合格
// 出力: { sentBytes, response, error, closed }。error は接続の失敗（例 ECONNREFUSED）。error があれば終了コード1（測り直す）
// 引数: --host（既定 127.0.0.1）、--port（既定 3000）、--wait-ms（最初のかたまりを送ってから切るまで。既定 300）
// 送るもの: POST /api/v1/session、Content-Type: application/json、Transfer-Encoding: chunked（本文の長さのヘッダーなし）、
//           最初のかたまり `{"peerId":"`（11バイト）だけを送り、終わりのかたまりを送らずに接続を切る
import net from 'node:net';

function parseArgs(argv) {
  const opts = { host: '127.0.0.1', port: 3000, waitMs: 300 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--host') opts.host = next();
    else if (a === '--port') opts.port = Number(next());
    else if (a === '--wait-ms') opts.waitMs = Number(next());
    else throw new Error(`知らない引数です: ${a}`);
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
const first = '{"peerId":"';
const head = [
  'POST /api/v1/session HTTP/1.1',
  `Host: ${opts.host}:${opts.port}`,
  'Content-Type: application/json',
  'Transfer-Encoding: chunked',
  '',
  '',
].join('\r\n');
const chunk = `${Buffer.byteLength(first).toString(16)}\r\n${first}\r\n`;

const result = { sentBytes: Buffer.byteLength(first), response: null, error: null };
await new Promise((resolve) => {
  const socket = net.connect(opts.port, opts.host, () => {
    socket.write(head + chunk);
    setTimeout(() => {
      socket.destroy();
      resolve();
    }, opts.waitMs);
  });
  // 切る前に応答が届いた時は、その最初の行を出す（届かないのが普通）
  socket.on('data', (d) => {
    result.response ??= String(d).split('\r\n')[0];
  });
  socket.on('error', (e) => {
    result.error = e.code ?? e.message;
    resolve();
  });
});
result.closed = true;
console.log(JSON.stringify(result));
// 接続できなかった・接続が途中で失敗した時は、要求が api に届いていない（ログが 0 行でも合格にならない）ので終了コード1にする
// （テスト設計レビュー C3 の提案。api の再起動の途中などで ECONNREFUSED になった回を合格と見誤らないため）
if (result.error !== null) process.exitCode = 1;
