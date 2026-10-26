// DB・api を止めた時に、画面のエラーが出るまでの時間を測る（手動の確認 S1-2-42。確認手順書 C1-42）
// 測り始めは「その操作で最初に出た API の要求の開始」、終わりは「エラーの文言が画面に出た時」（ADR 0005「エラーの表示までの時間」）。
// 操作から最初の要求までの時間（開発用の Vite が画面を配る時間など）は含めない
//
// 前提: 起動済み・シード済み。Playwright の読み込みは measure-labels.mjs と同じ（PLAYWRIGHT_MODULE・PLAYWRIGHT_CHROMIUM。
//       入れ方は確認手順書の共通のルール10）。このスクリプトは docker compose stop／start を自分で実行する（リポジトリの直下で実行すること）
// 例（Git Bash）:
//   node e2e/manual/measure-error-time.mjs --stop db  --action reload
//   node e2e/manual/measure-error-time.mjs --stop db  --action center
//   node e2e/manual/measure-error-time.mjs --stop api --action reload --shot docs/sprints/img/sprint-1-C3-42-api-reload-1-pc.png
//   node e2e/manual/measure-error-time.mjs --stop api --action center
// --action reload: 画面を再読み込みする（最初の要求は GET /me。起動エラーの画面になる）
// --action center: 佐藤 花子 の詳細を開いておき、止めた後に「この人のつながりを見る」を押す（最初の要求は GET /peers/{id}/network。グラフの場所のエラー）
// --wait-ms <ミリ秒>: エラーの文言を待つ上限（既定 15000。6秒より十分長くする）
// その後 docker compose start で戻し（healthy になるまで待つ）、「もう一度読み込む」でログインしたまま元のグラフに戻ることも確かめる
//
// 出力（JSON。文言が出なかった回・途中で失敗した回も、終わる前に必ず出す。ADR 0005「道具が出す値」）
//   shown            エラーの文言が待つ上限までに出たか（false なら測り直さずに不具合。S1-2-42）
//   firstRequest     最初の要求（メソッドとパス）
//   elapsedMs        最初の要求の開始から文言の表示までのミリ秒（合否に使う値。shown が false なら null）
//   withinLimit      elapsedMs が 6000 以下か
//   loginShown       文言が出た時（出なければ待つ上限の時）の画面がログイン画面か（true なら測り直さずに不具合）
//   requests         測っている間（操作から、文言の表示または待つ上限まで）に出た /api/v1/ の要求すべて。
//                    { method, path, startMs, endMs, status, failure }。時刻は最初の要求の開始からのミリ秒で、elapsedMs と同じ時計。
//                    endMs は応答を受け取り終えた時（requestfinished）か失敗した時（requestfailed）。終わっていなければ null。
//                    status は応答があればその値（無ければ null）、failure は失敗の理由（requestfailure の文言。失敗でなければ null）
//   restored         戻した後に「図が15秒以内に出た」かつ「メイン画面」かつ「図の中心と見出しが元の中心（reload は自分、center は 佐藤 花子）」の時だけ true。
//                    図が出なかった時も false（道具の失敗ではなく不具合）。restoredGraphShown・restoredScreen・restoredCenter・
//                    restoredGraphCenter・restoredMessages（画面の role="alert"・role="status" の文言）と -restored.png の写しで、どこで止まったかを読む
//   verdict          合格 ／ 6秒を超えた（測り直してよい）／ 不具合（文言が出ない・ログイン画面・元に戻らない）。
//                    合格以外は終了コード1。合否の最終判断は確認手順書 C1-42 の期待結果で行う
//   alsoOverLimit    verdict が他の不具合の時に、6秒も超えていたら true
//   error            道具の途中で起きた例外（あれば）。道具そのものの失敗だけで、戻した後に図が出ないのは error にしない
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const LIMIT_MS = 6000;
/** 戻した後に図が出るのを待つ上限。超えたら「元のグラフに戻らない」不具合（道具の失敗ではない） */
const RESTORE_WAIT_MS = 15_000;

function parseArgs(argv) {
  const opts = {
    stop: 'db',
    action: 'reload',
    url: 'http://localhost:5173',
    user: '山田 太郎',
    other: '佐藤 花子',
    shot: undefined,
    waitMs: 15_000,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--stop') opts.stop = next();
    else if (a === '--action') opts.action = next();
    else if (a === '--url') opts.url = next();
    else if (a === '--shot') opts.shot = next();
    else if (a === '--wait-ms') opts.waitMs = Number(next());
    else throw new Error(`知らない引数です: ${a}`);
  }
  if (!['db', 'api'].includes(opts.stop)) throw new Error('--stop は db か api');
  if (!['reload', 'center'].includes(opts.action)) throw new Error('--action は reload か center');
  if (!(opts.waitMs > LIMIT_MS)) throw new Error(`--wait-ms は ${LIMIT_MS} より大きい値にしてください（文言が出ない回を6秒超えと区別するため）`);
  return opts;
}

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const dir = process.env.PLAYWRIGHT_MODULE;
  return require(dir ? path.resolve(dir) : 'playwright');
}

/** シェルを通さずにコマンドを実行する（引数は配列で渡す） */
function run(cmd, args) {
  return execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
}

function compose(...args) {
  return run('docker', ['compose', ...args]);
}

/** サービスが healthy（db・api は healthcheck あり）になるまで待つ */
async function waitHealthy(service, timeoutMs = 90_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const id = compose('ps', '-q', service);
    if (id !== '') {
      const status = run('docker', ['inspect', '--format', '{{.State.Health.Status}}', id]);
      if (status === 'healthy') return;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${service} が healthy になりません`);
}

/** スクリーンショットの名前に印を付ける（例 a.png → a-error.png） */
function shotPath(base, mark) {
  return base.endsWith('.png') ? `${base.slice(0, -4)}-${mark}.png` : `${base}-${mark}.png`;
}

/**
 * /api/v1/ の要求を記録する。時刻はすべてこの Node の時計（Date.now）で取り、合否の値（elapsedMs）と同じ時計にそろえる。
 * 開始だけは、Playwright の計時（ブラウザが要求を始めた時刻。UNIX 時刻のミリ秒）があればそれを使う（従来の elapsedMs の測り方と同じ）
 */
function createRecorder(page) {
  /** @type {{ req: unknown, method: string, path: string, seenAt: number, endAt: number | null, status: number | null, failure: string | null }[]} */
  const entries = [];
  let recording = false;
  const isApi = (req) => new URL(req.url()).pathname.startsWith('/api/v1/');
  const find = (req) => entries.find((e) => e.req === req);

  page.on('request', (req) => {
    if (!recording || !isApi(req)) return;
    const u = new URL(req.url());
    entries.push({ req, method: req.method(), path: u.pathname, seenAt: Date.now(), endAt: null, status: null, failure: null });
  });
  // status は応答のヘッダーを受け取った時（response）に控える。終わりは本文まで受け取り終えた時（requestfinished）
  page.on('response', (res) => {
    const e = recording ? find(res.request()) : undefined;
    if (e !== undefined) e.status = res.status();
  });
  page.on('requestfinished', (req) => {
    const e = recording ? find(req) : undefined;
    if (e !== undefined) e.endAt = Date.now();
  });
  page.on('requestfailed', (req) => {
    const e = recording ? find(req) : undefined;
    if (e === undefined) return;
    e.endAt = Date.now();
    e.failure = req.failure()?.errorText ?? '理由不明';
  });

  /** 要求の開始時刻（UNIX 時刻のミリ秒） */
  function startedAt(e) {
    const t = e.req.timing();
    return t.startTime > 0 ? t.startTime : e.seenAt;
  }

  return {
    start() {
      recording = true;
    },
    /** 記録をやめる（文言の表示または待つ上限の時点。その後に終わった要求は「終わっていない」のまま残す） */
    stop() {
      recording = false;
    },
    first() {
      return entries[0];
    },
    startedAt,
    /** 最初の要求の開始からのミリ秒に直した一覧 */
    snapshot() {
      const origin = entries.length > 0 ? startedAt(entries[0]) : null;
      return entries.map((e) => ({
        method: e.method,
        path: e.path,
        startMs: origin === null ? null : Math.round(startedAt(e) - origin),
        endMs: origin === null || e.endAt === null ? null : Math.round(e.endAt - origin),
        status: e.status,
        failure: e.failure,
      }));
    },
  };
}

const opts = parseArgs(process.argv.slice(2));
const { chromium } = loadPlaywright();
const message = opts.stop === 'db' ? 'データベースに接続できません' : 'APIに接続できません';
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
);
const out = { options: opts, message, shown: null, firstRequest: null, elapsedMs: null, withinLimit: null, loginShown: null, requests: [] };
let stopped = false;
let recorder;
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  recorder = createRecorder(page);
  await page.goto(opts.url);
  await page.getByRole('button', { name: new RegExp(`^${opts.user}`) }).click();
  await page.locator('#graph-center-title').waitFor();
  await page.waitForFunction(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('[hop]').length > 0);

  if (opts.action === 'center') {
    await page.locator('details.graph-people > summary').click();
    await page.locator('details.graph-people').getByRole('button', { name: new RegExp(`^${opts.other}`) }).click();
    await page.locator('#detail').getByRole('heading', { level: 3, name: new RegExp(opts.other) }).waitFor();
  }

  compose('stop', opts.stop);
  stopped = true;

  // 操作の後に出た /api/v1/ の要求をすべて記録する（再読み込みは開発時の StrictMode で GET /me が2回出る）
  recorder.start();
  if (opts.action === 'reload') {
    await page.reload({ waitUntil: 'commit' });
  } else {
    await page.locator('#detail').getByRole('button', { name: 'この人のつながりを見る' }).click();
  }
  let shownAt = null;
  try {
    await page.getByText(message, { exact: false }).first().waitFor({ timeout: opts.waitMs });
    shownAt = Date.now();
  } catch (e) {
    // 待つ上限までに文言が出なかった（読み込み中のまま止まった等）。測り直さずに不具合とする回（S1-2-42）
    if (!(e instanceof Error && e.name === 'TimeoutError')) throw e;
  }
  recorder.stop();
  out.shown = shownAt !== null;
  out.requests = recorder.snapshot();
  const first = recorder.first();
  if (first !== undefined) {
    out.firstRequest = `${first.method} ${first.path}`;
    if (shownAt !== null) {
      out.elapsedMs = Math.round(shownAt - recorder.startedAt(first));
      out.withinLimit = out.elapsedMs <= LIMIT_MS;
    }
  }
  out.screen = await page.evaluate(() => document.querySelector('[data-screen]')?.getAttribute('data-screen'));
  out.loginShown = out.screen === 'login';
  if (opts.shot) await page.screenshot({ path: shotPath(opts.shot, out.shown ? 'error' : 'not-shown') });
  if (first === undefined) throw new Error('操作の後に /api/v1/ の要求が出ていません（測り始めが決まらない）');

  compose('start', opts.stop);
  await waitHealthy(opts.stop);
  stopped = false;
  // 戻した後: 「もう一度読み込む」（起動エラーの画面・グラフの場所）で、ログインしたまま元のグラフに戻る。
  // 文言が出なかった回は「もう一度読み込む」が無いことがあるので、無ければ再読み込みで戻るかを見る
  const retry = page.getByRole('button', { name: 'もう一度読み込む' }).first();
  if (await retry.isVisible()) await retry.click();
  else await page.reload();
  // 図が出るのを待つ。待つ上限（15秒）までに出ないのは「元のグラフに戻らない」不具合で、道具の失敗ではない
  // （エラーの表示のまま・ログイン画面・読み込み中のまま止まった等。テスト設計レビュー C3 の要修正）。
  // その時も画面の種類・見出し・写しを残してから判定に進む
  try {
    await page.waitForFunction(() => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('[hop]').length > 0, null, {
      timeout: RESTORE_WAIT_MS,
    });
    out.restoredGraphShown = true;
  } catch (e) {
    if (!(e instanceof Error && e.name === 'TimeoutError')) throw e;
    out.restoredGraphShown = false;
  }
  out.restoredScreen = (await page.evaluate(() => document.querySelector('[data-screen]')?.getAttribute('data-screen'))) ?? null;
  const centerTitle = page.locator('#graph-center-title');
  out.restoredCenter =
    (await centerTitle.count()) > 0 ? ((await centerTitle.first().textContent())?.replace(/\s+/g, ' ').trim() ?? null) : null;
  // 図の中心（hop 0 の人）の名前。見出しは押した時点で新しい中心になるので、図そのものの中心で確かめる
  out.restoredGraphCenter = await page.evaluate(
    () => document.querySelector('.graph-canvas')?._cyreg?.cy?.nodes('[hop = 0]').map((n) => n.data('name'))[0] ?? null,
  );
  // 図が出なかった時に、どこで止まったかを読むための画面の知らせ（role="alert"・role="status" の中身のうち空でないもの。エラーの文言・読み込み中など）
  out.restoredMessages = await page.evaluate(() =>
    [...document.querySelectorAll('[role="alert"], [role="status"]')].map((el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '').filter((t) => t !== ''),
  );
  // --action center は、戻した後も 佐藤 花子 中心の図であること（自分の図に戻る退行を見落とさない。C1-42 の手順5・7）
  const expectedCenter = opts.action === 'center' ? opts.other : opts.user;
  out.restoredCenterOk =
    out.restoredGraphCenter === expectedCenter && (out.restoredCenter ?? '').includes(expectedCenter);
  out.restored = out.restoredGraphShown && out.restoredScreen === 'main' && out.restoredCenterOk;
  if (opts.shot) await page.screenshot({ path: shotPath(opts.shot, 'restored') });
} catch (e) {
  out.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  // 例外で終わる回も、それまでの要求の記録を残す
  if (recorder !== undefined && out.requests.length === 0) {
    recorder.stop();
    out.requests = recorder.snapshot();
  }
} finally {
  if (stopped) {
    try {
      compose('start', opts.stop);
      await waitHealthy(opts.stop);
    } catch (e) {
      out.startError = e instanceof Error ? e.message : String(e);
    }
  }
  await browser.close();
  // 判定（ADR 0005・S1-2-42）: 文言が出ない・ログイン画面・元に戻らないは測り直さずに不具合。6秒超えだけが測り直しの対象。
  // 「道具の途中で失敗」は道具そのもの（ブラウザ・ログインまでの操作・docker compose・healthy 待ち）の失敗だけ。
  // 戻した後の図の待ちが切れた回は error にせず restored を false にして判定する（テスト設計レビュー C3 の要修正）
  if (out.shown === false) out.verdict = '不具合（文言が出ない）';
  else if (out.loginShown === true) out.verdict = '不具合（ログイン画面になった）';
  else if (out.error !== undefined || out.startError !== undefined) out.verdict = '道具の途中で失敗（error を見る）';
  else if (out.restored !== true) out.verdict = '不具合（元のグラフに戻らない）';
  else if (out.withinLimit === false) out.verdict = '6秒を超えた（さらに3回測る）';
  else out.verdict = '合格';
  // 判定は1つだけ出すので、6秒を超えたことが他の不具合の判定に隠れないよう別に出す
  if (out.withinLimit === false && out.verdict !== '6秒を超えた（さらに3回測る）') out.alsoOverLimit = true;
  console.log(JSON.stringify(out, null, 2));
  if (out.verdict !== '合格') process.exitCode = 1;
}
