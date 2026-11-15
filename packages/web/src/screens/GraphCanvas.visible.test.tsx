// 図の部品が「図が見えているか」（visible）を受け取り、見えていない間は脈打たないことのテスト（Sprint 5。T5-2-20 の最後の文）
// 画面仕様: graph-style.md §15.5（図の部品は visible: boolean を受け取り、false から true に替わった時に判定する。
//          見えない間に中心を替える → 見えても付かない）、mobile.md §10
// スマホでは、ほかのタブの間はグラフのペインに inert が付き中心を替える部品に届かないので、画面のテストでは作れない。
// ここでは GraphCanvas を直に描き、visible と network（中心）・selectedId（注目の点）を替える
import { act, cleanup, render } from '@testing-library/react';
import type { Network } from '@scb/shared';
import { createElement, createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubMatchMedia } from '../test/fake-api';
import { ID, NETWORK_SATO, NETWORK_SELF } from '../test/fixtures';
import { latestCy, resetCreated } from '../test/cy-registry';
import { GraphCanvas, type GraphCanvasControl, NO_MATCH } from './GraphCanvas';
import { NO_PULSE_HOLD } from './GraphPane';

vi.mock('../graph/createCy', async () => {
  const m = await import('../test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  resetCreated();
  stubMatchMedia(true);
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 描き直しのたびに同じ物を渡す（関数や ref が替わると Cytoscape.js を作り直す部品があるため。App も同じ物を渡している） */
const STABLE = { onSelect: () => {}, controlRef: createRef<GraphCanvasControl>() };

type CanvasProps = {
  network: Network;
  selectedId: string | null;
  focusId: string;
  visible: boolean;
};

function props(p: CanvasProps) {
  return {
    network: p.network,
    selfId: ID.self,
    selectedId: p.selectedId,
    focusId: p.focusId,
    pulseHold: NO_PULSE_HOLD,
    match: NO_MATCH,
    label: 'つながりの図',
    onSelect: STABLE.onSelect,
    controlRef: STABLE.controlRef,
    visible: p.visible,
  };
}

async function seenWithin(ms: number): Promise<boolean> {
  let seen = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    if (latestCy().edges('.is-pulse').length > 0) seen = true;
  }
  return seen;
}

async function rises(ms: number): Promise<number> {
  let n = 0;
  let was = false;
  for (let t = 0; t < ms; t += 250) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    const on = latestCy().edges('.is-pulse').length > 0;
    if (on && !was) n += 1;
    was = on;
  }
  return n;
}

const SELF = NETWORK_SELF as unknown as Network;
const SATO = NETWORK_SATO as unknown as Network;

describe('GraphCanvas の visible（graph-style.md §15.5。T5-2-20）', () => {
  it('T5-2: visible が false の間に注目の点が変わる（別の点を選ぶ）→ is-pulse が付かない。true にする → 注目の線に3回付く（T5-2-20）', async () => {
    const r = render(
      createElement(GraphCanvas, props({ network: SELF, selectedId: null, focusId: ID.self, visible: true })),
    );
    // 最初の表示の脈打ちを終わらせる
    await seenWithin(5_000);
    r.rerender(
      createElement(GraphCanvas, props({ network: SELF, selectedId: null, focusId: ID.self, visible: false })),
    );
    r.rerender(
      createElement(GraphCanvas, props({ network: SELF, selectedId: ID.suzuki, focusId: ID.suzuki, visible: false })),
    );
    expect(await seenWithin(5_000)).toBe(false);
    r.rerender(
      createElement(GraphCanvas, props({ network: SELF, selectedId: ID.suzuki, focusId: ID.suzuki, visible: true })),
    );
    expect(await rises(6_000)).toBe(3);
  });

  it('T5-2: visible が false の間に中心を替える（network が別の中心の図になる）→ true にしても付かない（T5-2-20）', async () => {
    const r = render(
      createElement(GraphCanvas, props({ network: SELF, selectedId: null, focusId: ID.self, visible: true })),
    );
    await seenWithin(5_000);
    r.rerender(
      createElement(GraphCanvas, props({ network: SELF, selectedId: ID.suzuki, focusId: ID.suzuki, visible: false })),
    );
    r.rerender(
      createElement(GraphCanvas, props({ network: SATO, selectedId: null, focusId: ID.sato, visible: false })),
    );
    expect(await seenWithin(3_000)).toBe(false);
    r.rerender(createElement(GraphCanvas, props({ network: SATO, selectedId: null, focusId: ID.sato, visible: true })));
    expect(await seenWithin(6_000)).toBe(false);
  });

  it('T5-2: visible が true のままなら、今までどおり注目の点が変わった時にその場で脈打つ（PC と同じ）（T5-2-20）', async () => {
    const r = render(
      createElement(GraphCanvas, props({ network: SELF, selectedId: null, focusId: ID.self, visible: true })),
    );
    await seenWithin(5_000);
    r.rerender(
      createElement(GraphCanvas, props({ network: SELF, selectedId: ID.suzuki, focusId: ID.suzuki, visible: true })),
    );
    expect(await rises(6_000)).toBe(3);
  });
});
