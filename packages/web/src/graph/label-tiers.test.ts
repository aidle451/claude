// 名前の間引きの「段を決める部分」のテスト（描画なしの Cytoscape.js）。受入条件 S2-4-20（graph-style.md §13.4・§13.5）
// placeLabels（label-place.test.ts）は段と段の中の順を入力でもらうので、段をどう決めるかはここで applyLabelPlacement を通して確かめる
// （テスト設計レビュー C1 要修正）。確かめること:
//   1. 1つの点が2つ以上の段に当たる時は一番小さい段（選んでいる候補 → 段0、候補の中心 → 段2、1次の候補 → 段3、候補のグループ → 段3）
//   2. 段3 の中は探した順（matchOrder）
//   3. 段5 の中は labelRoom true のグループが先
// 決め方: 2つの点の名前（下）が横で重なり、上は別の点（1次の X）でふさがれている入力を作り、先に置かれた方だけが出ることで順を見る。
//   名前の幅は全角7文字で 88（§13.3）。2点の間は 70（名前どうしは重なり、名前とほかの点は重ならない）
//   X は Sprint 4 の図の見直し（ユーザー決定 2026-11-02。graph-style.md §13.4）で 3次から 1次に替えた（段4・段5 の名前は
//   外側の点（2次・3次）の上には出せるので、3次の点では上をふさげない）
// 描画なしの Cytoscape.js は layout を渡さないと既定の null レイアウトで全員を (0, 0) に置くので、preset を渡す
//   （開発の報告 sprint-4-C1-dev-web.md §3.2）
// 関数は仕様の例のとおり（label-overlap-s4.test.ts と同じ）:
//   applyMatch(cy, peerIds, groupIds, selfId)（graph/match.ts）
//   applyLabelPlacement(cy, { selectedId, selfId, centerId, peerMatch, groupMatch, matchOrder })（graph/labels.ts）
import cytoscape from 'cytoscape';
import { afterEach, describe, expect, it } from 'vitest';
import * as labels from './labels';
import { applyMatch } from './match';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';

const applyLabelPlacement = (
  labels as unknown as {
    applyLabelPlacement: (cy: cytoscape.Core, args: Record<string, unknown>) => void;
  }
).applyLabelPlacement;

type PersonSpec = {
  id: string;
  x: number;
  y: number;
  hop: 0 | 1 | 2 | 3;
  degree?: number;
  size?: number;
  label?: string;
  isSelf?: boolean;
  isCenter?: boolean;
};
type GroupSpec = { id: string; x: number; y: number; labelRoom: boolean; degree?: number; label?: string };

let cy: cytoscape.Core | null = null;

afterEach(() => {
  cy?.destroy();
  cy = null;
});

function person(p: PersonSpec): cytoscape.ElementDefinition {
  return {
    group: 'nodes',
    data: {
      id: p.id,
      name: p.label ?? p.id,
      label: p.label ?? p.id,
      hop: p.hop,
      degree: p.degree ?? 1,
      isSelf: p.isSelf === true,
      isCenter: p.isCenter === true,
      size: p.size ?? 20,
      z: 1000,
    },
    position: { x: p.x, y: p.y },
  };
}

function group(g: GroupSpec): cytoscape.ElementDefinition {
  return {
    group: 'nodes',
    data: {
      id: g.id,
      name: g.label ?? g.id,
      label: g.label ?? g.id,
      isGroup: true,
      memberCount: 2,
      degree: g.degree ?? 0,
      size: 20,
      z: 1000,
      labelRoom: g.labelRoom,
    },
    position: { x: g.x, y: g.y },
  };
}

function makeCy(elements: cytoscape.ElementDefinition[]): cytoscape.Core {
  cy = cytoscape({
    headless: true,
    styleEnabled: true,
    style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
    elements,
    layout: { name: 'preset' },
  });
  return cy;
}

type Args = {
  selectedId?: string | null;
  selfId: string;
  centerId: string;
  peerMatch?: string[];
  groupMatch?: string[];
  matchOrder?: string[];
  zoom?: number;
};

/** 候補を付けて間引きをし、label-hidden の付いていない点の id を返す */
function placeAndShown(c: cytoscape.Core, a: Args): string[] {
  const peerMatch = new Set(a.peerMatch ?? []);
  const groupMatch = new Set(a.groupMatch ?? []);
  if (a.selectedId) c.getElementById(a.selectedId).addClass('is-selected');
  applyMatch(c, peerMatch, groupMatch, a.selfId);
  c.zoom(a.zoom ?? 1);
  applyLabelPlacement(c, {
    selectedId: a.selectedId ?? null,
    selfId: a.selfId,
    centerId: a.centerId,
    peerMatch,
    groupMatch,
    matchOrder: a.matchOrder ?? [...peerMatch, ...groupMatch],
  });
  return c
    .nodes()
    .filter((n) => !n.hasClass('label-hidden'))
    .map((n) => n.id())
    .sort();
}

/** 中心（自分でない）と自分を、争う所から離して置く */
const FAR: PersonSpec[] = [
  { id: 'center', x: -300, y: 0, hop: 0, isCenter: true, label: '中心の人' },
  { id: 'me', x: 300, y: 200, hop: 2, isSelf: true, label: 'あなた（山田）' },
];
/** 2点の上の名前をふさぐ 1次の点（外側の点でない。段4・段5 の名前もかけられない） */
const BLOCK_ABOVE: PersonSpec = { id: 'x', x: 35, y: -50, hop: 1, size: 24, label: 'X' };

describe('名前の間引きの段の決め方（graph-style.md §13.4・§13.5。S2-4-20）', () => {
  it('S2-4: 1次の候補は段3 — つながりの多い 1次の人（段4）より先に置かれる（S2-4-20）', () => {
    const c = makeCy(
      [
        ...FAR,
        { id: 'a', x: 0, y: 0, hop: 1, degree: 1, label: '一次の候補の人' } as PersonSpec,
        { id: 'b', x: 70, y: 0, hop: 1, degree: 5, label: '一次のほかの人' } as PersonSpec,
        BLOCK_ABOVE,
      ].map(person),
    );
    const shown = placeAndShown(c, { selfId: 'me', centerId: 'center', peerMatch: ['a'] });
    expect(shown).toContain('a');
    expect(shown).not.toContain('b');
  });

  it('S2-4: 候補のグループは段3 — つながりの多い 1次の人（段4）より先に置かれる（S2-4-20）', () => {
    const c = makeCy([
      ...[...FAR, { id: 'b', x: 70, y: 0, hop: 1, degree: 5, label: '一次のほかの人' } as PersonSpec, BLOCK_ABOVE].map(
        person,
      ),
      group({ id: 'g', x: 0, y: 0, labelRoom: false, label: '子どもの居場所' }),
    ]);
    const shown = placeAndShown(c, { selfId: 'me', centerId: 'center', groupMatch: ['g'] });
    expect(shown).toContain('g');
    expect(shown).not.toContain('b');
  });

  it('S2-4: 候補の中心は段2 — 拡大率 0.5 以上なら、上下どちらも点にかかっても名前を出す（段3 なら隠れる入力）（S2-4-20）', () => {
    const c = makeCy(
      [
        { id: 'center', x: 0, y: 0, hop: 0, isCenter: true, size: 30, label: '中心の候補' },
        { id: 'me', x: 300, y: 200, hop: 2, isSelf: true, label: 'あなた（山田）' },
        { id: 'u', x: 0, y: -45, hop: 1, size: 24, label: 'U' },
        { id: 'd', x: 0, y: 45, hop: 1, size: 24, label: 'D' },
      ].map((p) => person(p as PersonSpec)),
    );
    for (const zoom of [0.6, 1]) {
      const shown = placeAndShown(c, { selfId: 'me', centerId: 'center', peerMatch: ['center'], zoom });
      expect(shown, `拡大率 ${zoom}`).toContain('center');
    }
  });

  it('S2-4: 選んでいる候補は段0 — 拡大率 0.5 未満でも名前を出し、label-hidden を付けない（段3 なら隠れる）（S2-4-20）', () => {
    const c = makeCy([...FAR, { id: 'p', x: 0, y: 0, hop: 2, label: '選んだ候補' } as PersonSpec].map(person));
    const shown = placeAndShown(c, {
      selectedId: 'p',
      selfId: 'me',
      centerId: 'center',
      peerMatch: ['p'],
      zoom: 0.4,
    });
    expect(shown).toContain('p');
    expect(c.getElementById('p').hasClass('label-hidden')).toBe(false);
  });

  it('S2-4: 段3 の中は探した順（matchOrder）— 順を逆にすると出る候補が入れ替わる（多さ・id の順ではない）（S2-4-20）', () => {
    const elements = [
      ...FAR,
      { id: 'p', x: 0, y: 0, hop: 2, degree: 1, label: '候補のピーの人' } as PersonSpec,
      { id: 'q', x: 70, y: 0, hop: 2, degree: 5, label: '候補のキューの' } as PersonSpec,
      BLOCK_ABOVE,
    ].map(person);
    const first = placeAndShown(makeCy(elements), {
      selfId: 'me',
      centerId: 'center',
      peerMatch: ['p', 'q'],
      matchOrder: ['p', 'q'],
    });
    expect(first).toContain('p');
    expect(first).not.toContain('q');
    cy?.destroy();
    const second = placeAndShown(makeCy(elements), {
      selfId: 'me',
      centerId: 'center',
      peerMatch: ['p', 'q'],
      matchOrder: ['q', 'p'],
    });
    expect(second).toContain('q');
    expect(second).not.toContain('p');
  });

  it('S2-4: 段5 の中は labelRoom true のグループが先（多さ・id の順より先）（S2-4-20）', () => {
    const c = makeCy([
      ...[...FAR, BLOCK_ABOVE].map(person),
      group({ id: 'g1', x: 0, y: 0, labelRoom: false, degree: 5, label: '子どもの居場所' }),
      group({ id: 'g2', x: 70, y: 0, labelRoom: true, degree: 0, label: 'まちの実証実験' }),
    ]);
    const shown = placeAndShown(c, { selfId: 'me', centerId: 'center' });
    expect(shown).toContain('g2');
    expect(shown).not.toContain('g1');
  });

  // Sprint 4 の図の見直し（ユーザー決定 2026-11-02。graph-style.md §13.4 の段4・段5 の (a)〜(e)）: 外側の点（段6・段7 の点）は
  // toLabelItems が段で決めるので、図の点（選んでいる・候補・自分）で外側かどうかが変わることを applyLabelPlacement を通して見る
  describe('段4 の名前と外側の点（graph-style.md §13.4。範囲の線引き 9）', () => {
    /** 1次の人 p の下の名前に、点 o（p の真下）がかかる配置 */
    function below(o: Partial<PersonSpec>): cytoscape.Core {
      return makeCy(
        [
          ...FAR,
          { id: 'p', x: 0, y: 0, hop: 1, label: '一次の人' } as PersonSpec,
          { id: 'o', x: 0, y: 40, hop: 3, size: 24, label: '下の人', ...o } as PersonSpec,
        ].map(person),
      );
    }
    const side = (c: cytoscape.Core, id: string) =>
      c.getElementById(id).hasClass('label-hidden')
        ? 'hidden'
        : c.getElementById(id).hasClass('label-above')
          ? 'above'
          : 'below';

    it('S2-4: 1次の人の名前は、下が 3次・2次の円（外側の点）にだけかかる時は下に出る（label-hidden・label-above が付かない）（S2-4-20）', () => {
      for (const hop of [2, 3] as const) {
        const c = below({ hop });
        placeAndShown(c, { selfId: 'me', centerId: 'center' });
        expect(side(c, 'p'), `下は ${hop}次`).toBe('below');
        cy?.destroy();
        cy = null;
      }
    });

    it('S2-4: 同じ配置で、名前を出す人が 2次（段6）なら上に出る（外側の点にかけない）（S2-4-20）', () => {
      const c = makeCy(
        [
          ...FAR,
          { id: 'p', x: 0, y: 0, hop: 2, label: '二次の人' } as PersonSpec,
          { id: 'o', x: 0, y: 40, hop: 3, size: 24, label: '下の人' } as PersonSpec,
        ].map(person),
      );
      placeAndShown(c, { selfId: 'me', centerId: 'center' });
      expect(side(c, 'p')).toBe('above');
    });

    it('S2-4: 下の 2次の人を選ぶと（段0）、外側の点でなくなり、1次の人の名前は上に移る（S2-4-20）', () => {
      const c = below({ hop: 2 });
      placeAndShown(c, { selectedId: 'o', selfId: 'me', centerId: 'center' });
      expect(side(c, 'p')).toBe('above');
    });

    it('S2-4: 下の 3次の人が探した候補（段3）なら外側の点でなく、1次の人の名前は上に出る（S2-4-20）', () => {
      const c = below({ hop: 3 });
      placeAndShown(c, { selfId: 'me', centerId: 'center', peerMatch: ['o'] });
      expect(side(c, 'p')).toBe('above');
    });

    it('S2-4: 下の 2次の人が自分（中心でない）なら外側の点でなく、1次の人の名前は上に出る（S2-4-20）', () => {
      const c = makeCy(
        [
          { id: 'center', x: -300, y: 0, hop: 0, isCenter: true, label: '中心の人' },
          { id: 'p', x: 0, y: 0, hop: 1, label: '一次の人' },
          { id: 'me', x: 0, y: 40, hop: 2, size: 24, isSelf: true, label: 'あなた' },
        ].map((x) => person(x as PersonSpec)),
      );
      placeAndShown(c, { selfId: 'me', centerId: 'center' });
      expect(side(c, 'p')).toBe('above');
    });

    it('S2-4: グループの名前（段5）も、下が 3次の円にだけかかる時は下に出る（S2-4-20）', () => {
      const c = makeCy([
        ...[...FAR, { id: 'o', x: 0, y: 40, hop: 3, size: 24, label: '下の人' } as PersonSpec].map(person),
        group({ id: 'g', x: 0, y: 0, labelRoom: true, label: '子どもの居場所' }),
      ]);
      placeAndShown(c, { selfId: 'me', centerId: 'center' });
      expect(side(c, 'g')).toBe('below');
    });
  });
});
