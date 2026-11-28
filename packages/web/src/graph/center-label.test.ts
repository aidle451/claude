// @vitest-environment node
// 中心・自分の名前の側の回帰テスト（Sprint 6 C1 の動作確認の要修正1。graph-style.md §13.4 の段1 の行・§13.5 の z・
// §13.8 (17)・§18.6.1・§18.11 の「中心の名前の回帰テスト」「実測のキャンバスの大きさを名前の検算に足す」）。
// 受入条件の番号は architect・オーケストレーターが付ける（ui-designer の報告 sprint-6-C1-ui-check-fix.md の申し送り 1）。
//
// 起きたこと: ネットワーク表示で人を選ぶと、中心の名前「あなた（山田 太…）」が上に回り、上にいる手前の 1次の点
// （z が中心より大きい。PC 1280 で 鈴木 一郎、スマホ 375 で 田中 陽子・遠藤 京子・鈴木 一郎）の陰になった。
// 直した決まり（段1・2）: (a) 下がどの点・名前とも重ならない → 下 (b) 上が同じ → 上 (c) 下が「名前より手前に描かれる物」
// （段0 の点と名前・先に置いた段0〜1 の名前・z が自分より大きい点）と重ならない → 下 (d) 上が同じ → 上 (e) 下。
// LabelItem に z?: number を足す（無い時は「手前に描かれる点」に数えない。段0 の点は z によらず数える）。
//
// このファイルで確かめること:
//   (17) placeLabels の決めた入力（§13.8 (17) の (a)〜(i)）。(b)・(d) の z の小さい形・(f) の段0 の点・(g)・(i) は直す前の決まりで落ちる
//        z の大きい点は、点の箱でなく描いた形（本体。候補は黄色の帯の片側 7 を足す）と名前の箱（間なし）が 0 より大きく
//        重なる時に「手前」と数える（2026-11-20 の決め直し。§18.6.1。(h)(i) で確かめる）。段0 の点は点の箱のまま
//   (2) シードを写した応答（db:seed の固定の id）のネットワーク表示で、選択なし＋51 通りの選択 × キャンバス 12（見込み 7・実測 5）
//       × 拡大率（最初の表示・2）: 中心の名前の箱に、中心より z の大きい点（選んでいる点を除く）の本体が 2px を超えて重ならない
//   (3) 同心円でも同じ組で (2) が成り立ち、中心の名前の側が直す前の決まり（写しの legacyMustShow）と同じ
//   配線: 描画なしの Cytoscape.js で、applyLabelPlacement が要素の data('z') を名前の側に使う（動作確認の再現の形）
// z は本番の toLabelItems が入れる形（§13.5）に頼らず、テストの側で LabelItem に付けてから placeLabels を呼ぶ（純関数の確かめ）。
// 配線のテストだけが本番の applyLabelPlacement → toLabelItems の z の受け渡しを見る
import type { Network } from '@scb/shared';
import cytoscape from 'cytoscape';
import { afterEach, describe, expect, it } from 'vitest';
import { toGraphElements } from './elements';
import { toGroupElements } from './group-elements';
import {
  type LabelGroup,
  type LabelPerson,
  type LabelPlacementArgs,
  applyLabelPlacement,
  toLabelItems,
} from './labels';
import { type LabelItem, type LabelSide, placeLabels } from './label-place';
import { networkPositions } from './network-layout';
import { graphScale, viewportFor } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';
import { networkLayout } from './view-layout';
import { labelBoxOf } from '../test/label-boxes';
import { placeLabelsByScan } from '../test/label-place-reference';
import { copyOf } from '../test/network-fixtures';
import { type XY, expectedNetworkZ, fitToCanvas } from '../test/network-geometry';
import { SEED_NO_MATCH, seedNetworkLabelItems } from '../test/network-label-items';
import { SEED_NETWORK, SEED_YAMADA_ID, seedIdOf } from '../test/seed-network-response';

/** z を持てる入力（§13.5。実装の前は LabelItem に z が無いので、ここで足した形で渡す） */
type ZItem = LabelItem & { z?: number };

function place(items: readonly ZItem[], zoom: number): Map<string, LabelSide> {
  return (placeLabels as unknown as (i: readonly ZItem[], z: number) => Map<string, LabelSide>)(items, zoom);
}

// ---------------------------------------------------------------------------------------------
// (17) 段1・2 の側（§13.8 (17)。§18.6.1 の (a)〜(e)）
// ---------------------------------------------------------------------------------------------
// 名前を置く点 c（0,0・大きさ 24・名前「あなた（山田）」の幅 88）の名前の箱（z 1）は、下 x −44〜44・y 16〜36、上 y −36〜−16。
// 下の点 dn（0,40）・上の点 up（0,−40）の点の箱（一辺 36）が、それぞれ下・上の名前の箱にかかる。c の z は 1500。
// 段0 の点 s は2つの置き方:
//   nameBelow: (70,10)・大きさ 20・「選んだ人」（幅 52）。s の名前は下（y 24〜44・x 44〜96）で c の下の名前にかかり、s の点の箱は
//              c の名前にかからない（名前だけがかかる形）
//   dotBelow:  (0,40)・大きさ 24。s の点の箱が c の下の名前にかかり、s の名前は下（y 56〜76）で c の名前にかからない（点だけがかかる形）
describe('(17) 段1・2（自分・中心）の名前の側（graph-style.md §13.8 (17)・§18.6.1。Sprint 6 C1 の動作確認の要修正1）', () => {
  const Z_C = 1500;

  function center(tier: 1 | 2, z: number | null = Z_C, label = 'あなた（山田）'): ZItem {
    const it: ZItem = { id: 'c', x: 0, y: 0, size: 24, label, tier, order: 0, halo: false, inner: true };
    if (z !== null) it.z = z;
    return it;
  }
  function dot(id: 'dn' | 'up', z: number | null, tier: 4 | 6 = 4): ZItem {
    const it: ZItem = { id, x: 0, y: id === 'dn' ? 40 : -40, size: 24, label: id, tier, order: 9, halo: false };
    if (z !== null) it.z = z;
    return it;
  }
  /**
   * (h)(i) の上の点（2026-11-20 の決め直し。§13.8 (17) の (h)(i)）: (0, y)・大きさ 24。y −50 では描いた形は y −62〜−38 で、
   * c の上の名前の箱（y −36〜−16）にかからず、点の箱（一辺 36 → y −68〜−32）と間にだけかかる。候補（halo）なら描いた形は
   * 片側 7 を足した一辺 38（y −69〜−31）で上の名前にかかる。y −48 は描いた形の縁（y −36）が名前の箱の縁にちょうど接する（重なり 0）
   */
  function upAt(y: number, z: number, halo = false): ZItem {
    return { id: 'up', x: 0, y, size: 24, label: 'up', tier: halo ? 3 : 4, order: 9, halo, z };
  }
  function selected(form: 'nameBelow' | 'dotBelow', z: number | null = 1000): ZItem {
    const it: ZItem =
      form === 'nameBelow'
        ? { id: 's', x: 70, y: 10, size: 20, label: '選んだ人', tier: 0, order: 0, halo: false }
        : { id: 's', x: 0, y: 40, size: 24, label: '選んだ人', tier: 0, order: 0, halo: false };
    if (z !== null) it.z = z;
    return it;
  }

  for (const tier of [1, 2] as const) {
    const who = tier === 1 ? '段1 自分（中心が自分）' : '段2 中心（自分でない）';

    it(`S6-C1-要修正1: (17a) ${who} — 下が z の小さい点に、上が z の大きい点にかかる → below（今と同じ）`, () => {
      const res = place([center(tier), dot('dn', 500, 6), dot('up', 1600)], 1);
      expect(res.get('c')).toBe('below');
    });

    it(`S6-C1-要修正1: (17b) ${who} — 下が段0 の名前に、上が z の大きい点にかかる → below（直す前は above。要修正1 の形）`, () => {
      const items = [center(tier), selected('nameBelow'), dot('up', 1600)];
      const res = place(items, 1);
      expect(res.get('s'), '前提: 段0 の名前は下').toBe('below');
      expect(res.get('c')).toBe('below');
    });

    it(`S6-C1-要修正1: (17b) ${who} — z が同じ点は手前と数えない（下が段0 の名前に、上が z の等しい点にかかる → above）`, () => {
      const res = place([center(tier), selected('nameBelow'), dot('up', Z_C)], 1);
      expect(res.get('c')).toBe('above');
    });

    it(`S6-C1-要修正1: (17c) ${who} — 下が段0 の名前に、上が z の小さい点にだけかかる → above`, () => {
      const res = place([center(tier), selected('nameBelow'), dot('up', 1400)], 1);
      expect(res.get('c')).toBe('above');
    });

    it(`S6-C1-要修正1: (17d) ${who} — 下が段0 の点（選んでいる点の本体）に、上が z の大きい点にかかる → below`, () => {
      const items = [center(tier), selected('dotBelow'), dot('up', 1600)];
      const res = place(items, 1);
      expect(res.get('s'), '前提: 段0 の名前は下（c の名前にかからない）').toBe('below');
      expect(res.get('c')).toBe('below');
    });

    it(`S6-C1-要修正1: (17d) ${who} — 下が段0 の点に、上が z の小さい点にだけかかる → above（段0 の点は z によらず手前。直す前は below）`, () => {
      // 段0 の点の z を中心より小さくしても手前と数える（選んでいる点は z-index 2000 で一番手前に描かれる。§7 の 11）
      const res = place([center(tier), selected('dotBelow', 100), dot('up', 1400)], 1);
      expect(res.get('c')).toBe('above');
    });

    it(`S6-C1-要修正1: (17e) ${who} — 下と上がどちらも空いている → below、下だけ空いている → below、上だけ空いている → above（今と同じ）`, () => {
      expect(place([center(tier)], 1).get('c')).toBe('below');
      expect(place([center(tier), dot('up', 1600)], 1).get('c')).toBe('below');
      expect(place([center(tier), dot('dn', 1600)], 1).get('c')).toBe('above');
      expect(place([center(tier), dot('dn', 500, 6)], 1).get('c')).toBe('above');
    });

    it(`S6-C1-要修正1: (17f) ${who} — z を書かない入力は、段0 の点・名前と先に置いた名前だけを手前と数える`, () => {
      // 段0 の名前が下に、z の無い点が上にかかる → 上の点は手前でない → above（今と同じ）
      expect(place([center(tier, null), selected('nameBelow', null), dot('up', null)], 1).get('c')).toBe('above');
      // 段0 の点が下に、z の無い点が上にかかる → 段0 の点は手前 → above（段0 の点を数えるのは新しい。直す前は below）
      expect(place([center(tier, null), selected('dotBelow', null), dot('up', null)], 1).get('c')).toBe('above');
      // 点だけが上下にかかる（段0 なし）→ どちらも手前でない → below（今のテストの入力。label-place.test.ts の段1 の例と同じ形）
      expect(place([center(tier, null), dot('dn', null, 6), dot('up', null, 6)], 1).get('c')).toBe('below');
    });

    it(`S6-C1-要修正1: (17h) ${who} — 下が段0 の名前に、上が z の大きい点の点の箱と間にだけかかり描いた形にかからない → above`, () => {
      const items = [center(tier), selected('nameBelow'), upAt(-50, 1600)];
      const res = place(items, 1);
      expect(res.get('s'), '前提: 段0 の名前は下').toBe('below');
      expect(res.get('c')).toBe('above');
    });

    it(`S6-C1-要修正1: (17h) ${who} — 描いた形の縁が上の名前の箱にちょうど接する（重なり 0）のは、かからないと数える → above`, () => {
      expect(place([center(tier), selected('nameBelow'), upAt(-48, 1600)], 1).get('c')).toBe('above');
    });

    it(`S6-C1-要修正1: (17i) ${who} — (h) と同じ配置で、上の点が候補（halo）で黄色の帯（片側 7）に上がかかる → below`, () => {
      const items = [center(tier), selected('nameBelow'), upAt(-50, 1600, true)];
      const res = place(items, 1);
      expect(res.get('s'), '前提: 段0 の名前は下').toBe('below');
      expect(res.get('c')).toBe('below');
    });

    it(`S6-C1-要修正1: (17i) ${who} — 候補でも z が中心より小さければ手前と数えない → above`, () => {
      expect(place([center(tier), selected('nameBelow'), upAt(-50, 1400, true)], 1).get('c')).toBe('above');
    });

    it(`S6-C1-要修正1: (17) ${who} — 写し（placeLabelsByScan）も同じ結果（直した決まりの写しの確かめ）`, () => {
      const cases: ZItem[][] = [
        [center(tier), dot('dn', 500, 6), dot('up', 1600)],
        [center(tier), selected('nameBelow'), dot('up', 1600)],
        [center(tier), selected('nameBelow'), dot('up', Z_C)],
        [center(tier), selected('nameBelow'), dot('up', 1400)],
        [center(tier), selected('dotBelow'), dot('up', 1600)],
        [center(tier), selected('dotBelow', 100), dot('up', 1400)],
        [center(tier, null), selected('dotBelow', null), dot('up', null)],
        [center(tier), selected('nameBelow'), upAt(-50, 1600)],
        [center(tier), selected('nameBelow'), upAt(-48, 1600)],
        [center(tier), selected('nameBelow'), upAt(-50, 1600, true)],
        [center(tier), selected('nameBelow'), upAt(-50, 1400, true)],
      ];
      const want = ['below', 'below', 'above', 'above', 'below', 'above', 'above', 'above', 'above', 'below', 'above'];
      expect(cases.map((c) => placeLabelsByScan(c, 1).get('c'))).toEqual(want);
    });
  }

  // 段2（中心が自分でない）: 先に置いた段1（自分）の名前も「手前」と数える。自分 me は (70,10)・大きさ 20・名前の幅 88 で、
  // 名前は下（y 24〜44・x 26〜114）に出て c（名前「中心の人」の幅 52 → 下 x −26〜26・y 16〜36）の下の名前にかかる
  function self(z = 1450): ZItem {
    return {
      id: 'me',
      x: 70,
      y: 10,
      size: 20,
      label: 'あなた（山田）',
      tier: 1,
      order: 0,
      halo: false,
      inner: true,
      z,
    };
  }

  it('S6-C1-要修正1: (17g) 段2 — 下が先に置いた段1（自分）の名前に、上が z の小さい点にだけかかる → above（直す前は below）', () => {
    const res = place([center(2, Z_C, '中心の人'), self(), dot('up', 1400)], 1);
    expect(res.get('me'), '前提: 自分の名前は下').toBe('below');
    expect(res.get('c')).toBe('above');
  });

  it('S6-C1-要修正1: (17g) 段2 — 下が先に置いた段1（自分）の名前に、上が z の大きい点にかかる → below', () => {
    const res = place([center(2, Z_C, '中心の人'), self(), dot('up', 1600)], 1);
    expect(res.get('c')).toBe('below');
  });

  it('S6-C1-要修正1: (17) 前提: 上の点の描いた形と上の名前の箱の重なり（(a)(b)(d)(g) は 0 より大きい、(h) は 0 以下、(i) は 0 より大きい）', () => {
    // 描いた形（人は円の直径の正方形、候補は片側 matchHalo を足す）と名前の箱（§13.3。間なし）の縦の重なり（グラフの座標）
    const bodyOverlap = (c: ZItem, up: ZItem): number => {
      const box = labelBoxOf(c, 'above', 1);
      const half = up.size / 2 + (up.halo ? GRAPH_TOKENS.matchHalo : 0);
      const w = Math.min(box.x + box.w / 2, up.x + half) - Math.max(box.x - box.w / 2, up.x - half);
      const h = Math.min(box.y + box.h / 2, up.y + half) - Math.max(box.y - box.h / 2, up.y - half);
      return Math.min(w, h);
    };
    expect(bodyOverlap(center(1), dot('up', 1600)), '(a)(b)(d)').toBeGreaterThan(0);
    expect(bodyOverlap(center(2, Z_C, '中心の人'), dot('up', 1600)), '(g)').toBeGreaterThan(0);
    expect(bodyOverlap(center(1), upAt(-50, 1600)), '(h)').toBeLessThan(0);
    expect(bodyOverlap(center(1), upAt(-48, 1600)), '(h) 接する').toBe(0);
    expect(bodyOverlap(center(1), upAt(-50, 1600, true)), '(i)').toBeGreaterThan(0);
  });

  it('S6-C1-要修正1: (17) 段3〜7 と段0 の側は z を足しても変わらない（z は段1・2 の側だけに使う）', () => {
    // 段6 の名前 n（下が 1次の点にかかり、上が z の大きい点にかかる）→ hidden のまま。段0 は (8) の決まりのまま
    const n: ZItem = { id: 'n', x: 0, y: 0, size: 24, label: '奥の人', tier: 6, order: 0, halo: false, z: 900 };
    expect(place([n, dot('dn', 100), dot('up', 1600)], 1).get('n')).toBe('hidden');
    const s: ZItem = { id: 's', x: 0, y: 0, size: 24, label: '選んだ人', tier: 0, order: 0, halo: false, z: 100 };
    const dn = { ...dot('dn', 1900), inner: true };
    expect(place([s, dn, dot('up', 1950)], 1).get('s'), '段0 (8a) 下が inner・上が inner でない → above').toBe('above');
  });
});

// ---------------------------------------------------------------------------------------------
// (2)(3) シードを写した応答での回帰（§18.11 の「中心の名前の回帰テスト」）
// ---------------------------------------------------------------------------------------------
/** 見込みのキャンバス（graph.md §9.3・§10.2）と、動作確認の実測（Linux の Chromium の e2e のコンテナ。§18.11） */
const CANVASES: [string, number, number][] = [
  ['PC 1280 開 552×450', 552, 450],
  ['PC 1280 開 条件なしで探した後 552×436', 552, 436],
  ['PC 1280 たたむ 828×471', 828, 471],
  ['PC 1024 たたむ 626×441', 626, 441],
  ['PC 1024 開 398×370', 398, 370],
  ['スマホ 375×517', 375, 517],
  ['スマホ 390×549', 390, 549],
  ['実測 PC 1280 開 552×462', 552, 462],
  ['実測 PC 1280 たたむ 828×488', 828, 488],
  ['実測 PC 1024 開 398×355', 398, 355],
  ['実測 スマホ 375×513', 375, 513],
  ['実測 スマホ 390×545', 390, 545],
];

/** 許し: 2px を超える重なりを数える（動作確認のスクリプト centerlabel の数え方。画面の px） */
const TOLERANCE_PX = 2;

const NAME_OF = new Map<string, string>([
  ...SEED_NETWORK.nodes.map((n) => [n.id, n.name] as const),
  ...SEED_NETWORK.groups.map((g) => [g.id, g.name] as const),
]);

/** 選択なし＋図の点（中心を除く人 47・グループ 4）を1つずつ選んだ 51 通り＝52 通り */
const SELECTIONS: (string | null)[] = [
  null,
  ...SEED_NETWORK.nodes.filter((n) => n.id !== SEED_NETWORK.center).map((n) => n.id),
  ...SEED_NETWORK.groups.map((g) => g.id),
];

function argsOf(selectedId: string | null): LabelPlacementArgs {
  return { ...SEED_NO_MATCH, selectedId };
}

type Hit = { id: string; w: number; h: number };

/**
 * 中心の名前の箱（§13.3。間は足さない）に、中心より z の大きい点（選んでいる点を除く）の本体
 * （人の円の直径・グループの四角の一辺の正方形）が、縦横とも許しを超えて重なる組（重なりは画面の px）
 */
function frontBodiesOnCenterName(items: readonly ZItem[], side: 'below' | 'above', zoom: number): Hit[] {
  const c = items.find((it) => it.id === SEED_NETWORK.center)!;
  const box = labelBoxOf(c, side, zoom);
  const hits: Hit[] = [];
  for (const it of items) {
    if (it.id === c.id || it.tier === 0) continue;
    if (it.z === undefined || c.z === undefined || !(it.z > c.z)) continue;
    // 候補（halo）は黄色の帯の分として片側 matchHalo を本体に足す（§18.6.1。帯は点と同じ z で描かれ不透明）
    const half = it.size / 2 + (it.halo ? GRAPH_TOKENS.matchHalo : 0);
    const w = Math.min(box.x + box.w / 2, it.x + half) - Math.max(box.x - box.w / 2, it.x - half);
    const h = Math.min(box.y + box.h / 2, it.y + half) - Math.max(box.y - box.h / 2, it.y - half);
    if (w * zoom > TOLERANCE_PX && h * zoom > TOLERANCE_PX) hits.push({ id: it.id, w: w * zoom, h: h * zoom });
  }
  return hits;
}

/** 段0（選んでいる点・その名前）が中心の名前の箱にかかるか（記録だけ。§18.6.1 の (e)） */
function selectedOnCenterName(items: readonly ZItem[], res: Map<string, LabelSide>, zoom: number): boolean {
  const c = items.find((it) => it.id === SEED_NETWORK.center)!;
  const s = items.find((it) => it.tier === 0);
  const cs = res.get(c.id);
  if (!s || cs === undefined || cs === 'hidden') return false;
  const box = labelBoxOf(c, cs, zoom);
  const ss = res.get(s.id);
  const rects = [{ x: s.x, y: s.y, w: s.size, h: s.size }];
  if (ss !== undefined && ss !== 'hidden') rects.push(labelBoxOf(s, ss, zoom));
  return rects.some((r) => Math.abs(r.x - box.x) < (r.w + box.w) / 2 && Math.abs(r.y - box.y) < (r.h + box.h) / 2);
}

const NET_OUT: ReadonlyMap<string, XY> = networkPositions(copyOf(SEED_NETWORK));
const NET_Z = expectedNetworkZ(SEED_NETWORK, NET_OUT, SEED_YAMADA_ID);

/** ネットワーク表示の入力（位置は §18.3 の式、z は §7 の「ネットワーク表示の z」の式をテストの側で計算） */
function networkItems(width: number, height: number, selectedId: string | null): { items: ZItem[]; zoom: number } {
  const fit = fitToCanvas(NET_OUT, width, height);
  const items = seedNetworkLabelItems(fit, argsOf(selectedId)).map((it) => ({ ...it, z: NET_Z.get(it.id) }));
  return { items, zoom: fit.zoom };
}

/** 同心円の入力（位置と z は本番の要素の関数。z は data('z')） */
function concentricItems(width: number, height: number, selectedId: string | null): { items: ZItem[]; zoom: number } {
  const scale = graphScale(width, height);
  const persons = toGraphElements(SEED_NETWORK, SEED_YAMADA_ID, scale);
  const groups = toGroupElements(SEED_NETWORK, persons.nodes, scale, { width, height });
  const z = new Map<string, number>();
  const lp: LabelPerson[] = persons.nodes.map((n) => {
    z.set(n.data.id, n.data.z);
    return {
      id: n.data.id,
      x: n.position.x,
      y: n.position.y,
      size: n.data.size,
      label: n.data.label,
      hop: n.data.hop,
      degree: n.data.degree,
    };
  });
  const lg: LabelGroup[] = groups.nodes.map((n) => {
    z.set(n.data.id, n.data.z);
    return {
      id: n.data.id,
      x: n.position.x,
      y: n.position.y,
      size: n.data.size,
      label: n.data.label,
      degree: n.data.degree,
      labelRoom: n.data.labelRoom,
    };
  });
  const items = toLabelItems(lp, lg, argsOf(selectedId)).map((it) => ({ ...it, z: z.get(it.id) }));
  return { items, zoom: viewportFor(width, height, scale).zoom };
}

function selName(id: string | null): string {
  return id === null ? '選択なし' : (NAME_OF.get(id) ?? id);
}

function describeHits(hits: Hit[]): string {
  return hits.map((h) => `${NAME_OF.get(h.id) ?? h.id}（${h.w.toFixed(0)}×${h.h.toFixed(0)}px）`).join('・');
}

describe('(2) ネットワーク表示のシードで、中心の名前の箱に手前（z が中心より大きい）の点の本体が重ならない（§18.11。要修正1）', () => {
  it('S6-C1-要修正1: 前提: シードの応答は人 48（中心を含む）・グループ 4 で、選択は 52 通り。中心は自分（山田 太郎）', () => {
    expect(SEED_NETWORK.center).toBe(SEED_YAMADA_ID);
    expect(SEED_NETWORK.nodes).toHaveLength(48);
    expect(SEED_NETWORK.groups).toHaveLength(4);
    expect(SELECTIONS).toHaveLength(52);
    expect(NET_Z.size).toBe(52);
  });

  for (const [name, w, h] of CANVASES) {
    it(`S6-C1-要修正1: ${name} — 52 通りの選択 × 拡大率（最初の表示・2）で、中心の名前に手前の点がかからない`, () => {
      const bad: string[] = [];
      let selectedHits = 0;
      for (const sel of SELECTIONS) {
        const base = networkItems(w, h, sel);
        for (const zoom of [base.zoom, 2]) {
          const res = place(base.items, zoom);
          const side = res.get(SEED_NETWORK.center);
          if (side === undefined || side === 'hidden') {
            bad.push(`${selName(sel)} z ${zoom}: 中心の名前が出ない（${side}）`);
            continue;
          }
          const hits = frontBodiesOnCenterName(base.items, side, zoom);
          if (hits.length > 0) bad.push(`${selName(sel)} z ${zoom.toFixed(3)}: ${side} に ${describeHits(hits)}`);
          if (selectedOnCenterName(base.items, res, zoom)) selectedHits += 1;
        }
      }
      // 選んでいる点・その名前が中心の名前にかかる数は記録だけ（§18.6.1 の (e)。合否にしない）
      console.info(`[記録] ${name}: 選んだ点・名前が中心の名前にかかる組 ${selectedHits}/${SELECTIONS.length * 2}`);
      expect(bad).toEqual([]);
    });
  }
});

describe('(3) 同心円のシードでも (2) が成り立ち、中心の名前の側が直す前と同じ（§18.6.1 の「同心円で変わらないこと」）', () => {
  for (const [name, w, h] of CANVASES) {
    it(`S6-C1-要修正1: ${name} — 52 通りの選択 × 拡大率（最初の表示・2）で、手前の点がかからず、側が直す前の決まりと同じ`, () => {
      const bad: string[] = [];
      for (const sel of SELECTIONS) {
        const base = concentricItems(w, h, sel);
        for (const zoom of [base.zoom, 2]) {
          const res = place(base.items, zoom);
          const side = res.get(SEED_NETWORK.center);
          const legacy = placeLabelsByScan(base.items, zoom, { legacyMustShow: true }).get(SEED_NETWORK.center);
          if (side !== legacy) bad.push(`${selName(sel)} z ${zoom.toFixed(3)}: 側 ${side} ≠ 直す前 ${legacy}`);
          if (side === undefined || side === 'hidden') {
            bad.push(`${selName(sel)} z ${zoom}: 中心の名前が出ない（${side}）`);
            continue;
          }
          const hits = frontBodiesOnCenterName(base.items, side, zoom);
          if (hits.length > 0) bad.push(`${selName(sel)} z ${zoom.toFixed(3)}: ${side} に ${describeHits(hits)}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// 配線: 描画なしの Cytoscape.js で、applyLabelPlacement が要素の data('z') を使う（動作確認の再現手順の形）
// ---------------------------------------------------------------------------------------------
describe('配線: applyLabelPlacement が要素の z を中心の名前の側に使う（§13.5 の toLabelItems が data(z) を入れる）', () => {
  let cy: cytoscape.Core | null = null;
  afterEach(() => {
    cy?.destroy();
    cy = null;
  });

  /** ネットワーク表示の位置と z（本番の networkLayout）で要素を作った描画なしの図 */
  function networkCy(width: number, height: number): cytoscape.Core {
    const net: Network = copyOf(SEED_NETWORK);
    const scale = graphScale(width, height);
    const persons = toGraphElements(net, SEED_YAMADA_ID, scale);
    const groups = toGroupElements(net, persons.nodes, scale, { width, height });
    const layout = networkLayout(net, networkPositions(copyOf(SEED_NETWORK)), SEED_YAMADA_ID, scale);
    const nodes = [...persons.nodes, ...groups.nodes].map((n) => {
      const l = layout.get(n.data.id)!;
      const data: Record<string, unknown> = { ...n.data, z: l.z };
      if (l.labelRoom !== undefined) data.labelRoom = l.labelRoom;
      return { group: 'nodes', data, position: { x: l.x, y: l.y } };
    });
    cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: [...nodes, ...persons.edges, ...groups.edges] as cytoscape.ElementDefinition[],
      layout: { name: 'preset' },
    });
    cy.zoom(viewportFor(width, height, scale).zoom);
    return cy;
  }

  const REPRO: [string, number, number, string][] = [
    ['PC 1280×800 開（実測 552×462）', 552, 462, '三浦 愛'],
    ['スマホ 375×812（実測 375×513）', 375, 513, '松本 彩'],
  ];

  for (const [name, w, h, person] of REPRO) {
    it(`S6-C1-要修正1: ${name} で ${person} を選んだ後、中心の名前の箱に手前の点の本体がかからない（動作確認の再現手順）`, () => {
      const c = networkCy(w, h);
      const selectedId = seedIdOf(person);
      c.getElementById(selectedId).addClass('is-selected');
      applyLabelPlacement(c, argsOf(selectedId));
      const zoom = c.zoom();
      const centerNode = c.getElementById(SEED_NETWORK.center);
      const side: 'below' | 'above' = centerNode.hasClass('label-above') ? 'above' : 'below';
      expect(centerNode.hasClass('label-hidden'), '中心の名前は出る').toBe(false);
      const items: ZItem[] = c.nodes().map((n) => ({
        id: n.id(),
        x: n.position('x'),
        y: n.position('y'),
        size: Number(n.data('size')),
        label: String(n.data('label') ?? ''),
        tier: n.id() === selectedId ? 0 : 4,
        order: 0,
        halo: false,
        z: Number(n.data('z')),
      }));
      const hits = frontBodiesOnCenterName(items, side, zoom);
      expect(describeHits(hits), `中心の名前は ${side}`).toBe('');
    });
  }
});
