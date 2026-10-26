// 名前の重なりの計測を、表示領域の大きさ・画素比を指定したブラウザ文脈で行う（手動の確認 S1-2-40・T1-5-06 用。確認手順書 C1-40・C1-506）
// サイクル1 動作確認 R2 で作業用ディレクトリに置いていた方法を、再利用できる形にしたもの（総合レビュー C1 の提案）。
// Sprint 4 で E2E（Playwright のテスト）を入れる時は、この計測（label-overlap.js）をそのまま page.evaluate で使える
//
// 前提: 起動済み・シード済み（docker compose up -d --build --wait → docker compose exec -T api npm run db:seed）。
//       開発用の画面 http://localhost:5173 が開ける。Playwright の Chromium が入っている
// Playwright の読み込み: このリポジトリは Playwright を依存に持たない（Sprint 4 で入れる予定）。
//   環境変数 PLAYWRIGHT_MODULE に、playwright パッケージのディレクトリ（例: 一時ディレクトリに `npm i playwright` したもの、
//   または npx のキャッシュの node_modules/playwright）を指定する。未指定ならこのファイルから見える `playwright` を使う。
//   Chromium の版が合わない時は PLAYWRIGHT_CHROMIUM に実行ファイルのパス（例 ms-playwright/chromium_headless_shell-<版>/…/chrome-headless-shell.exe）
//
// 例（Git Bash）:
//   PLAYWRIGHT_MODULE=<playwright のディレクトリ> node e2e/manual/measure-labels.mjs --width 1280 --height 800 --dpr 1
//   PLAYWRIGHT_MODULE=<…> node e2e/manual/measure-labels.mjs --width 390 --height 844 --dpr 3 --mobile --shot docs/sprints/img/sprint-1-C2-506-initial-dpr3-sp.png
//   PLAYWRIGHT_MODULE=<…> node e2e/manual/measure-labels.mjs --width 390 --height 844 --dpr 2 --mobile --zoom 1.15 --fit
//   PLAYWRIGHT_MODULE=<…> node e2e/manual/measure-labels.mjs --width 1280 --height 800 --select "佐藤 花子" --zoom 0.31
// 引数
//   --width・--height  表示領域（既定 1280×800）      --dpr      画素比（既定 1）
//   --mobile           isMobile・hasTouch を有効にする  --user     ログインする人（既定「山田 太郎」）
//   --select <名前>    一覧で人を選んでから測る          --zoom <拡大率>  ホイールでその拡大率を越えるまで拡大（または縮小）してから測る
//   --fit              測る前に「全体を表示」を押す       --open-list  「図の人を一覧で選ぶ」を開いたまま測る（PC で図が小さくなる確認）
//   --shot <パス>      スクリーンショットを保存する       --url      画面の URL（既定 http://localhost:5173）
// 出力: 計測結果の JSON（標準出力）。合否は確認手順書の期待結果と見比べる
// サイクル3: --select・--open-list の後（スマホでは一覧を押すとページが下に進む）と、写す前に、図をページの見える所まで
//   スクロールする（動作確認 C2 §10: `-selected-min-sp.png` に図の上の端しか写らなかった。ホイールも図の上で回すため）。
//   出力の graphInView に、写した時の図の位置（表示領域の中か）を出す
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const opts = { width: 1280, height: 800, dpr: 1, mobile: false, user: '山田 太郎', url: 'http://localhost:5173' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--width') opts.width = Number(next());
    else if (a === '--height') opts.height = Number(next());
    else if (a === '--dpr') opts.dpr = Number(next());
    else if (a === '--mobile') opts.mobile = true;
    else if (a === '--user') opts.user = next();
    else if (a === '--select') opts.select = next();
    else if (a === '--zoom') opts.zoom = Number(next());
    else if (a === '--fit') opts.fit = true;
    else if (a === '--open-list') opts.openList = true;
    else if (a === '--shot') opts.shot = next();
    else if (a === '--url') opts.url = next();
    else throw new Error(`知らない引数です: ${a}`);
  }
  return opts;
}

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  const dir = process.env.PLAYWRIGHT_MODULE;
  return require(dir ? path.resolve(dir) : 'playwright');
}

/** 図（キャンバス）がページの見える所に無ければ、見える所までスクロールする */
async function scrollGraphIntoView(page) {
  await page.evaluate(() => document.querySelector('.graph-canvas')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  await page.waitForTimeout(300);
}

/** 図の箱が表示領域に収まっているか（写しに図が全部写るか） */
async function graphInView(page) {
  return page.evaluate(() => {
    const r = document.querySelector('.graph-canvas')?.getBoundingClientRect();
    if (!r) return null;
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      viewportHeight: window.innerHeight,
      fullyVisible: r.top >= 0 && r.bottom <= window.innerHeight,
    };
  });
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const opts = parseArgs(process.argv.slice(2));
const { chromium } = loadPlaywright();
const measure = await readFile(path.join(here, 'label-overlap.js'), 'utf8');

// 入っている Chromium の版が playwright の期待と違う時は、PLAYWRIGHT_CHROMIUM に実行ファイルのパスを指定する
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
);
const errors = [];
try {
  const context = await browser.newContext({
    viewport: { width: opts.width, height: opts.height },
    deviceScaleFactor: opts.dpr,
    isMobile: opts.mobile,
    hasTouch: opts.mobile,
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });

  await page.goto(opts.url);
  await page.getByRole('button', { name: new RegExp(`^${escapeRegExp(opts.user)}`) }).click();
  await page.locator('#graph-center-title').waitFor();
  // 図ができ、キャンバスの大きさの変化が落ち着く（止まってから 200ms 後に作り直す）まで待つ
  await page.waitForFunction(() => {
    const c = document.querySelector('.graph-canvas');
    return Boolean(c?._cyreg?.cy && c._cyreg.cy.nodes('[hop]').length > 0);
  });
  await page.waitForTimeout(600);

  if (opts.openList || opts.select) {
    await page.locator('details.graph-people > summary').click();
    await page.waitForTimeout(400);
  }
  if (opts.select) {
    await page
      .locator('details.graph-people')
      .getByRole('button', { name: new RegExp(`^${escapeRegExp(opts.select)}`) })
      .click();
    await page.waitForTimeout(300);
    if (!opts.openList) {
      await page.locator('details.graph-people > summary').click();
      await page.waitForTimeout(600);
    }
  }
  if (opts.openList || opts.select) {
    // 一覧を押した後はページが下に進んでいることがある（スマホ）。ホイールを図の上で回し、図を写すために戻す
    await scrollGraphIntoView(page);
  }

  if (opts.zoom !== undefined) {
    const box = await page.locator('.graph-canvas').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const zoomNow = () => page.evaluate(() => document.querySelector('.graph-canvas')._cyreg.cy.zoom());
    const up = opts.zoom > (await zoomNow());
    for (let i = 0; i < 200; i++) {
      const z = await zoomNow();
      if (up ? z >= opts.zoom : z <= opts.zoom) break;
      await page.mouse.wheel(0, up ? -40 : 40);
      await page.waitForTimeout(30);
    }
    await page.waitForTimeout(300);
  }

  if (opts.fit) {
    await page.getByRole('button', { name: '全体を表示' }).click();
    await page.waitForTimeout(300);
  }

  const result = await page.evaluate(measure);
  if (opts.shot) await scrollGraphIntoView(page);
  const inView = await graphInView(page);
  if (opts.shot) await page.screenshot({ path: opts.shot });
  console.log(JSON.stringify({ options: opts, result, graphInView: inView, errors }, null, 2));
} finally {
  await browser.close();
}
