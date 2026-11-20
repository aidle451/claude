// @vitest-environment node
// ネットワーク表示の名前と本体の重なりの検算（Sprint 6。S2-3。graph-style.md §18.3・§18.6・§18.9〜§18.11、graph.md §11.2）。
// 受入条件 S2-3-17 (1)〜(5)（名前の数は記録だけ。範囲の線引き 10）・S2-3-18（本体の重なり）・S2-3-88（名前の重なりの検算を
// ネットワーク表示の位置で。label-overlap.test.ts・label-overlap-s4.test.ts の S2-4-21 の続き）・T6-3-03（552×436）、
// T6-2 のネットワーク表示の位置での確かめ（BoxIndex に替えても全件の走査と同じ）。
// 入力はシードを写した応答（db:seed の固定の id。画面・E2E と同じ位置）と F-N1〜F-N9。配置は networkPositions、キャンバスへの合わせ方は
// graph-style.md §18.3 の式（x × ringX × f、y × ringY × f）をテストの側で計算し、名前の間引きは本番の toLabelItems・placeLabels
// （§18.6: §13 の決まりをそのまま使い、グループの labelRoom はすべて false）で行う。数の期待値は書かない（S2-3-17 (1)・S2-3-95 と同じ扱い）
import type { Network } from '@scb/shared';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { selfLabel } from './elements';
import { type LabelPlacementArgs, toLabelItems } from './labels';
import { type LabelItem, type LabelSide, placeLabels } from './label-place';
import { networkPositions } from './network-layout';
import { groupSize, nodeSize } from './size';
import { type Box, type PlacedPoint, boxesOverlap, dotBoxOf, labelBoxOf, overlapsOf } from '../test/label-boxes';
import { placeLabelsByScan } from '../test/label-place-reference';
import { FIXED_INPUTS, copyOf } from '../test/network-fixtures';
import { type Fitted, bodyOverlap, fitToCanvas, screenBodies } from '../test/network-geometry';
import { SEED_NETWORK, SEED_YAMADA_ID, seedIdOf } from '../test/seed-network-response';

/** S2-3-17・S2-3-88 のキャンバス（graph-style.md §18.3 の表・§18.10。552×436 は T6-3） */
const CANVASES: [string, number, number][] = [
  ['PC 1280 開 552×450', 552, 450],
  ['PC 1280 開 条件なしで探した後 552×436', 552, 436],
  ['PC 1280 たたむ 828×471', 828, 471],
  ['PC 1024 たたむ 626×441', 626, 441],
  ['PC 1024 開 398×370', 398, 370],
  ['スマホ 375×517', 375, 517],
  ['スマホ 390×549', 390, 549],
];

/** 切り替えの箱（graph.md §11.2）: キャンバスの右上、上・右から --space-2、見込みの大きさ 176×44（画面の px） */
const SWITCH_W = 176;
const SWITCH_H = 44;
const SPACE_2 = (() => {
  const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const m = /--space-2\s*:\s*(\d+(?:\.\d+)?)px\s*;/.exec(css);
  if (!m) throw new Error('tokens.css に --space-2 がありません');
  return Number(m[1]);
})();

type Screen = { left: number; right: number; top: number; bottom: number };

function switchBox(width: number): Screen {
  return { left: width - SPACE_2 - SWITCH_W, right: width - SPACE_2, top: SPACE_2, bottom: SPACE_2 + SWITCH_H };
}

/** グラフの座標の箱を画面の px（キャンバスの左上が 0）にする */
function toScreen(b: Box, fit: Fitted): Screen {
  const cx = b.x * fit.zoom + fit.pan.x;
  const cy = b.y * fit.zoom + fit.pan.y;
  return {
    left: cx - (b.w * fit.zoom) / 2,
    right: cx + (b.w * fit.zoom) / 2,
    top: cy - (b.h * fit.zoom) / 2,
    bottom: cy + (b.h * fit.zoom) / 2,
  };
}

function rectsOverlap(a: Screen, b: Screen): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function circleHitsRect(cx: number, cy: number, r: number, b: Screen): boolean {
  const nx = Math.max(b.left, Math.min(cx, b.right));
  const ny = Math.max(b.top, Math.min(cy, b.bottom));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

const POSITIONS = new Map<Network, ReadonlyMap<string, { x: number; y: number }>>();
function layoutOf(net: Network): ReadonlyMap<string, { x: number; y: number }> {
  const known = POSITIONS.get(net);
  if (known) return known;
  const made: ReadonlyMap<string, { x: number; y: number }> = networkPositions(copyOf(net));
  POSITIONS.set(net, made);
  return made;
}

const NO_MATCH: LabelPlacementArgs = {
  selectedId: null,
  selfId: SEED_YAMADA_ID,
  centerId: SEED_YAMADA_ID,
  peerMatch: new Set(),
  groupMatch: new Set(),
  matchOrder: [],
};

/** シードのネットワーク表示の名前の間引きの入力（§18.6: 人は nodeSize、グループは groupSize・labelRoom false） */
function seedItems(fit: Fitted, args: LabelPlacementArgs): LabelItem[] {
  const net = SEED_NETWORK;
  const persons = net.nodes.map((n) => {
    const p = fit.pos.get(n.id)!;
    return {
      id: n.id,
      x: p.x,
      y: p.y,
      size: nodeSize(n.degree, n.id === net.center, fit.scale.node),
      label: n.id === args.selfId ? selfLabel(n.name) : n.name,
      hop: n.hop,
      degree: n.degree,
    };
  });
  const groups = net.groups.map((g) => {
    const p = fit.pos.get(g.id)!;
    return {
      id: g.id,
      x: p.x,
      y: p.y,
      size: groupSize(g.degree, fit.scale.node),
      label: g.name,
      degree: g.degree,
      labelRoom: false,
    };
  });
  return toLabelItems(persons, groups, args);
}

function placedPoints(items: readonly LabelItem[], res: ReadonlyMap<string, LabelSide>): PlacedPoint[] {
  return items.map((it) => {
    const side = res.get(it.id);
    return {
      id: it.id,
      x: it.x,
      y: it.y,
      size: it.size,
      label: it.label,
      halo: it.halo,
      always: it.tier <= 2,
      side: side === undefined || side === 'hidden' ? null : side,
      tier: it.tier,
      back: it.back === true,
    };
  });
}

const HOP1 = SEED_NETWORK.nodes.filter((n) => n.hop === 1);
const nameOf = (id: string) =>
  SEED_NETWORK.nodes.find((n) => n.id === id)?.name ?? SEED_NETWORK.groups.find((g) => g.id === id)?.name ?? id;

type Initial = { fit: Fitted; items: LabelItem[]; res: Map<string, LabelSide>; hiddenHop1: string[] };

function initial(width: number, height: number): Initial {
  const fit = fitToCanvas(layoutOf(SEED_NETWORK), width, height);
  const items = seedItems(fit, NO_MATCH);
  const res = placeLabels(items, fit.zoom);
  const hiddenHop1 = HOP1.filter((n) => res.get(n.id) === 'hidden').map((n) => n.id);
  return { fit, items, res, hiddenHop1 };
}

function compareItems(a: LabelItem, b: LabelItem): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  if (a.order !== b.order) return a.order - b.order;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * 名前の出ていない 1次の人が隠れる理由（graph-style.md §13.4 の段4 の数え直し）: 名前を置ける側（下・上）のどれもが、
 * 先に置いた名前の箱か、かけてはいけない点（外側の点＝段6・段7 と、名前の出なかった段3 の奥の帯の人を除く点）の箱と重なる。
 * 返すのは側ごとの「重なる相手」（空の側があれば、隠れる理由が無い）
 */
function hideReasons(items: readonly LabelItem[], res: ReadonlyMap<string, LabelSide>, id: string, zoom: number) {
  const sorted = [...items].sort(compareItems);
  const me = sorted.find((it) => it.id === id)!;
  const before = sorted.slice(0, sorted.indexOf(me)).filter((it) => res.get(it.id) !== 'hidden');
  const c = 2 / zoom;
  const reasons: Record<'below' | 'above', string[]> = { below: [], above: [] };
  for (const side of ['below', 'above'] as const) {
    const box = labelBoxOf(me, side, zoom);
    for (const it of before) {
      const s = res.get(it.id)!;
      if (s !== 'hidden' && boxesOverlap(box, labelBoxOf(it, s, zoom), c)) reasons[side].push(`名前 ${nameOf(it.id)}`);
    }
    for (const it of items) {
      if (it.id === id) continue;
      const outer = it.tier >= 6 || (it.tier === 3 && res.get(it.id) === 'hidden' && it.back === true);
      if (outer) continue;
      if (boxesOverlap(box, dotBoxOf(it), c)) reasons[side].push(`点 ${nameOf(it.id)}`);
    }
  }
  return reasons;
}

describe('ネットワーク表示の名前（範囲の線引き 10。1次の名前の数は記録だけ。S2-3-17）', () => {
  const records: string[] = [];

  for (const [label, w, h] of CANVASES) {
    it(`S2-3: ${label} の最初の表示（選択なし・候補なし）で、出ている名前の数と名前の出ていない 1次の人を記録し、中心の名前（あなた（山田 太郎））が出ていて、その箱にほかの出ている名前の箱が重ならない（S2-3-17 (1)(2)）`, () => {
      const { fit, items, res, hiddenHop1 } = initial(w, h);
      const shown = (pred: (it: LabelItem) => boolean) =>
        items.filter((it) => pred(it) && res.get(it.id) !== 'hidden').length;
      const isGroup = (it: LabelItem) => SEED_NETWORK.groups.some((g) => g.id === it.id);
      const hopOf = (it: LabelItem) => SEED_NETWORK.nodes.find((n) => n.id === it.id)?.hop ?? -1;
      const line =
        `S2-3-17 (1) ${label}（拡大率 ${fit.zoom.toFixed(3)}）: 中心 ${shown((it) => hopOf(it) === 0)}・` +
        `1次 ${shown((it) => hopOf(it) === 1)}/${HOP1.length}・グループ ${shown(isGroup)}/${SEED_NETWORK.groups.length}・` +
        `2次 ${shown((it) => hopOf(it) === 2)}・3次 ${shown((it) => hopOf(it) === 3)}・` +
        `人 ${shown((it) => !isGroup(it))}/${SEED_NETWORK.nodes.length}。名前の出ていない 1次: ${hiddenHop1.map(nameOf).join('・') || 'なし'}`;
      console.info(line);
      records.push(line);
      // (2) 中心の名前
      const center = items.find((it) => it.id === SEED_YAMADA_ID)!;
      expect(center.label).toBe('あなた（山田 太郎）');
      const cs = res.get(center.id);
      expect(cs, '中心の名前が隠れている').not.toBe('hidden');
      const cbox = labelBoxOf(center, cs as 'below' | 'above', fit.zoom);
      const hits = items
        .filter((it) => it.id !== center.id && res.get(it.id) !== 'hidden')
        .filter((it) => boxesOverlap(cbox, labelBoxOf(it, res.get(it.id) as 'below' | 'above', fit.zoom), 2 / fit.zoom))
        .map((it) => nameOf(it.id));
      expect(hits, '中心の名前に重なる名前').toEqual([]);
    });
  }

  it('S2-3: 7つのキャンバスのすべてで (1) の記録が出ている（S2-3-17 (1)）', () => {
    expect(records).toHaveLength(CANVASES.length);
    for (const r of records) expect(r).toMatch(/1次 \d+\/7/);
  });

  for (const [label, w, h] of CANVASES) {
    it(`S2-3: ${label} の最初の表示で、出ている名前の箱どうしが重ならない（段0〜2 どうしを除く）。名前の出ていない 1次の人はそれぞれ、下・上のどちらに置いても先に置いた名前か、かけてはいけない点の箱と重なる（隠れる理由がある）（S2-3-17 (3)）`, () => {
      const { fit, items, res, hiddenHop1 } = initial(w, h);
      expect(overlapsOf(placedPoints(items, res), fit.zoom, { dots: false })).toEqual([]);
      for (const id of hiddenHop1) {
        const reasons = hideReasons(items, res, id, fit.zoom);
        console.info(
          `S2-3-17 (3) ${label}: ${nameOf(id)} の下は ${reasons.below.join('・')}、上は ${reasons.above.join('・')} と重なる`,
        );
        expect(reasons.below.length, `${nameOf(id)} の下に置けるのに隠れている`).toBeGreaterThan(0);
        expect(reasons.above.length, `${nameOf(id)} の上に置けるのに隠れている`).toBeGreaterThan(0);
      }
    });
  }

  for (const [label, w, h] of CANVASES.filter(([, w0, h0]) =>
    [552 * 1000 + 450, 398 * 1000 + 370, 375 * 1000 + 517].includes(w0 * 1000 + h0),
  )) {
    it(`S2-3: ${label} の最初の表示で、中心の点と名前の箱、出ている 1次とグループの名前の箱が、右上の切り替えの箱（${SWITCH_W}×${SWITCH_H}、上・右から --space-2）と重ならない。2次・3次の点と名前がかかる数は記録する（S2-3-17 (4)）`, () => {
      const { fit, items, res } = initial(w, h);
      const box = switchBox(w);
      const bodies = screenBodies(SEED_NETWORK, fit);
      const center = bodies.find((b) => b.isCenter)!;
      expect(circleHitsRect(center.x, center.y, center.size / 2, box), '中心の点が切り替えの箱にかかる').toBe(false);
      const hits: string[] = [];
      const backHits: string[] = [];
      for (const it of items) {
        const side = res.get(it.id);
        const hop = SEED_NETWORK.nodes.find((n) => n.id === it.id)?.hop;
        const front = hop === undefined || hop <= 1;
        if (
          side !== undefined &&
          side !== 'hidden' &&
          rectsOverlap(toScreen(labelBoxOf(it, side, fit.zoom), fit), box)
        ) {
          (front ? hits : backHits).push(`名前 ${nameOf(it.id)}`);
        }
        const body = bodies.find((b) => b.id === it.id)!;
        if (!front && circleHitsRect(body.x, body.y, body.size / 2, box)) backHits.push(`点 ${nameOf(it.id)}`);
      }
      console.info(
        `S2-3-17 (4) ${label}: 切り替えの箱にかかる 2次・3次 ${backHits.length}（${backHits.join('・') || 'なし'}）`,
      );
      expect(hits, '切り替えの箱にかかる中心・1次・グループの名前').toEqual([]);
    });
  }

  it('S2-3: 名前の出ていない 1次の人のそれぞれを選んだ形（段0）で間引きをやり直すと、その人の名前が出る（552×450 で0人なら 398×370 で。どこも0人なら対象なしと出力する）（S2-3-17 (5)）', () => {
    let target: { label: string; w: number; h: number; ids: string[] } | null = null;
    for (const [label, w, h] of [CANVASES[0]!, CANVASES[4]!]) {
      const { hiddenHop1 } = initial(w, h);
      if (hiddenHop1.length > 0) {
        target = { label, w, h, ids: hiddenHop1 };
        break;
      }
      console.info(`S2-3-17 (5) ${label}: 名前の出ていない 1次の人は0人`);
    }
    if (target === null) {
      console.info('S2-3-17 (5): どのキャンバスでも名前の出ていない 1次の人がいないので、対象なし');
      return;
    }
    const fit = fitToCanvas(layoutOf(SEED_NETWORK), target.w, target.h);
    for (const id of target.ids) {
      const items = seedItems(fit, { ...NO_MATCH, selectedId: id });
      const res = placeLabels(items, fit.zoom);
      console.info(`S2-3-17 (5) ${target.label}: ${nameOf(id)} を選ぶと名前は ${res.get(id)}`);
      expect(res.get(id), nameOf(id)).not.toBe('hidden');
    }
  });
});

describe('本体の重なり（graph-style.md §18.10 の合格の条件 4b。S2-3-18）', () => {
  const INPUTS: [string, Network][] = [['シードを写した応答', SEED_NETWORK], ...FIXED_INPUTS];
  for (const [label, w, h] of [
    ['PC 1280 開 552×450', 552, 450],
    ['PC 1024 開 398×370', 398, 370],
    ['スマホ 375×517', 375, 517],
  ] as const) {
    for (const [name, net] of INPUTS) {
      it(`S2-3: ${name}・${label} の最初の表示で、中心の円にほかの点の本体（円・四角）が重ならず、中心以外の本体どうしもどの組も重ならない（S2-3-18）`, () => {
        const fit = fitToCanvas(layoutOf(net), w, h);
        const bodies = screenBodies(net, fit);
        const centerHits: string[] = [];
        const otherHits: string[] = [];
        for (let i = 0; i < bodies.length; i += 1)
          for (let j = i + 1; j < bodies.length; j += 1) {
            const [a, b] = [bodies[i]!, bodies[j]!];
            const depth = bodyOverlap(a, b);
            if (depth <= 1e-6) continue;
            (a.isCenter || b.isCenter ? centerHits : otherHits).push(`${a.id}–${b.id} ${depth.toFixed(3)}px`);
          }
        expect(centerHits, '中心の円との重なり').toEqual([]);
        expect(otherHits, '中心以外の本体どうしの重なり').toEqual([]);
      });
    }
  }
});

describe('名前の重なりの検算をネットワーク表示の位置で（S2-4-21 の続き。S2-3-88・T6-3-03）', () => {
  const far = SEED_NETWORK.nodes.filter((n) => n.hop >= 2).map((n) => n.id);
  const CANDIDATES = far.slice(0, 5);
  const BUSY: LabelPlacementArgs = {
    ...NO_MATCH,
    selectedId: seedIdOf('鈴木 一郎'),
    peerMatch: new Set(CANDIDATES),
    matchOrder: CANDIDATES,
  };

  for (const [label, w, h] of CANVASES) {
    it(`S2-3: ${label}・最初の表示・1.5・2・3 で、選択なし・候補なしの時も、自分・候補5人・選んでいる人がいる時も、出ている名前の箱どうしが重ならない（段0〜2 どうしを除く）。選択なし・候補なしでは、2・3 で出ている名前の数が最初の表示より減らない（S2-3-88${w === 552 && h === 436 ? '・T6-3-03' : ''}）`, () => {
      const fit = fitToCanvas(layoutOf(SEED_NETWORK), w, h);
      const counts = new Map<number, number>();
      for (const args of [NO_MATCH, BUSY]) {
        const items = seedItems(fit, args);
        for (const zoom of [fit.zoom, 1.5, 2, 3]) {
          const res = placeLabels(items, zoom);
          expect(overlapsOf(placedPoints(items, res), zoom, { dots: false }), `拡大率 ${zoom}`).toEqual([]);
          if (args.selectedId !== null) expect(res.get(args.selectedId), '選んでいる人の名前').not.toBe('hidden');
          if (args === NO_MATCH) counts.set(zoom, [...res.values()].filter((s) => s !== 'hidden').length);
        }
      }
      const first = counts.get(fit.zoom)!;
      console.info(
        `S2-3-88 ${label}: 出ている名前 最初 ${first}・1.5 ${counts.get(1.5)}・2 ${counts.get(2)}・3 ${counts.get(3)}`,
      );
      expect(counts.get(2)!).toBeGreaterThanOrEqual(first);
      expect(counts.get(3)!).toBeGreaterThanOrEqual(first);
    });
  }

  for (const [label, w, h] of CANVASES) {
    it(`T6-2: ${label} のネットワーク表示の位置で、拡大率 0.4・最初の表示・1.5・2・3、選択なし・ありのどれも、名前の間引きの結果が全件の走査と同じ（T6-2）`, () => {
      const fit = fitToCanvas(layoutOf(SEED_NETWORK), w, h);
      for (const args of [NO_MATCH, BUSY]) {
        const items = seedItems(fit, args);
        for (const zoom of [0.4, fit.zoom, 1.5, 2, 3]) {
          const a = placeLabels(items, zoom);
          const b = placeLabelsByScan(items, zoom);
          expect(
            items.filter((it) => a.get(it.id) !== b.get(it.id)).map((it) => nameOf(it.id)),
            `拡大率 ${zoom}`,
          ).toEqual([]);
        }
      }
    });
  }
});
