// @vitest-environment node
// 名前を先に置く候補（段3）を先頭5つにするテスト（Sprint 4 サイクル2。受入条件 S2-4-20 の「段の決め方」。
// graph-style.md §13.4「段3 は上位 5つまで」・§13.5・§13.8 (10)〜(14)・(16)。範囲の線引き 10 (1)(3)）
// toLabelItems（graph/labels.ts）の出力の段・順・halo・inner・back を直接見る。数は GRAPH_TOKENS.labelMatchFirst から読み、5 を直書きしない（(14)）
// 関数の形は仕様のとおり（引数は変えない。§13.5）:
//   toLabelItems(persons: LabelPerson[], groups: LabelGroup[], { selectedId, selfId, centerId, peerMatch, groupMatch, matchOrder }): LabelItem[]
//   LabelItem に back?: boolean（人で、自分・中心でなく、ホップ 2・3 なら true。段・候補・選択によらない。グループは false）を足す（§13.5。2026-11-03）
import { describe, expect, it } from 'vitest';
import { placeLabels } from './label-place';
import { type LabelGroup, type LabelPerson, toLabelItems } from './labels';
import { GRAPH_TOKENS } from './tokens';

type Out = ReturnType<typeof toLabelItems>[number] & { back?: boolean };

/** 名前を先に置く候補の数（トークン。--graph-label-match-first） */
const N = (GRAPH_TOKENS as unknown as Record<string, unknown>).labelMatchFirst as number;

function person(id: string, hop: number, extra: Partial<LabelPerson> = {}): LabelPerson {
  return { id, x: 0, y: 0, size: 20, label: id, hop, degree: 1, ...extra };
}
function group(id: string, extra: Partial<LabelGroup> = {}): LabelGroup {
  return { id, x: 0, y: 0, size: 20, label: id, degree: 0, labelRoom: false, ...extra };
}

type Args = {
  selectedId?: string | null;
  selfId?: string;
  centerId?: string;
  peerMatch?: string[];
  groupMatch?: string[];
  matchOrder?: string[];
};

function items(persons: LabelPerson[], groups: LabelGroup[], a: Args = {}): Map<string, Out> {
  const out = toLabelItems(persons, groups, {
    selectedId: a.selectedId ?? null,
    selfId: a.selfId ?? 'me',
    centerId: a.centerId ?? 'me',
    peerMatch: new Set(a.peerMatch ?? []),
    groupMatch: new Set(a.groupMatch ?? []),
    matchOrder: a.matchOrder ?? [...(a.peerMatch ?? []), ...(a.groupMatch ?? [])],
  }) as Out[];
  return new Map(out.map((it) => [it.id, it]));
}

function must(m: Map<string, Out>, id: string): Out {
  const it = m.get(id);
  if (!it) throw new Error(`${id} の LabelItem がありません`);
  return it;
}

/** 候補の id（c1, c2, …） */
function ids(prefix: string, n: number): string[] {
  // トークンが無い時などに空の並びで素通りしないように
  if (!Number.isInteger(n) || n < 0) throw new Error(`候補の数が整数でありません: ${String(n)}`);
  return Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
}

describe('名前を先に置く候補の数のトークン（S2-4-20 (14)）', () => {
  it('S2-4: GRAPH_TOKENS.labelMatchFirst は 1 以上の整数（値の 5 は照合テストで tokens.css と合わせる）（S2-4-20）', () => {
    expect(Number.isInteger(N) && N >= 1, `labelMatchFirst が ${String(N)}`).toBe(true);
  });
});

describe('toLabelItems の段3 は先頭の labelMatchFirst 個まで（graph-style.md §13.4・§13.8 (10)〜(12)。S2-4-20）', () => {
  it('S2-4: (10) 図にいる候補が N+2 人・グループ1個 → 探した順の先頭 N 人だけが段3（順は探した順）。N+1 人目（2次）は段6、N+2 人目（1次）は段4、グループは段5 で、段の中の順は候補でない時と同じ。halo はどれも true、inner は段によらない（S2-4-20）', () => {
    const cands = ids('c', N);
    const persons = [
      person('me', 0, { degree: 7 }),
      ...cands.map((id, i) => person(id, 2 + (i % 2), { degree: 2 })),
      person('x2', 2, { degree: 4 }),
      person('x1', 1, { degree: 3 }),
      person('n2', 2, { degree: 9 }),
      person('n1', 1, { degree: 1 }),
    ];
    const groups = [group('gA', { labelRoom: true, degree: 1 }), group('gX', { labelRoom: false, degree: 5 })];
    const matchOrder = [...cands, 'x2', 'x1', 'gX'];
    const got = items(persons, groups, { peerMatch: [...cands, 'x2', 'x1'], groupMatch: ['gX'], matchOrder });
    const plain = items(persons, groups);

    for (const id of cands) {
      expect(must(got, id).tier, id).toBe(3);
      expect(must(got, id).halo, id).toBe(true);
    }
    // 段3 の中は探した順
    expect([...cands].sort((p, q) => must(got, p).order - must(got, q).order)).toEqual(cands);
    // N+1 人目から: 候補でない時と同じ段・順
    expect(must(got, 'x2').tier).toBe(6);
    expect(must(got, 'x1').tier).toBe(4);
    expect(must(got, 'gX').tier).toBe(5);
    for (const id of ['x2', 'x1', 'gX']) {
      expect(must(got, id).tier, `${id} の段`).toBe(must(plain, id).tier);
      expect(must(got, id).order, `${id} の段の中の順`).toBe(must(plain, id).order);
      expect(must(got, id).halo, `${id} の halo`).toBe(true);
    }
    // 段5 の中は labelRoom の順のまま（場所を取った gA が先）
    expect(must(got, 'gA').order).toBeLessThan(must(got, 'gX').order);
    // inner は段によらない（1次なら true）
    expect(must(got, 'x1').inner).toBe(true);
    expect(must(got, 'x2').inner).toBe(false);
  });

  it('S2-4: (11) 図にいる候補が N 人ちょうど → C1 の決まりと同じ（全員が段3・探した順・halo true・inner は 1次だけ true）（S2-4-20）', () => {
    const cands = ids('c', N);
    // 1人目を 1次、ほかを 2次・3次にする
    const persons = [
      person('me', 0),
      ...cands.map((id, i) => person(id, i === 0 ? 1 : 2 + (i % 2), { degree: 9 - i })),
    ];
    // 探した順は多さの順と逆にする（段の中が探した順であることが分かるように）
    const matchOrder = [...cands].reverse();
    const got = items(persons, [], { peerMatch: cands, matchOrder });
    for (const id of cands) {
      const it = must(got, id);
      expect(it.tier, id).toBe(3);
      expect(it.halo, id).toBe(true);
      expect(it.inner, id).toBe(id === 'c1');
    }
    expect([...cands].sort((p, q) => must(got, p).order - must(got, q).order)).toEqual(matchOrder);
  });

  it('S2-4: (11) 候補が人 N−2 人・グループ 2個（合わせて N）→ 全部が段3 で、グループは人の後に探した順（C1 と同じ）（S2-4-20）', () => {
    const cands = ids('c', N - 2);
    const persons = [person('me', 0), ...cands.map((id) => person(id, 2))];
    const groups = [group('g1'), group('g2')];
    const got = items(persons, groups, {
      peerMatch: cands,
      groupMatch: ['g2', 'g1'],
      matchOrder: [...cands, 'g2', 'g1'],
    });
    for (const id of [...cands, 'g1', 'g2']) expect(must(got, id).tier, id).toBe(3);
    const maxPerson = Math.max(...cands.map((id) => must(got, id).order));
    expect(must(got, 'g2').order).toBeGreaterThan(maxPerson);
    expect(must(got, 'g2').order).toBeLessThan(must(got, 'g1').order);
  });

  it('S2-4: (12) 図にいない候補が先頭にある並び → 飛ばして、図にいる先頭 N 人が段3。N+1 人目は段3 にならない（S2-4-20）', () => {
    const cands = ids('c', N + 1);
    const persons = [person('me', 0), ...cands.map((id) => person(id, 3))];
    const got = items(persons, [], {
      peerMatch: ['ghost1', 'ghost2', ...cands],
      groupMatch: ['ghostG'],
      matchOrder: ['ghost1', 'ghostG', 'ghost2', ...cands],
    });
    for (const id of cands.slice(0, N)) expect(must(got, id).tier, id).toBe(3);
    expect(must(got, cands[N]!).tier).toBe(7);
    expect(must(got, cands[N]!).halo).toBe(true);
  });

  it('S2-4: (12) 人の候補が N−1 人・グループの候補が 2個 → 人 N−1 人とグループの1個目が段3、グループの2個目は段5（人とグループを合わせて数える）（S2-4-20）', () => {
    const cands = ids('c', N - 1);
    const persons = [person('me', 0), ...cands.map((id) => person(id, 2))];
    const groups = [group('g1'), group('g2')];
    const got = items(persons, groups, {
      peerMatch: cands,
      groupMatch: ['g1', 'g2'],
      matchOrder: [...cands, 'g1', 'g2'],
    });
    for (const id of cands) expect(must(got, id).tier, id).toBe(3);
    expect(must(got, 'g1').tier).toBe(3);
    expect(must(got, 'g2').tier).toBe(5);
    expect(must(got, 'g2').halo).toBe(true);
  });

  it('S2-4: (12) 探した順でグループの候補が人の候補より前に並んでいても、数えるのは人の候補 → グループの候補の順（S2-4-20）', () => {
    const cands = ids('c', N);
    const persons = [person('me', 0), ...cands.map((id) => person(id, 2))];
    const got = items(persons, [group('g1')], { peerMatch: cands, groupMatch: ['g1'], matchOrder: ['g1', ...cands] });
    for (const id of cands) expect(must(got, id).tier, id).toBe(3);
    expect(must(got, 'g1').tier).toBe(5);
  });

  it('S2-4: (12) 選んでいる候補（段0）と中心の候補（段2）も枠を1つずつ使う → 先頭 N 個の残りだけが段3、N+1 個目からは段3 にならない（S2-4-20）', () => {
    // 中心は自分でない（佐藤 花子を中心にした図のような形）。自分は 1次にいる
    const rest = ids('c', N);
    const persons = [person('center', 0), person('me', 1), person('sel', 2), ...rest.map((id) => person(id, 2))];
    const matchOrder = ['sel', 'center', ...rest];
    const got = items(persons, [], {
      selectedId: 'sel',
      selfId: 'me',
      centerId: 'center',
      peerMatch: matchOrder,
      matchOrder,
    });
    expect(must(got, 'sel').tier).toBe(0);
    expect(must(got, 'center').tier).toBe(2);
    // 枠は sel・center・rest の先頭 N−2 人
    for (const id of rest.slice(0, N - 2)) expect(must(got, id).tier, id).toBe(3);
    for (const id of rest.slice(N - 2)) {
      expect(must(got, id).tier, `${id} は段3 にならない`).toBe(6);
      expect(must(got, id).halo, id).toBe(true);
    }
  });

  it('S2-4: (12) 自分は候補として数えない（peerMatch・matchOrder の先頭に自分がいても、図にいる候補の先頭 N 人が段3）（S2-4-20）', () => {
    const cands = ids('c', N);
    const persons = [person('me', 0), ...cands.map((id) => person(id, 2))];
    const got = items(persons, [], { peerMatch: ['me', ...cands], matchOrder: ['me', ...cands] });
    expect(must(got, 'me').tier).toBe(1);
    expect(must(got, 'me').halo).toBe(false);
    for (const id of cands) expect(must(got, id).tier, id).toBe(3);
  });
});

describe('toLabelItems の back（奥の帯の人。graph-style.md §13.5・§13.8 (16)。S2-4-20）', () => {
  it('S2-4: (16) 人で自分・中心でなくホップ 2・3 → true。1次の人・自分・中心・グループ → false。候補か・先頭 N 個か・選んでいるかによらない（S2-4-20）', () => {
    const extra = ids('z', N);
    const persons = [
      person('center', 0),
      person('me', 2),
      person('p1', 1),
      person('p2', 2),
      person('p3', 3),
      person('sel', 2),
      person('first', 3),
      ...extra.map((id) => person(id, 2)),
      person('late', 3),
      person('c1', 1),
    ];
    const matchOrder = ['first', 'c1', ...extra, 'late'];
    const got = items(persons, [group('g'), group('gm')], {
      selectedId: 'sel',
      selfId: 'me',
      centerId: 'center',
      peerMatch: matchOrder,
      groupMatch: ['gm'],
      matchOrder: [...matchOrder, 'gm'],
    });
    const back = (id: string) => must(got, id).back === true;
    expect(back('center'), '中心').toBe(false);
    expect(back('me'), '自分（2次にいる）').toBe(false);
    expect(back('p1'), '1次').toBe(false);
    expect(back('c1'), '1次の候補').toBe(false);
    expect(back('p2'), '2次').toBe(true);
    expect(back('p3'), '3次').toBe(true);
    expect(back('sel'), '選んでいる 2次の人（段0）').toBe(true);
    expect(back('first'), '先頭の候補（段3）').toBe(true);
    expect(back('late'), '先頭 N 個に入らない候補').toBe(true);
    expect(back('g'), 'グループ').toBe(false);
    expect(back('gm'), '候補のグループ').toBe(false);
    // 前提: 段はそれぞれ違う（段によらないことを見ている）
    expect(must(got, 'sel').tier).toBe(0);
    expect(must(got, 'first').tier).toBe(3);
    expect(must(got, 'late').tier).toBe(7);
  });
});

describe('先頭 N 個に入らない候補の点と 1次の名前（graph-style.md §13.8 (13)・(15)。toLabelItems → placeLabels。S2-4-20）', () => {
  // 1次の人 s（0,0・大きさ 24）の下の名前（y 16〜36）が、2次の候補 o（0,40・大きさ 24。帯の分を足して一辺 38）の点の箱にかかる。
  // s の上の名前はどこにもかからない。ほかの候補 f1… は遠く（y 400）に横に並べる
  function scene(oFirst: boolean, blockOBelow: boolean) {
    const far = ids('f', N);
    const persons: LabelPerson[] = [
      person('me', 0, { x: -500, y: 0, size: 30 }),
      person('s', 1, { x: 0, y: 0, size: 24, label: '一次の人', degree: 9 }),
      person('o', 2, { x: 0, y: 40, size: 24, label: '二次の候補' }),
      ...far.map((id, i) => person(id, 3, { x: 300 + i * 150, y: 400, size: 20 })),
    ];
    // o の下の名前（y 56〜76）をふさぐ 1次の点（s の名前にはかからない）
    if (blockOBelow) persons.push(person('b', 1, { x: 0, y: 95, size: 24, label: 'B', degree: 1 }));
    // oFirst: o を探した順の先頭に置く（先頭 N 個に入る）。そうでなければ N+1 個目
    const matchOrder = oFirst ? ['o', ...far.slice(0, N - 1)] : [...far, 'o'];
    const list = toLabelItems(persons, [], {
      selectedId: null,
      selfId: 'me',
      centerId: 'me',
      peerMatch: new Set(matchOrder),
      groupMatch: new Set<string>(),
      matchOrder,
    });
    return { list, res: placeLabels(list, 1) };
  }

  it('S2-4: (13) N+1 個目の 2次の候補の点は外側の点 — その点にだけ下がかかる 1次の名前は below（S2-4-20）', () => {
    const { list, res } = scene(false, false);
    expect(list.find((it) => it.id === 'o')?.tier, '前提: o は段6').toBe(6);
    expect(res.get('s')).toBe('below');
  });

  it('S2-4: (13) 先頭 N 個の 2次の候補の点で、その候補の名前が出る時 → 1次の名前は below にならない（空いている上）（S2-4-20）', () => {
    const { list, res } = scene(true, false);
    expect(list.find((it) => it.id === 'o')?.tier, '前提: o は段3').toBe(3);
    expect(res.get('o'), '前提: o の名前が出る').not.toBe('hidden');
    expect(res.get('s')).toBe('above');
  });

  it('S2-4: (13)(15a) 先頭 N 個の 2次の候補の点で、その候補の名前が hidden の時 → 1次の名前は below（2026-11-03 ユーザー決定）（S2-4-20）', () => {
    const { list, res } = scene(true, true);
    expect(list.find((it) => it.id === 'o')?.tier, '前提: o は段3').toBe(3);
    expect(res.get('o'), '前提: o の名前は上下ともふさがれる').toBe('hidden');
    expect(res.get('s')).toBe('below');
  });
});
