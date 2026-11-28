// ネットワーク表示をシードを写した応答で描いた時の画面のテスト（Sprint 6。S2-3）。
// 受入条件 S2-3-85（キャンバスへの合わせ方）・S2-3-86（z の値）・S2-3-12（z の帯と、キャンバスの大きさを変えて作り直しても z が変わらない）・
// S2-3-84（シードのグループの labelRoom がすべて false）・S2-3-17 (3)（切り替えた時に名前の間引きをネットワークの位置でやり直す。
// テスト設計レビュー C1 要修正1）・S2-3-17 (6)（名前の出ていない 1次の人を点・一覧で選べる）
// 画面仕様: graph-style.md §7（ネットワーク表示の z）・§18.3（x' = x × ringX × f、y' = y × ringY × f）・§18.6、graph.md §2.6（図の人を一覧で選ぶ）
// 偽の API は、ログインする人をシードの 山田 太郎（db:seed の固定の id）にし、図の応答にシードを写した応答をそのまま返す。
// キャンバスの大きさは clientWidth・clientHeight の差し替えで決める（テストごとに SIZE を替える）。
// S2-3-17 (6) は 552×450（PC 1280 開）で、名前が隠れた 1次の人を Cytoscape.js のクラス（label-hidden）から見つけて選ぶ。
// 画面で隠れた 1次の人の集まりは、まず単体と同じ入力（test/network-label-items.ts）から計算した集まりと一致することを確かめる。
// そのうえで隠れた人が0人だった時は、一覧と選択の部分を 鈴木 一郎 で確かめ、名前のクラスは単体（network-labels.test.ts の S2-3-17 (5)）に任せる
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import type { Network } from '@scb/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeApi, json, stubMatchMedia } from './test/fake-api';
import { INTERFACE_CATALOG, noticeList } from './test/fixtures';
import { latestCy, personNodes, resetCreated, selectedIds } from './test/cy-registry';
import { settle } from './test/groups-screen';
import { networkPositions } from './graph/network-layout';
import { graphScale } from './graph/scale';
import { GRAPH_TOKENS } from './graph/tokens';
import { chooseView, networkLayoutMismatch, positionsOfCy, waitForNetworkLayout } from './test/graph-view-screen';
import { overlapsOf, pointsOfCy } from './test/label-boxes';
import { bandOf, bodiesOf, expectedNetworkZ, maxRadius } from './test/network-geometry';
import { seedNetworkLabelSides } from './test/network-label-items';
import { detailPane, openMain, peopleList, text } from './test/screen';
import { SEED_NETWORK, SEED_SUBNET, SEED_YAMADA_ID, seedIdOf } from './test/seed-network-response';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

const SIZE = { w: 552, h: 450 };

function stubCanvasSize() {
  const cw = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth')!.get!;
  const ch = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!.get!;
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? SIZE.w : (cw.call(this) as number);
  });
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockImplementation(function (this: Element) {
    return this.classList.contains('graph-canvas') ? SIZE.h : (ch.call(this) as number);
  });
}

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
  SIZE.w = 552;
  SIZE.h = 450;
  stubCanvasSize();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NET: Network = JSON.parse(JSON.stringify(SEED_NETWORK)) as Network;
const OUT = networkPositions(JSON.parse(JSON.stringify(SEED_NETWORK)) as Network);

function summaryOf(id: string) {
  const n = SEED_NETWORK.nodes.find((x) => x.id === id)!;
  return { id, name: n.name, affiliation: '', subnet: SEED_SUBNET[id] ?? '' };
}

function detailOf(id: string) {
  const n = SEED_NETWORK.nodes.find((x) => x.id === id)!;
  return {
    ...summaryOf(id),
    area: '',
    bio: '',
    interfaces: n.interfaces,
    degree: n.degree,
    groups: [],
    relationToMe: { hop: n.hop, similarity: 0.5, mutualConnections: [], pendingRequest: null },
  };
}

function install() {
  const api = installFakeApi({
    'GET /api/v1/me': json(200, { peer: summaryOf(SEED_YAMADA_ID), pendingInboxCount: 0, unreadNotificationCount: 0 }),
    [`GET /api/v1/peers/${SEED_YAMADA_ID}/network?depth=3`]: json(200, NET),
    'GET /api/v1/peers': json(200, { peers: SEED_NETWORK.nodes.map((n) => summaryOf(n.id)) }),
    'GET /api/v1/interfaces': json(200, INTERFACE_CATALOG),
    'GET /api/v1/notifications': json(200, noticeList([])),
  });
  for (const n of SEED_NETWORK.nodes) api.on(`GET /api/v1/peers/${n.id}`, json(200, detailOf(n.id)));
  return api;
}

/** 同心円のまま図が描かれるまで開く */
async function openSeedConcentric(w: number, h: number) {
  SIZE.w = w;
  SIZE.h = h;
  install();
  await openMain();
  await waitFor(() =>
    expect(personNodes(latestCy()).length).toBe(SEED_NETWORK.nodes.length + SEED_NETWORK.groups.length),
  );
  await settle(30);
}

async function openSeedNetwork(w: number, h: number) {
  await openSeedConcentric(w, h);
  chooseView('ネットワーク');
  await waitForNetworkLayout(NET, w, h);
}

type Side = 'below' | 'above' | 'hidden';

/** 図の点（輪の目安を除く）の名前の出し方をクラスから読む（label-hidden → hidden、label-above → above、どちらも無い → below） */
function labelSidesOfCy(): Map<string, Side> {
  const out = new Map<string, Side>();
  latestCy()
    .nodes()
    .filter((n) => !n.hasClass('ring-guide'))
    .forEach((n) => {
      out.set(n.id(), n.hasClass('label-hidden') ? 'hidden' : n.hasClass('label-above') ? 'above' : 'below');
    });
  return out;
}

/** 画面の点の順（多さが同じ点の名前の順の決め方を、画面と同じ並びで計算するため） */
function cyOrder(): string[] {
  return latestCy()
    .nodes()
    .filter((n) => !n.hasClass('ring-guide'))
    .map((n) => n.id());
}

/** ネットワーク表示の位置から計算した名前の出し方（単体と同じ入力。選択なし・候補なし）と、画面のクラスの違いの一覧 */
function labelMismatch(w: number, h: number): string[] {
  const want = seedNetworkLabelSides(w, h, undefined, cyOrder());
  const got = labelSidesOfCy();
  const name = (id: string) =>
    SEED_NETWORK.nodes.find((n) => n.id === id)?.name ?? SEED_NETWORK.groups.find((g) => g.id === id)?.name ?? id;
  return [...want]
    .filter(([id, side]) => got.get(id) !== side)
    .map(([id, side]) => `${name(id)}: 画面 ${got.get(id)} ≠ 計算 ${side}`);
}

function zOfCy(): Map<string, number> {
  const out = new Map<string, number>();
  latestCy()
    .nodes()
    .filter((n) => !n.hasClass('ring-guide'))
    .forEach((n) => {
      out.set(n.id(), Number(n.data('z')));
    });
  return out;
}

describe('キャンバスへの合わせ方（graph-style.md §18.3。S2-3-85）', () => {
  it('S2-3: 前提: シードの配置の出力は 380 を超える点があり（f < 1 の形）、合わせ方の縮め方まで確かめられる（S2-3-85）', () => {
    expect(maxRadius(OUT)).toBeGreaterThan(GRAPH_TOKENS.ring3);
  });

  for (const [w, h] of [
    [869, 465],
    [552, 450],
    [398, 370],
    [375, 517],
  ] as const) {
    it(`S2-3: キャンバス ${w}×${h} で、画面の点の position() が x × ringX × f、y × ringY × f（f = 380 ÷ max(380, 出力の最大)）に誤差 1e-9 で合い、すべての点が3周目の楕円の中（≦ 1 + 1e-9）（S2-3-85）`, async () => {
      await openSeedNetwork(w, h);
      expect(networkLayoutMismatch(NET, w, h)).toEqual([]);
      const s = graphScale(w, h);
      const r3 = GRAPH_TOKENS.ring3;
      const outside = [...positionsOfCy()]
        .map(([id, p]) => [id, (p.x / (r3 * s.ringX)) ** 2 + (p.y / (r3 * s.ringY)) ** 2] as const)
        .filter(([, e]) => e > 1 + 1e-9);
      expect(outside).toEqual([]);
    });
  }
});

describe('ネットワーク表示の重なり順 z（graph-style.md §7・§18.4。S2-3-12・S2-3-86）', () => {
  it('S2-3: すべての点の z が、§7 の「ネットワーク表示の z」の式（帯ごとに配置の出力の y を比例で縮める）の値と一致する（S2-3-86）', async () => {
    await openSeedNetwork(552, 450);
    const want = expectedNetworkZ(NET, OUT, SEED_YAMADA_ID);
    const got = zOfCy();
    const wrong = [...want].filter(([id, z]) => got.get(id) !== z).map(([id, z]) => `${id}: ${got.get(id)} ≠ ${z}`);
    expect(wrong).toEqual([]);
  });

  it('S2-3: 2次・3次の人の z は 620〜1380、自分・中心・1次の人とピアグループの z は 1400〜1960。同じ帯の2点では y の小さい方の z が大きいか等しく、帯の y の最小の点が上の端・最大の点が下の端（S2-3-12）', async () => {
    await openSeedNetwork(552, 450);
    const got = zOfCy();
    const pos = positionsOfCy();
    for (const band of ['back', 'front'] as const) {
      const [top, bottom] = band === 'back' ? [1380, 620] : [1960, 1400];
      const members = bodiesOf(NET).filter((b) => bandOf(b, SEED_YAMADA_ID) === band);
      expect(members.length).toBeGreaterThan(1);
      for (const b of members) {
        expect(got.get(b.id)!, b.id).toBeGreaterThanOrEqual(bottom);
        expect(got.get(b.id)!, b.id).toBeLessThanOrEqual(top);
      }
      const byY = [...members].sort((a, b) => pos.get(a.id)!.y - pos.get(b.id)!.y);
      for (let i = 1; i < byY.length; i += 1) {
        const [up, down] = [byY[i - 1]!, byY[i]!];
        if (pos.get(up.id)!.y < pos.get(down.id)!.y)
          expect(got.get(up.id)!, `${up.id} と ${down.id}`).toBeGreaterThanOrEqual(got.get(down.id)!);
      }
      expect(got.get(byY[0]!.id)).toBe(top);
      expect(got.get(byY.at(-1)!.id)).toBe(bottom);
    }
  });

  it('S2-3: キャンバスの大きさを変えて作り直しても（552×450 と 375×517）、すべての点の z は変わらない（S2-3-12）', async () => {
    await openSeedNetwork(552, 450);
    const first = zOfCy();
    cleanup();
    resetCreated();
    await openSeedNetwork(375, 517);
    expect(zOfCy()).toEqual(first);
  });

  it('S2-3: シードのグループの labelRoom はネットワーク表示ではすべて false（S2-3-84）', async () => {
    await openSeedNetwork(552, 450);
    const groups = latestCy()
      .nodes()
      .filter((n) => n.data('isGroup') === true);
    expect(groups.length).toBe(SEED_NETWORK.groups.length);
    expect(groups.map((n) => n.data('labelRoom'))).toEqual(groups.map(() => false));
  });
});

describe('切り替えた時に名前の間引きをネットワークの位置でやり直す（S2-3-17 (3)。テスト設計レビュー C1 要修正1）', () => {
  for (const [w, h] of [
    [552, 450],
    [398, 370],
    [375, 517],
  ] as const) {
    it(`S2-3: キャンバス ${w}×${h} でネットワークに切り替えると、すべての点の名前の出し方（label-hidden・label-above のクラス）が、同じネットワークの位置と拡大率から本番の toLabelItems・placeLabels で計算した結果と一致し、画面の名前の箱どうしが重ならない（同心円の位置の結果を残さない・間引かずに全員を出さない）（S2-3-17 (3)）`, async () => {
      await openSeedNetwork(w, h);
      await waitFor(() => expect(labelMismatch(w, h)).toEqual([]));
      const cy = latestCy();
      expect(overlapsOf(pointsOfCy(cy), cy.zoom(), { dots: false })).toEqual([]);
    });
  }

  it('S2-3: 552×450 でネットワークにしてから同心円に戻すと、すべての点の名前の出し方が、切り替える前の同心円の時と同じに戻る（同心円の位置で間引きをやり直す）（S2-3-17 (3)・S2-3-22）', async () => {
    await openSeedConcentric(552, 450);
    const before = labelSidesOfCy();
    chooseView('ネットワーク');
    await waitForNetworkLayout(NET, 552, 450);
    await waitFor(() => expect(labelMismatch(552, 450)).toEqual([]));
    chooseView('同心円');
    await waitFor(() => expect(labelSidesOfCy()).toEqual(before));
  });
});

describe('名前の出ていない 1次の人を点と一覧で選べる（範囲の線引き 10。S2-3-17 (6)）', () => {
  const HOP1 = SEED_NETWORK.nodes.filter((n) => n.hop === 1);

  async function hiddenHop1(): Promise<string[]> {
    await settle(50);
    return HOP1.filter((n) => latestCy().$id(n.id).hasClass('label-hidden')).map((n) => n.id);
  }

  /** 単体と同じ入力（ネットワークの位置・552×450 の拡大率・選択なし）から計算した、名前の出ていない 1次の人（応答の順） */
  function expectedHiddenHop1(): string[] {
    const sides = seedNetworkLabelSides(552, 450, undefined, cyOrder());
    return HOP1.filter((n) => sides.get(n.id) === 'hidden').map((n) => n.id);
  }

  async function openFirstHopSection(): Promise<HTMLElement> {
    const list = peopleList();
    if (!list.open) {
      const sum = list.querySelector('summary');
      if (sum) fireEvent.click(sum);
      if (!list.open) {
        act(() => {
          list.open = true;
          list.dispatchEvent(new Event('toggle'));
        });
      }
    }
    return waitFor(() => {
      const section = [...list.querySelectorAll<HTMLElement>('section.graph-people__group')].find((s) =>
        text(s.querySelector('h3.graph-people__title')).startsWith('1次'),
      );
      if (!section) throw new Error('一覧の 1次の段がありません');
      return section;
    });
  }

  it('S2-3: PC 1280 開（552×450）のネットワーク表示で、名前の出ていない 1次の人の点を選ぶと、その点が選択中（is-selected）で名前を隠すクラスが付かず、詳細の見出しがその人の名前になる（S2-3-17 (6)）', async () => {
    await openSeedNetwork(552, 450);
    const hidden = await hiddenHop1();
    console.info(
      `S2-3-17 (6) 552×450 の画面で名前の出ていない 1次: ${hidden.map((id) => SEED_NETWORK.nodes.find((n) => n.id === id)!.name).join('・') || 'なし'}`,
    );
    // 置き換え（鈴木 一郎）で素通りしないよう、先に画面の隠れた 1次の人が、単体と同じ入力から計算した集まりと同じことを確かめる
    expect(hidden).toEqual(expectedHiddenHop1());
    const target = hidden[0] ?? seedIdOf('鈴木 一郎');
    const name = SEED_NETWORK.nodes.find((n) => n.id === target)!.name;
    act(() => {
      latestCy().$id(target).emit('tap');
    });
    await within(detailPane()).findByRole('heading', { level: 3, name: new RegExp(name) });
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([target]));
    expect(latestCy().$id(target).hasClass('label-hidden')).toBe(false);
  });

  it('S2-3: ネットワーク表示でも「図の人を一覧で選ぶ」の 1次の段に 1次の人が全員（キャンバスで名前が出ていない人を含む）並び、その行から選ぶと同じ点が選択中で詳細の見出しがその人になる（S2-3-17 (6)）', async () => {
    await openSeedNetwork(552, 450);
    const hidden = await hiddenHop1();
    expect(hidden).toEqual(expectedHiddenHop1());
    const section = await openFirstHopSection();
    for (const n of HOP1)
      expect(
        within(section).getByRole('button', { name: new RegExp(`^${n.name}`), hidden: true }),
        n.name,
      ).toBeTruthy();
    const target = hidden[0] ?? seedIdOf('鈴木 一郎');
    const name = SEED_NETWORK.nodes.find((n) => n.id === target)!.name;
    fireEvent.click(within(section).getByRole('button', { name: new RegExp(`^${name}`), hidden: true }));
    await within(detailPane()).findByRole('heading', { level: 3, name: new RegExp(name) });
    await waitFor(() => expect(selectedIds(latestCy())).toEqual([target]));
    expect(latestCy().$id(target).hasClass('label-hidden')).toBe(false);
  });
});
