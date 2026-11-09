// @vitest-environment node
// 名前の間引きの純関数のテスト。受入条件 S2-4-20（graph-style.md §13.3〜§13.5・§13.8）
// 関数の名前と置き場所は仕様の例のとおり packages/web/src/graph/label-place.ts とする（このテストで決めた）:
//   type LabelItem = { id; x; y; size; label; tier: 0〜7; order: number; halo: boolean; inner?: boolean }
//   （inner は内側の点＝自分・中心・1次の人。無い時は false。段0 の側の (c)(d) だけに使う。§13.4・§13.5）
//   placeLabels(items: readonly LabelItem[], zoom: number): Map<string, 'below' | 'above' | 'hidden'>
// 段: 0 選んでいる点、1 自分、2 中心、3 候補、4 1次、5 グループ、6 2次、7 3次（§13.4）。段の中は order の小さい順、同じなら id
// 箱は §13.3 をテストの中で別に計算する（src/test/label-boxes.ts）。
// 段0〜2（必ず出す名前）は点にかかってよい（§13.4。上下どちらも点にかかる時は下）ので、(1) の重なりは段3〜7 の名前について見る
// （段0〜2 の名前は、段3〜7 の名前との重なりだけを見る。テスト設計レビュー C1 重大）
// Sprint 4 の図の見直し（ユーザー決定 2026-11-02。sprint-4.md 範囲の線引き 9。graph-style.md §13.4・§13.8 (1)(9)）で読み替えた:
//   段4（1次）・段5（グループ）の名前は、外側の点（段6・段7 の点）にかかってよい。側は (a) 下がどこにもかからない → 下
//   (b) 下が名前と外側でない点にかからない → 下 (c) 上がどこにもかからない → 上 (d) 上が (b) と同じ → 上 (e) 出さない。
//   段3・段6・段7 は今のまま。前に段4 の名前で「外側の点にかかるので上・隠れる」を見ていた例は、段6 の名前か外側でない点に替えた
import { describe, expect, it } from 'vitest';
import { graphScale } from './scale';
import { toGraphElements } from './elements';
import { placeLabels } from './label-place';
import { type PlacedPoint, overlapsOf } from '../test/label-boxes';
import { SEED_LIKE_CENTER, seedLikeNetwork } from '../test/seed-like-network';

type Tier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type Item = {
  id: string;
  x: number;
  y: number;
  size: number;
  label: string;
  tier: Tier;
  order: number;
  halo: boolean;
  inner?: boolean;
  back?: boolean;
};
type Side = 'below' | 'above' | 'hidden';

function place(items: readonly Item[], zoom: number): Map<string, Side> {
  return (placeLabels as unknown as (i: readonly Item[], z: number) => Map<string, Side>)(items, zoom);
}

/** 決まった乱数（mulberry32） */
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

const NAMES = ['田中', '佐藤 花子', 'まちの実証実験ラボ', 'ABC', '子どもの居場所づくり', '山田 太郎', 'ﾃｽﾄ', '高橋 涼'];

/** 段0 は1つまで・段1 と段2 も1つまでの入力（乱数） */
function randomItems(seed: number, n: number): Item[] {
  const r = rng(seed);
  const items: Item[] = [];
  for (let i = 0; i < n; i += 1) {
    let tier = (3 + Math.floor(r() * 5)) as Tier;
    if (i === 0) tier = 0;
    if (i === 1) tier = 1;
    if (i === 2) tier = 2;
    items.push({
      id: `n${String(i).padStart(2, '0')}`,
      x: Math.round((r() - 0.5) * 400),
      y: Math.round((r() - 0.5) * 300),
      size: 20 + Math.round(r() * 40),
      label: NAMES[Math.floor(r() * NAMES.length)]!,
      tier,
      order: Math.floor(r() * 10),
      halo: tier === 3,
      // 奥の帯の人（サイクル2。§13.5）。乱数を使わずに決め、前からの seed の入力（位置・段・名前）を変えない
      back: (tier === 3 || tier === 6 || tier === 7) && i % 2 === 0,
    });
  }
  return items;
}

function toPoints(items: readonly Item[], res: Map<string, Side>, zoom: number): PlacedPoint[] {
  return items.map((it) => {
    const s = res.get(it.id);
    return {
      id: it.id,
      x: it.x,
      y: it.y,
      size: it.size,
      label: it.label,
      halo: it.halo,
      always: it.tier === 0 || (zoom >= 0.5 && it.tier <= 2),
      side: s === undefined || s === 'hidden' ? null : s,
      tier: it.tier,
      back: it.back === true,
    };
  });
}

/** シードに近い図（中心1・1次7・2次21・3次19）を 390×388 の縮尺で置いた入力。中心は自分（段1） */
function seedLikeItems(): Item[] {
  const scale = graphScale(390, 388);
  const el = toGraphElements(
    seedLikeNetwork(() => 4),
    SEED_LIKE_CENTER,
    scale,
  );
  return el.nodes.map((n, i) => ({
    id: n.data.id,
    x: n.position.x,
    y: n.position.y,
    size: n.data.size,
    label: n.data.label,
    tier: (n.data.hop === 0 ? 1 : n.data.hop === 1 ? 4 : n.data.hop === 2 ? 6 : 7) as Tier,
    order: i,
    halo: false,
  }));
}

function shownCount(res: Map<string, Side>): number {
  return [...res.values()].filter((s) => s !== 'hidden').length;
}

describe('placeLabels（graph-style.md §13.3〜§13.5・§13.8。S2-4-20）', () => {
  it('S2-4: どの点にも結果がある（入力の id のすべてを Map に持ち、値は below・above・hidden のどれか）（S2-4-20）', () => {
    const items = randomItems(1, 30);
    const res = place(items, 1);
    expect([...res.keys()].sort()).toEqual(items.map((i) => i.id).sort());
    for (const v of res.values()) expect(['below', 'above', 'hidden']).toContain(v);
  });

  for (const zoom of [0.5, 0.8, 1, 1.5, 2, 3]) {
    it(`S2-4: (1) 拡大率 ${zoom} — 出した名前の箱どうし・段3〜7 の名前と（ほかの）点の箱（候補は帯の分を足す）が重ならない（段0〜2 の名前どうしと、段0〜2 の名前と点、段4・段5 の名前と外側の点（段6・7）は除く。乱数の入力 40 通り）（S2-4-20）`, () => {
      for (let seed = 1; seed <= 40; seed += 1) {
        const items = randomItems(seed, 35);
        const res = place(items, zoom);
        expect(overlapsOf(toPoints(items, res, zoom), zoom), `seed ${seed}`).toEqual([]);
      }
    });
  }

  it('S2-4: (2) 点の集合（位置・大きさ・段・halo）を固定したまま、段 t より大きい段の名前の文字を替えても、段 t 以下の名前の結果は変わらない（S2-4-20）', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const items = randomItems(seed, 30);
      for (const t of [2, 3, 4, 5, 6] as Tier[]) {
        const base = place(items, 1);
        const changed = items.map((it, i) =>
          it.tier > t ? { ...it, label: i % 2 === 0 ? '長い長い長い長い名前の人です' : 'A' } : it,
        );
        const after = place(changed, 1);
        for (const it of items.filter((x) => x.tier <= t)) {
          expect(after.get(it.id), `seed ${seed} t ${t} ${it.id}`).toBe(base.get(it.id));
        }
      }
    }
  });

  it('S2-4: (3) 拡大率 0.5 以上では段0〜2 はいつも hidden でない。段0 はどの拡大率でも hidden でない（S2-4-20）', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const items = randomItems(seed, 30);
      for (const zoom of [0.5, 0.7, 1, 2, 3]) {
        const res = place(items, zoom);
        for (const it of items.filter((x) => x.tier <= 2))
          expect(res.get(it.id), `seed ${seed} z ${zoom}`).not.toBe('hidden');
      }
      for (const zoom of [0.1, 0.3, 0.49]) {
        expect(place(items, zoom).get('n00')).not.toBe('hidden');
      }
    }
  });

  it('S2-4: (4) 下が重なり上が空いていれば above（段6 の名前と 3次の点。段4 の名前と 1次の点）（S2-4-20）', () => {
    const items: Item[] = [
      { id: 'a', x: 0, y: 0, size: 24, label: '田中', tier: 6, order: 0, halo: false },
      { id: 'c', x: 0, y: 40, size: 24, label: '佐藤', tier: 7, order: 0, halo: false },
    ];
    expect(place(items, 1).get('a')).toBe('above');
    const first: Item[] = [
      { id: 'a', x: 0, y: 0, size: 24, label: '田中', tier: 4, order: 0, halo: false },
      { id: 'c', x: 0, y: 40, size: 24, label: '佐藤', tier: 4, order: 1, halo: false },
    ];
    expect(place(first, 1).get('a')).toBe('above');
  });

  it('S2-4: 下も上も重なれば hidden（段3・段6・段7 の名前。段4 の名前は上下とも外側でない点の時）（S2-4-20）', () => {
    for (const tier of [3, 6, 7] as Tier[]) {
      const items: Item[] = [
        { id: 'a', x: 0, y: 0, size: 24, label: '田中', tier, order: 0, halo: tier === 3 },
        { id: 'up', x: 0, y: -40, size: 24, label: 'A', tier: 7, order: 0, halo: false },
        { id: 'dn', x: 0, y: 40, size: 24, label: 'B', tier: 7, order: 1, halo: false },
      ];
      expect(place(items, 1).get('a'), `段${tier}`).toBe('hidden');
    }
    const first: Item[] = [
      { id: 'a', x: 0, y: 0, size: 24, label: '田中', tier: 4, order: 0, halo: false },
      { id: 'up', x: 0, y: -40, size: 24, label: 'A', tier: 4, order: 1, halo: false },
      { id: 'dn', x: 0, y: 40, size: 24, label: 'B', tier: 4, order: 2, halo: false },
    ];
    expect(place(first, 1).get('a')).toBe('hidden');
  });

  it('S2-4: 段の順 — 同じ場所を争う時は段の小さい方（候補 段3）が先に置かれ、1次（段4）が隠れる（S2-4-20）', () => {
    // 2点の名前（下）が横で重なり、1次の人の上には別の点（1次。外側の点でないので段4 の名前もかけられない）があって置けない
    const items: Item[] = [
      { id: 'p1', x: 80, y: 0, size: 24, label: '一次の人の名前', tier: 4, order: 0, halo: false },
      { id: 'cand', x: 0, y: 0, size: 24, label: '候補の人の名前', tier: 3, order: 0, halo: true },
      { id: 'top', x: 80, y: -40, size: 24, label: 'X', tier: 4, order: 1, halo: false },
    ];
    const res = place(items, 1);
    expect(res.get('cand')).not.toBe('hidden');
    expect(res.get('p1')).toBe('hidden');
  });

  it('S2-4: (5a) 2点を近くに置いた入力で、z 1 では片方だけ、z 2 で両方出る（S2-4-20）', () => {
    const items: Item[] = [
      // 2点とも 2次（段6）。段4 の名前にすると、外側の点 b にかかる下に z 1 でも出る（図の見直し）ので段6 にした
      { id: 'a', x: 0, y: 0, size: 24, label: 'あいうえおかきく', tier: 6, order: 0, halo: false },
      { id: 'b', x: 60, y: 0, size: 24, label: 'B', tier: 6, order: 1, halo: false },
    ];
    expect(shownCount(place(items, 1))).toBe(1);
    expect(shownCount(place(items, 2))).toBe(2);
  });

  it('S2-4: (5b) シードに近い図（390×388 の縮尺）で、z 2・z 3 の出る名前の数が z 1 以上（z 1.5 は記録だけ）（S2-4-20）', () => {
    const items = seedLikeItems();
    const n1 = shownCount(place(items, 1));
    const n15 = shownCount(place(items, 1.5));
    const n2 = shownCount(place(items, 2));
    const n3 = shownCount(place(items, 3));
    expect(n2).toBeGreaterThanOrEqual(n1);
    expect(n3).toBeGreaterThanOrEqual(n1);
    // z 1.5 は記録だけ（S2-4-30 の表に使う。テスト設計レビュー C1 提案）
    console.info(`S2-4 (5b) 出る名前の数（全 ${items.length}）: z1 ${n1}・z1.5 ${n15}・z2 ${n2}・z3 ${n3}`);
  });

  it('S2-4: 段1（自分）は拡大率 0.5 以上なら、上下どちらも点にかかっても隠さず下に出す（§13.4。段0 の名前が無い時）（S2-4-20）', () => {
    const items: Item[] = [
      { id: 'me', x: 0, y: 0, size: 24, label: 'あなた（山田）', tier: 1, order: 0, halo: false },
      { id: 'up', x: 0, y: -40, size: 24, label: 'A', tier: 7, order: 0, halo: false },
      { id: 'dn', x: 0, y: 40, size: 24, label: 'B', tier: 7, order: 1, halo: false },
    ];
    for (const zoom of [0.5, 1, 2]) expect(place(items, zoom).get('me'), `z ${zoom}`).toBe('below');
  });

  describe('(8) 段0（選んでいる点）の名前の側（§13.4 の (a)〜(e)。テスト設計 C1 の気づき3）', () => {
    // 選んでいる点 s の下の名前は y 16〜36、上の名前は y −36〜−16（z 1）。下の点 dn（y 22〜58）・上の点 up（y −58〜−22）がそれぞれにかかる
    function sides(dnInner: boolean | undefined, upInner: boolean | undefined): Item[] {
      const dn: Item = { id: 'dn', x: 0, y: 40, size: 24, label: '下の人', tier: 6, order: 0, halo: false };
      const up: Item = { id: 'up', x: 0, y: -40, size: 24, label: '上の人', tier: 6, order: 1, halo: false };
      if (dnInner !== undefined) dn.inner = dnInner;
      if (upInner !== undefined) up.inner = upInner;
      return [{ id: 's', x: 0, y: 0, size: 24, label: '選んだ人', tier: 0, order: 0, halo: false }, dn, up];
    }

    it('S2-4: (8a) 下が inner の点に、上が inner でない点にかかる → above（S2-4-20）', () => {
      for (const zoom of [0.3, 1]) expect(place(sides(true, false), zoom).get('s'), `z ${zoom}`).toBe('above');
    });

    it('S2-4: (8b) 下が inner でない点に、上が inner の点にかかる → below（S2-4-20）', () => {
      expect(place(sides(false, true), 1).get('s')).toBe('below');
    });

    it('S2-4: (8c) 上下とも inner の点にかかる → below（S2-4-20）', () => {
      expect(place(sides(true, true), 1).get('s')).toBe('below');
    });

    it('S2-4: (8d) inner を書かない点は false とみなす（下が inner・上は書かない → above。どちらも書かない → below）（S2-4-20）', () => {
      expect(place(sides(true, undefined), 1).get('s')).toBe('above');
      expect(place(sides(undefined, undefined), 1).get('s')).toBe('below');
    });

    it('S2-4: (8) どちらかが空いていれば inner を問わず空いている側（下 → 上 の順。(a)(b)）（S2-4-20）', () => {
      // 下だけ inner の点にかかり、上は空いている → above（(b)）。下が空いていれば、上に inner の点があっても below（(a)）
      const onlyDn = sides(true, false).filter((i) => i.id !== 'up');
      expect(place(onlyDn, 1).get('s')).toBe('above');
      const onlyUp = sides(false, true).filter((i) => i.id !== 'dn');
      expect(place(onlyUp, 1).get('s')).toBe('below');
    });
  });

  describe('(9) 段4（1次）・段5（グループ）の名前の側（§13.4 の (a)〜(e)。Sprint 4 の図の見直し。ユーザー決定 2026-11-02）', () => {
    // 名前を出す点 s（0,0・大きさ 24）の下の名前は y 16〜36、上の名前は y −36〜−16（z 1）。
    // 下の点 dn（0,40）・上の点 up（0,−40）の点の箱（一辺 36）がそれぞれにかかる
    function at(id: 'dn' | 'up', tier: Tier, extra: Partial<Item> = {}): Item {
      return { id, x: 0, y: id === 'dn' ? 40 : -40, size: 24, label: id, tier, order: 9, halo: false, ...extra };
    }
    function subject(tier: Tier): Item {
      return { id: 's', x: 0, y: 0, size: 24, label: '田中', tier, order: 0, halo: tier === 3 };
    }

    it('S2-4: (9a) 下がどの点にもかからない → below（上に外側の点があっても）（S2-4-20）', () => {
      for (const tier of [4, 5] as Tier[]) {
        expect(place([subject(tier)], 1).get('s'), `段${tier}`).toBe('below');
        expect(place([subject(tier), at('up', 7)], 1).get('s'), `段${tier}`).toBe('below');
      }
    });

    it('S2-4: (9b) 下が外側の点（段6・段7）にだけかかり、上がどこにもかからない → below（上より下が先）（S2-4-20）', () => {
      for (const tier of [4, 5] as Tier[]) {
        for (const outer of [6, 7] as Tier[]) {
          expect(place([subject(tier), at('dn', outer)], 1).get('s'), `段${tier}・下は段${outer}`).toBe('below');
        }
      }
    });

    it('S2-4: (9b) 下が外側の点と、先に置いた名前（自分の名前）にかかる → 下に出さず、空いている上（S2-4-20）', () => {
      // 自分（段1）の名前（下。中心 (40, 31)・幅 100）が s の下の名前にかかる。自分の点は s の上下の名前にかからない
      const self: Item = {
        id: 'me',
        x: 40,
        y: 5,
        size: 24,
        label: 'あなた（山田 太郎）',
        tier: 1,
        order: 0,
        halo: false,
        inner: true,
      };
      const res = place([self, subject(4), at('dn', 6)], 1);
      expect(res.get('me')).toBe('below');
      expect(res.get('s')).toBe('above');
    });

    it('S2-4: (9c) 下が外側でない点（1次・グループ・候補・自分・中心）にかかり、上がどこにもかからない → above（S2-4-20）', () => {
      const blockers: [string, Item][] = [
        ['1次の点（段4）', at('dn', 4)],
        ['グループの点（段5）', at('dn', 5)],
        ['候補の点（段3。帯の分を足す）', at('dn', 3, { halo: true })],
        ['自分の点（段1）', at('dn', 1, { inner: true })],
        ['中心の点（段2）', at('dn', 2, { inner: true })],
      ];
      for (const tier of [4, 5] as Tier[]) {
        for (const [what, b] of blockers)
          expect(place([subject(tier), b], 1).get('s'), `段${tier}・${what}`).toBe('above');
      }
    });

    it('S2-4: (9d) 下が外側でない点に、上が外側の点にだけかかる → above（S2-4-20）', () => {
      for (const tier of [4, 5] as Tier[]) {
        expect(place([subject(tier), at('dn', 4), at('up', 6)], 1).get('s'), `段${tier}`).toBe('above');
        expect(place([subject(tier), at('dn', 5), at('up', 7)], 1).get('s'), `段${tier}`).toBe('above');
      }
    });

    it('S2-4: (9e) 上下とも外側でない点にかかる → hidden（S2-4-20）', () => {
      for (const tier of [4, 5] as Tier[]) {
        expect(place([subject(tier), at('dn', 4), at('up', 5)], 1).get('s'), `段${tier}`).toBe('hidden');
        expect(place([subject(tier), at('dn', 3, { halo: true }), at('up', 4)], 1).get('s'), `段${tier}`).toBe(
          'hidden',
        );
      }
    });

    it('S2-4: (9f) 段3・段6・段7 の名前は、下も上も外側の点にだけかかる → hidden。同じ配置の段4・段5 の名前は below（S2-4-20）', () => {
      for (const tier of [3, 6, 7] as Tier[]) {
        expect(place([subject(tier), at('dn', 6), at('up', 7)], 1).get('s'), `段${tier}`).toBe('hidden');
      }
      for (const tier of [4, 5] as Tier[]) {
        expect(place([subject(tier), at('dn', 6), at('up', 7)], 1).get('s'), `段${tier}`).toBe('below');
      }
    });

    it('S2-4: (9f) 段3・段6・段7 の名前は、下が外側の点にだけかかり上が空いていれば above（外側の点にもかけない）（S2-4-20）', () => {
      for (const tier of [3, 6, 7] as Tier[]) {
        expect(place([subject(tier), at('dn', 7)], 1).get('s'), `段${tier}`).toBe('above');
      }
    });

    it('S2-4: (9g) 選んでいる 2次の人（段0）は外側の点でない — その点にだけ下がかかる段4・段5 の名前は下に出ず above（S2-4-20）', () => {
      for (const tier of [4, 5] as Tier[]) {
        expect(place([subject(tier), at('dn', 0)], 1).get('s'), `段${tier}`).toBe('above');
        expect(place([subject(tier), at('dn', 0), at('up', 4)], 1).get('s'), `段${tier}`).toBe('hidden');
      }
    });

    it('S2-4: (9) 外側の点にかけた段4 の名前も、ほかの名前とは重ならない（後の段の名前が避ける）（S2-4-20）', () => {
      // s の名前は外側の点 dn にかかって下に出る。dn（段6）の名前は s の名前と重ならない所に出るか隠れる
      const items = [subject(4), at('dn', 6, { label: '下の人の名前' })];
      const res = place(items, 1);
      expect(res.get('s')).toBe('below');
      expect(overlapsOf(toPoints(items, res, 1), 1)).toEqual([]);
    });
  });

  // ---- サイクル2: 名前が出なかった段3 の点（graph-style.md §13.4 の (ii)・§13.5・§13.8 (15)。2026-11-03 ユーザー決定。範囲の線引き 10 (3)）----
  describe('(15) 名前が出なかった段3 の奥の帯の点は外側の点（§13.4 の (ii)。サイクル2）', () => {
    // 名前を出す点 s（0,0・大きさ 24）の下の名前（y 16〜36）は、候補 m（0,40・大きさ 24・帯の分を足して一辺 38）の点の箱にかかる。
    // s の上の名前（y −36〜−16）はどこにもかからない。
    // m の上の名前（y 4〜24）は s の点の箱（一辺 36）にかかる。m の下の名前（y 56〜76）は、置いた時だけ、1次の点 b（0,95）の箱にかかる
    function subject(tier: Tier): Item {
      return { id: 's', x: 0, y: 0, size: 24, label: '田中', tier, order: 0, halo: false };
    }
    function candidate(back: boolean | undefined): Item {
      const m: Item = { id: 'm', x: 0, y: 40, size: 24, label: '候補', tier: 3, order: 0, halo: true };
      if (back !== undefined) m.back = back;
      return m;
    }
    /** m の下の名前をふさぐ 1次の点（外側の点でない。s の名前にはかからない） */
    const BLOCK_M_BELOW: Item = {
      id: 'b',
      x: 0,
      y: 95,
      size: 24,
      label: 'B',
      tier: 4,
      order: 9,
      halo: false,
      inner: true,
    };

    it('S2-4: (15a) 段3・back true の点の名前が上下ともふさがれて hidden の時、その点にだけ下がかかる段4・段5 の名前 → below（S2-4-20）', () => {
      for (const tier of [4, 5] as Tier[]) {
        const items = [subject(tier), candidate(true), BLOCK_M_BELOW];
        const res = place(items, 1);
        expect(res.get('m'), `段${tier}: 前提として m の名前は hidden`).toBe('hidden');
        expect(res.get('s'), `段${tier}`).toBe('below');
        // 道具の重なりの確かめ（(ii) の点を除く）でも重ならない
        expect(overlapsOf(toPoints(items, res, 1), 1), `段${tier}`).toEqual([]);
      }
    });

    it('S2-4: (15b) 同じ段4・段5 の名前で、段3 の点の名前が出る配置（下がふさがれていない）→ below にならず、空いている上に出る（S2-4-20）', () => {
      for (const tier of [4, 5] as Tier[]) {
        const res = place([subject(tier), candidate(true)], 1);
        expect(res.get('m'), `段${tier}: 前提として m の名前は出る`).not.toBe('hidden');
        expect(res.get('s'), `段${tier}`).toBe('above');
      }
    });

    it('S2-4: (15c) (15a) と同じ配置で back を書かない・false（1次の候補・グループの候補）→ 段4・段5 の名前は below にならない（S2-4-20）', () => {
      for (const back of [undefined, false]) {
        for (const tier of [4, 5] as Tier[]) {
          const res = place([subject(tier), candidate(back), BLOCK_M_BELOW], 1);
          expect(res.get('m'), `back ${String(back)}・段${tier}: 前提`).toBe('hidden');
          expect(res.get('s'), `back ${String(back)}・段${tier}`).toBe('above');
        }
      }
    });

    it('S2-4: (15d) (15a) と同じ配置の段6・段7 の名前 → below にならない（段3・6・7 の名前は (ii) の点にもかけない）（S2-4-20）', () => {
      for (const tier of [6, 7] as Tier[]) {
        const res = place([subject(tier), candidate(true), BLOCK_M_BELOW], 1);
        expect(res.get('m'), `段${tier}: 前提`).toBe('hidden');
        expect(res.get('s'), `段${tier}`).toBe('above');
      }
    });

    it('S2-4: (15) 段3 の名前を置く時は、別の段3 の hidden の back の点にもかけない（段3 の名前は外側の点にかけない）（S2-4-20）', () => {
      // m2（段3。m の後の順）の下の名前は m の点にだけかかる。m は hidden の back でも、段3 の名前はかけない → 上に出る
      const m2: Item = { id: 'm2', x: 0, y: 0, size: 24, label: '候補二', tier: 3, order: 1, halo: true, back: true };
      const res = place([m2, candidate(true), BLOCK_M_BELOW], 1);
      expect(res.get('m')).toBe('hidden');
      expect(res.get('m2')).toBe('above');
    });
  });

  it('S2-4: (6) 拡大率 0.5 未満では段0 だけが hidden でない（段1〜7 はすべて hidden）（S2-4-20）', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const items = randomItems(seed, 25);
      for (const zoom of [0.2, 0.49]) {
        const res = place(items, zoom);
        for (const it of items) {
          if (it.tier === 0) expect(res.get(it.id)).not.toBe('hidden');
          else expect(res.get(it.id), `seed ${seed} ${it.id}`).toBe('hidden');
        }
      }
    }
  });

  it('S2-4: (7) 同じ入力で同じ結果、入力の配列の順を替えても同じ結果（S2-4-20）', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const items = randomItems(seed, 30);
      const a = place(items, 1);
      const b = place(items, 1);
      const reversed = place([...items].reverse(), 1);
      const r = rng(seed + 1000);
      const shuffled = place(
        items
          .map((it) => ({ it, k: r() }))
          .sort((x, y) => x.k - y.k)
          .map((x) => x.it),
        1,
      );
      for (const it of items) {
        expect(b.get(it.id)).toBe(a.get(it.id));
        expect(reversed.get(it.id)).toBe(a.get(it.id));
        expect(shuffled.get(it.id)).toBe(a.get(it.id));
      }
    }
  });
});
