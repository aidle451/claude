// スマホで見出しへフォーカスを移した時の、見出しの上端の位置を測る（手動の確認 PG-3-31。確認手順書 C2-331。Sprint 2 サイクル2 で新しく書いた）
// 画面仕様: docs/design/ui/detail-pane.md §0.1（見出しの上端が画面の上から 40px 以内）、peer-group.md §4.5（作った直後の「仲間を誘う」の上端が 300〜450px）
//
// 前提: 起動済み・シード済み。開発用の画面 http://localhost:5173 が開ける。Playwright の読み込みは measure-labels.mjs と同じ
//   （環境変数 PLAYWRIGHT_MODULE・PLAYWRIGHT_CHROMIUM）
// 例（Git Bash）:
//   PLAYWRIGHT_MODULE=<playwright のディレクトリ> node e2e/manual/measure-heading.mjs --width 375 --height 812 --dpr 2 --mobile \
//     --shot-prefix docs/sprints/img/sprint-2-C2-331
//   作るのに成功した直後も測る時は --create <まだ使っていない名前>（開発 DB にグループが1つ増える。確認手順書の共通のルール4）
// 引数
//   --width・--height  表示領域（既定 375×812）       --dpr  画素比（既定 2）      --mobile  isMobile・hasTouch を有効にする
//   --user  ログインする人（既定「鈴木 一郎」）       --delay  GET /notifications の応答を遅らせる時間（ms。既定 1500）
//   --create <名前>  「ピアグループを作る」で作り、作った直後の「仲間を誘う」の位置も測る
//   --shot-prefix <パスの頭>  写しを <頭>-notice-pending-<pc|sp>.png などで保存する（--mobile なら sp、無ければ pc）   --url  画面の URL（既定 http://localhost:5173）
// 出力: 計測結果の JSON（標準出力）。各項目の pass は確認手順書の期待結果の目安（合否は手順書で決める）
import { createRequire } from 'node:module';
import path from 'node:path';

function parseArgs(argv) {
  const opts = { width: 375, height: 812, dpr: 2, mobile: false, user: '鈴木 一郎', delay: 1500, url: 'http://localhost:5173' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === '--width') opts.width = Number(next());
    else if (a === '--height') opts.height = Number(next());
    else if (a === '--dpr') opts.dpr = Number(next());
    else if (a === '--mobile') opts.mobile = true;
    else if (a === '--user') opts.user = next();
    else if (a === '--delay') opts.delay = Number(next());
    else if (a === '--create') opts.create = next();
    else if (a === '--shot-prefix') opts.shotPrefix = next();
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

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 要素の上端・下端（表示領域の上からの px）と、表示領域に一部でも入っているか */
async function rectOf(page, selector) {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), bottom: Math.round(r.bottom), inView: r.bottom > 0 && r.top < window.innerHeight };
  }, selector);
}

async function focusIs(page, selector) {
  return page.evaluate((sel) => document.activeElement === document.querySelector(sel), selector);
}

async function toTop(page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
}

async function shot(page, opts, name) {
  if (!opts.shotPrefix) return;
  // 末尾は --mobile の有無で決める（確認手順書の共通のルール1 の <pc|sp>。テスト設計レビュー C2 提案4）
  await page.screenshot({ path: `${opts.shotPrefix}-${name}-${opts.mobile ? 'sp' : 'pc'}.png` });
}

const opts = parseArgs(process.argv.slice(2));
const { chromium } = loadPlaywright();
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
);
const errors = [];
const result = { viewport: { width: opts.width, height: opts.height, dpr: opts.dpr }, user: opts.user, delayMs: opts.delay };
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
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.method()} ${r.url()}`));
  // GET /notifications の応答だけを遅らせる（既読の POST /notifications/read は遅らせない）
  await page.route('**/api/v1/notifications', async (route) => {
    if (route.request().method() === 'GET') await new Promise((r) => setTimeout(r, opts.delay));
    await route.continue();
  });

  await page.goto(opts.url);
  await page.getByRole('button', { name: new RegExp(`^${escapeRegExp(opts.user)}`) }).click();
  await page.locator('#graph-center-title').waitFor();
  await page.waitForTimeout(800);

  // (1) お知らせ: 押した直後と、一覧が届いた後
  await toTop(page);
  await page.locator('.app-header').getByRole('button', { name: /^お知らせ/ }).click();
  await page.waitForTimeout(150);
  const pending = await rectOf(page, '#detail-title');
  result.noticePending = { title: pending, focused: await focusIs(page, '#detail-title'), pass: pending !== null && pending.top >= 0 && pending.top <= 40 };
  await shot(page, opts, 'notice-pending');
  await page.locator('li.notice, .notice-view__empty').first().waitFor({ timeout: opts.delay + 10000 }).catch(() => undefined);
  await page.waitForTimeout(300);
  const loadedTitle = await rectOf(page, '#detail-title');
  const firstItem = await rectOf(page, 'li.notice');
  result.noticeLoaded = {
    title: loadedTitle,
    firstItem,
    pass: loadedTitle !== null && loadedTitle.top >= 0 && loadedTitle.top <= 40 && firstItem !== null && firstItem.inView,
  };
  await shot(page, opts, 'notice-loaded');

  // (2) ピアグループを作る: 押した直後
  await toTop(page);
  await page.locator('.app-header').getByRole('button', { name: 'ピアグループを作る' }).click();
  await page.waitForTimeout(150);
  const createTitle = await rectOf(page, '#detail-title');
  const nameField = await rectOf(page, '#group-name');
  result.create = {
    title: createTitle,
    nameField,
    focused: await focusIs(page, '#detail-title'),
    pass: createTitle !== null && createTitle.top >= 0 && createTitle.top <= 40 && nameField !== null && nameField.inView,
  };
  await shot(page, opts, 'create-open');

  // (3) 作るのに成功した直後の「仲間を誘う」の位置（--create の時だけ）
  if (opts.create) {
    await page.locator('#group-name').fill(opts.create);
    await page.locator('#group-purpose').fill('見出しの位置の確認のための会です');
    await page.locator('.interface-picker input[type="checkbox"]').first().check();
    await page.locator('form.group-form').getByRole('button', { name: '作る' }).click();
    await page.waitForFunction(() => document.activeElement?.matches('details.invite > summary'), null, { timeout: 15000 });
    await page.waitForTimeout(300);
    const summary = await rectOf(page, 'details.invite > summary');
    result.created = { summary, pass: summary !== null && summary.top >= 300 && summary.top <= 450 };
    await shot(page, opts, 'created');
  }
} finally {
  await browser.close();
}
result.errors = errors;
console.log(JSON.stringify(result, null, 2));
