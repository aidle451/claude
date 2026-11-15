// 図の点を本物の押下で選ぶ手助け（ADR 0012 の 8。T5-1 の調査 docs/sprints/reports/sprint-5-C1-dev-t51.md §5）
//
// 決まり（動作確認の手順書 docs/sprints/sprint-5-checklist.md にも同じものを書いた。T5-1-30）:
//   1. page.evaluate では、Cytoscape.js の物（cy・集まり・点）・DOM・React の物を戻り値にしない。数・文字列・id・座標（{ x, y } の数だけの物）だけを返す。
//      大きな物を返すと Playwright の直列化で主スレッドが数秒止まり、詳細の要求の時計（5 秒）が切れて「APIに接続できません」に見える（T5-1 の原因）
//   2. 図の点を選ぶこと自体を確かめる場面は、本物の押下で選ぶ。座標は押す直前に page.evaluate で数だけの形で読み、キャンバスの位置に足す。
//      PC は page.mouse.click、スマホは page.touchscreen.tap。押した後に詳細の見出しで、狙った点に当たったことを確かめる
//   3. 図の操作が主題でない場面（申請・承認・賛否など）は、図の一覧・探した候補の一覧・お知らせの「見る」から選ぶ
//   4. ページの中から合成した tap（emit('tap')）は使わない。やむを得ず使う時は、何も返さない形（ブロックで包む）にする
// Cytoscape.js は入れ物の要素（.graph-canvas）に自分の登録（_cyreg）を持つ。テストのためだけの口はアプリに足さない
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

/** キャンバスの中での点の位置（renderedPosition。キャンバスの左上が 0）。点が無ければ null */
async function pointInCanvas(page: Page, name: string): Promise<{ x: number; y: number } | null> {
  return page.evaluate((target) => {
    type Pos = { x: number; y: number };
    type NodeLike = { data: (field: string) => unknown; renderedPosition: () => Pos };
    type CyLike = { nodes: () => { toArray: () => NodeLike[] } };
    const canvas = document.querySelector('.graph-canvas') as (Element & { _cyreg?: { cy?: CyLike } }) | null;
    const cy = canvas?._cyreg?.cy;
    if (!cy) return null;
    const hit = cy
      .nodes()
      .toArray()
      .find((n) => n.data('name') === target);
    if (!hit) return null;
    const p = hit.renderedPosition();
    // 数だけの新しい物を返す（決まり 1）
    return { x: Number(p.x), y: Number(p.y) };
  }, name);
}

/** 図が止まるまで待つ（点の位置が 2 回続けて同じになるまで読む） */
async function settledPoint(page: Page, name: string): Promise<{ x: number; y: number }> {
  let last: { x: number; y: number } | null = null;
  for (let i = 0; i < 40; i += 1) {
    const now = await pointInCanvas(page, name);
    if (now !== null && last !== null && Math.abs(now.x - last.x) < 0.5 && Math.abs(now.y - last.y) < 0.5) return now;
    last = now;
    await page.waitForTimeout(150);
  }
  throw new Error(`図に「${name}」の点が無いか、止まりません`);
}

/**
 * 図の点を本物の押下で選ぶ（決まり 2）。isMobile ならタッチのタップ、そうでなければマウスのクリック。
 * 押す所がキャンバスの見えている所の中にあることも確かめる（スマホで詳細シートの下に隠れた点を押さないため、呼ぶ前にシートを閉じる）
 */
export async function pressPoint(page: Page, name: string, isMobile: boolean): Promise<void> {
  const canvas = page.locator('.graph-canvas');
  await expect(canvas).toBeVisible();
  const p = await settledPoint(page, name);
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('キャンバスの位置が読めません');
  expect(p.x, `「${name}」の点がキャンバスの左右の外`).toBeGreaterThanOrEqual(0);
  expect(p.x).toBeLessThanOrEqual(box.width);
  expect(p.y, `「${name}」の点がキャンバスの上下の外`).toBeGreaterThanOrEqual(0);
  expect(p.y).toBeLessThanOrEqual(box.height);
  const x = box.x + p.x;
  const y = box.y + p.y;
  // 押す座標の一番上の要素がキャンバスの中か（図の見方・シートなど、ほかの部品が重なっていないか）。真偽値だけを返す（決まり 1）
  const onCanvas = await page.evaluate(
    ([px, py]) => {
      const top = document.elementFromPoint(px, py);
      const area = document.querySelector('.graph-canvas');
      return top !== null && area !== null && area.contains(top);
    },
    [x, y] as const,
  );
  expect(onCanvas, `「${name}」の点の上に別の部品が重なっていて押せない`).toBe(true);
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}
