// @vitest-environment node
// 名前の間引きの重なりの比べ方を全件の走査から BoxIndex へ替える技術タスクのテスト（Sprint 6。T6-2。Sprint 4 改善候補 3）。
// T6-2 は振る舞いを変えない置き換えなので、本番の placeLabels（graph/label-place.ts）の結果が、替える前の全件の走査の写し
// （test/label-place-reference.ts の placeLabelsByScan）とすべての点で同じであることを、同心円のシードと密集した合成の入力で確かめる。
// ネットワーク表示のシードの位置での同じ確かめは network-labels.test.ts（配置の関数が要るため分けた）。
// 置き換えたこと自体は、label-place.ts が BoxIndex を使っていること（ファイルの文字）で確かめる（実装の前は落ちる）
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { selfLabel, toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import { type LabelGroup, type LabelPerson, type LabelPlacementArgs, toLabelItems } from './labels';
import { type LabelItem, type LabelTier, placeLabels } from './label-place';
import { graphScale } from './scale';
import { placeLabelsByScan } from '../test/label-place-reference';
import { SEED_NETWORK, SEED_YAMADA_ID, seedIdOf } from '../test/seed-network-response';

function same(items: readonly LabelItem[], zoom: number): string[] {
  const a = placeLabels(items, zoom);
  const b = placeLabelsByScan(items, zoom);
  expect(a.size).toBe(b.size);
  return items
    .filter((it) => a.get(it.id) !== b.get(it.id))
    .map((it) => `${it.id}: ${a.get(it.id)} ≠ 全件 ${b.get(it.id)}`);
}

/** 同心円のシード（山田 太郎 中心）の名前の間引きの入力 */
function concentricItems(width: number, height: number, args: LabelPlacementArgs): LabelItem[] {
  const scale = graphScale(width, height);
  const persons = toGraphElements(SEED_NETWORK, SEED_YAMADA_ID, scale);
  const groups = toGroupElements(SEED_NETWORK, persons.nodes, scale, { width, height });
  const lp: LabelPerson[] = persons.nodes.map((n) => ({
    id: n.data.id,
    x: n.position.x,
    y: n.position.y,
    size: n.data.size,
    label: n.data.label,
    hop: n.data.hop,
    degree: n.data.degree,
  }));
  const lg: LabelGroup[] = groups.nodes.map((n) => {
    const d = n.data as unknown as { id: string; size: number; label: string; degree: number; labelRoom: boolean };
    return {
      id: d.id,
      x: n.position.x,
      y: n.position.y,
      size: d.size,
      label: d.label,
      degree: d.degree,
      labelRoom: d.labelRoom,
    };
  });
  return toLabelItems(lp, lg, args);
}

const NONE: LabelPlacementArgs = {
  selectedId: null,
  selfId: SEED_YAMADA_ID,
  centerId: SEED_YAMADA_ID,
  peerMatch: new Set(),
  groupMatch: new Set(),
  matchOrder: [],
};

/** 自分＝中心、選んでいる人（1次の 鈴木 一郎）、候補 8人（先頭5つが段3）とグループの候補2つ */
function busyArgs(): LabelPlacementArgs {
  const far = SEED_NETWORK.nodes.filter((n) => n.hop >= 2).map((n) => n.id);
  const peers = far.slice(0, 8);
  const groups = SEED_NETWORK.groups.slice(0, 2).map((g) => g.id);
  return {
    selectedId: seedIdOf('鈴木 一郎'),
    selfId: SEED_YAMADA_ID,
    centerId: SEED_YAMADA_ID,
    peerMatch: new Set(peers),
    groupMatch: new Set(groups),
    matchOrder: [...peers, ...groups],
  };
}

describe('T6-2: BoxIndex に替えても名前の間引きの結果が全件の走査と同じ', () => {
  it('T6-2: label-place.ts の重なりの比べ方が BoxIndex（graph/box-index.ts）を使っている（全件の走査から置き換えた）', () => {
    const src = readFileSync(new URL('./label-place.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    expect(src).toMatch(/import\s*\{[^}]*\bBoxIndex\b[^}]*\}\s*from\s*'\.\/box-index'/);
    expect(src).toMatch(/new\s+BoxIndex\s*\(/);
  });

  const CANVASES: [number, number][] = [
    [552, 450],
    [552, 436],
    [828, 471],
    [626, 441],
    [398, 370],
    [375, 517],
    [390, 549],
    [320, 318],
  ];
  for (const [w, h] of CANVASES) {
    it(`T6-2: 同心円のシード ${w}×${h} で、拡大率 0.4・最初の表示・1.5・2・3、選択なし・選択と候補ありのどれも、すべての点の結果（下・上・隠す）が全件の走査と同じ`, () => {
      const zoom0 = graphScale(w, h).zoom;
      for (const args of [NONE, busyArgs()]) {
        const items = concentricItems(w, h, args);
        for (const zoom of [0.4, zoom0, 1.5, 2, 3]) expect(same(items, zoom), `拡大率 ${zoom}`).toEqual([]);
      }
    });
  }

  /** 決まった種の擬似乱数（mulberry32。テストの入力を毎回同じにする） */
  function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 密集した合成の入力（ネットワーク表示のように点が塊に寄り、名前がよくぶつかる形）。段・候補・奥の帯・内側をまぜる */
  function denseItems(seed: number, count: number, spread: number): LabelItem[] {
    const r = rng(seed);
    const centers = Array.from({ length: 5 }, () => ({ x: (r() - 0.5) * spread, y: (r() - 0.5) * spread }));
    const names = ['山田 太郎', '佐藤', 'ABC', '防災テックの会', 'あ'.repeat(12), 'ﾃｽﾄ', '中村 健太'];
    return Array.from({ length: count }, (_, i) => {
      const c = centers[i % centers.length]!;
      const tier = (i === 0 ? 0 : i === 1 ? 1 : i === 2 ? 2 : 3 + Math.floor(r() * 5)) as LabelTier;
      return {
        id: `n${String(i).padStart(3, '0')}`,
        x: c.x + (r() - 0.5) * spread * 0.3,
        y: c.y + (r() - 0.5) * spread * 0.3,
        size: 6 + Math.floor(r() * 30),
        label: names[i % names.length]!,
        tier,
        order: Math.floor(r() * 20),
        halo: r() < 0.2,
        inner: tier <= 4 || r() < 0.1,
        back: tier >= 6 || (tier === 3 && r() < 0.5),
      };
    });
  }

  for (const [seed, count, spread] of [
    [1, 60, 300],
    [2, 150, 400],
    [3, 300, 600],
    [4, 300, 200],
  ] as const) {
    it(`T6-2: 密集した合成の入力（種 ${seed}・${count}点・広さ ${spread}）で、拡大率 0.45・0.8・1・1.5・3 のどれも全件の走査と同じ`, () => {
      const items = denseItems(seed, count, spread);
      for (const zoom of [0.45, 0.8, 1, 1.5, 3]) expect(same(items, zoom), `拡大率 ${zoom}`).toEqual([]);
    });
  }

  it('T6-2: 前提: 合成の入力では、どの拡大率でも隠れる名前と出る名前の両方がある（全部が出る・全部が隠れる入力で素通りしない）', () => {
    const items = denseItems(3, 300, 600);
    for (const zoom of [0.8, 1, 1.5, 3]) {
      const sides = [...placeLabelsByScan(items, zoom).values()];
      expect(sides.filter((s) => s === 'hidden').length, `拡大率 ${zoom}`).toBeGreaterThan(10);
      expect(sides.filter((s) => s !== 'hidden').length, `拡大率 ${zoom}`).toBeGreaterThan(10);
    }
  });

  it('T6-2: 前提: 写し（placeLabelsByScan）は、自分の名前を「あなた（名前）」の形で数える入力でも本番と同じ（道具の確かめ）', () => {
    expect(selfLabel('山田 太郎')).toBe('あなた（山田 太郎）');
    expect(same(concentricItems(552, 450, NONE), 1)).toEqual([]);
  });
});
