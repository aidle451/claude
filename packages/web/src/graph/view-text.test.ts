// グラフのペインの文言の純関数のテスト（graph.md §2・§6・§7）。受入条件 S1-2-26・S1-2-27・S1-4-12・S1-4-14、
// 自分を選んだ時の文言（graph.md §2.4。サイクル2 デザイン C2-2）。画面のテストでは届かない組み合わせも直接確かめる
import { describe, expect, it } from 'vitest';
import {
  canvasLabel,
  countByHop,
  emptyMessage,
  hopHeading,
  isEmptyNetwork,
  legendItems,
  peopleSummary,
  selectionLine,
  summaryTitle,
  switchedMessage,
} from './view-text';

const SELF = { id: 'self-id', name: '山田 太郎' };
const SATO = { id: 'sato-id', name: '佐藤 花子' };
const KIMURA = { id: 'kimura-id', name: '木村 五郎' };

describe('countByHop（S1-2-26）', () => {
  it('S1-2: hop 1〜3 の人数と合計を数え、中心（hop 0）は数えない（S1-2-26）', () => {
    const nodes = [{ hop: 0 }, { hop: 1 }, { hop: 1 }, { hop: 2 }, { hop: 3 }, { hop: 3 }, { hop: 3 }];
    expect(countByHop(nodes)).toEqual({ 1: 2, 2: 1, 3: 3, total: 6 });
  });

  it('S1-2: 中心だけ・空の配列なら全部 0（S1-2-26・S1-2-27）', () => {
    expect(countByHop([{ hop: 0 }])).toEqual({ 1: 0, 2: 0, 3: 0, total: 0 });
    expect(countByHop([])).toEqual({ 1: 0, 2: 0, 3: 0, total: 0 });
  });
});

describe('中心が誰かの文言（S1-2-26・S1-4-10）', () => {
  it('S1-2: まとめの見出しは、中心が自分なら「あなたから見た人数」、自分以外なら「佐藤 花子さんから見た人数」（S1-2-26）', () => {
    expect(summaryTitle(SELF, SELF.id)).toBe('あなたから見た人数');
    expect(summaryTitle(SATO, SELF.id)).toBe('佐藤 花子さんから見た人数');
  });

  it('S1-4: キャンバスの読み上げ名は、中心が自分なら「あなた（山田 太郎）」、自分以外なら「佐藤 花子さん」（graph.md §2.3）（S1-4-10）', () => {
    expect(canvasLabel(SELF, SELF.id)).toBe(
      'つながりの図。中心はあなた（山田 太郎）。図の人は、この図より前の「探す・一覧」にある「図の人を一覧で選ぶ」からも選べます。',
    );
    expect(canvasLabel(SATO, SELF.id)).toBe(
      'つながりの図。中心は佐藤 花子さん。図の人は、この図より前の「探す・一覧」にある「図の人を一覧で選ぶ」からも選べます。',
    );
  });

  // Sprint 4 サイクル2（総合レビュー C1 P3・サイクル2 デザインレビュー 要修正1。graph.md §2.3。sprint-4.md「Sprint 0〜3 の受入条件の読み替え」の
  // キャンバスの aria-label の行）: 「下の一覧からも選べます」を「この図より前の「探す・一覧」にある「…を一覧で選ぶ」からも選べます」に読み替えた
  it('S2-1: 探した結果がある時の読み上げ名は、新しい文の後ろに「探した候補は黄色の輪で示しています。」が続く（グループの有無の両方。graph.md §2.3・§9.6）（読み替え・S2-2-25）', () => {
    expect(canvasLabel(SELF, SELF.id, 0, true)).toBe(
      'つながりの図。中心はあなた（山田 太郎）。図の人は、この図より前の「探す・一覧」にある「図の人を一覧で選ぶ」からも選べます。探した候補は黄色の輪で示しています。',
    );
    expect(canvasLabel(SATO, SELF.id, 3, true)).toBe(
      'つながりの図。中心は佐藤 花子さん。図の人とピアグループ（3個）は、この図より前の「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。探した候補は黄色の輪で示しています。',
    );
  });

  it('S2-1: 読み上げ名に「下の一覧」「左」「上」の向きの言葉を使わない（PC で左をたたんでも、スマホでも同じ文。graph.md §2.3）（読み替え）', () => {
    for (const label of [
      canvasLabel(SELF, SELF.id),
      canvasLabel(SATO, SELF.id, 2),
      canvasLabel(SELF, SELF.id, 4, true),
    ]) {
      expect(label).not.toContain('下の一覧');
      expect(label).not.toMatch(/[左上]の/);
    }
  });

  it('S1-4: 中心を切り替えた後の読み上げ文（graph.md §6）（S1-4-10・S1-4-11）', () => {
    expect(switchedMessage(SATO, SELF.id)).toBe('佐藤 花子さんを中心にした図を表示しました');
    expect(switchedMessage(SELF, SELF.id)).toBe('あなたを中心にした図を表示しました');
  });

  it('S1-2: 一覧の段の見出しは、中心が自分なら「1次（2人）」、自分以外なら「1次（佐藤 花子さんから・2人）」、0人は「いません」（graph.md §2.6）（S1-2-26）', () => {
    expect(hopHeading(1, 2, SELF, SELF.id)).toBe('1次（2人）');
    expect(hopHeading(3, 0, SELF, SELF.id)).toBe('3次（いません）');
    expect(hopHeading(1, 2, SATO, SELF.id)).toBe('1次（佐藤 花子さんから・2人）');
    expect(hopHeading(2, 0, SATO, SELF.id)).toBe('2次（佐藤 花子さんから・いません）');
  });
});

describe('つながりが0本の図（S1-2-27）', () => {
  it('S1-2: nodes が中心1人・edges が空なら空の図、線が1本でもあれば空ではない（S1-2-27）', () => {
    const one = {
      center: SELF.id,
      depth: 3,
      nodes: [{ id: SELF.id, name: SELF.name, hop: 0, degree: 0, interfaces: [] }],
      edges: [],
      groups: [],
      memberships: [],
    };
    expect(isEmptyNetwork(one)).toBe(true);
    const two = {
      ...one,
      nodes: [...one.nodes, { id: SATO.id, name: SATO.name, hop: 1, degree: 1, interfaces: [] }],
      edges: [{ source: SATO.id, target: SELF.id, strength: 0 }],
    };
    expect(isEmptyNetwork(two)).toBe(false);
  });

  it('S1-2: 空の図の文言は、中心が自分なら「あなたには、まだつながりがありません」、自分以外なら「木村 五郎さんには、…」（S1-2-27）', () => {
    expect(emptyMessage(SELF, SELF.id)).toBe('あなたには、まだつながりがありません');
    expect(emptyMessage(KIMURA, SELF.id)).toBe('木村 五郎さんには、まだつながりがありません');
  });
});

describe('選択中の行 selectionLine（graph.md §2.4・§7。S1-4-14、サイクル2で自分の文言）', () => {
  const inGraph = [{ id: SELF.id }, { id: SATO.id }];
  const withoutSelf = [{ id: KIMURA.id }, { id: SATO.id }];

  it('S1-4: 選んでいない時は空（S1-4-14）', () => {
    for (const phase of ['loading', 'ok', 'error'] as const) {
      expect(selectionLine(phase, inGraph, null, 'pc', SELF.id)).toBe('');
    }
  });

  it('S1-4: 自分以外を選び図にいる時は「佐藤 花子さんを選んでいます」（PC・スマホとも）（S1-4-14）', () => {
    expect(selectionLine('ok', inGraph, SATO, 'pc', SELF.id)).toBe('佐藤 花子さんを選んでいます');
    expect(selectionLine('ok', inGraph, SATO, 'mobile', SELF.id)).toBe('佐藤 花子さんを選んでいます');
  });

  it('S1-4: 自分以外を選び図にいない時は、PC は「（詳細は右に出ています）」、スマホは「（詳細は下に出ています）」（S1-4-14）', () => {
    expect(selectionLine('ok', inGraph, KIMURA, 'pc', SELF.id)).toBe(
      '木村 五郎さんは今の図には入っていません（詳細は右に出ています）',
    );
    expect(selectionLine('ok', inGraph, KIMURA, 'mobile', SELF.id)).toBe(
      '木村 五郎さんは今の図には入っていません（詳細は下に出ています）',
    );
  });

  it('S1-4: 読み込み中・エラーの時は図にいるかを判定せず「◯◯さんを選んでいます」のまま（S1-4-14）', () => {
    for (const phase of ['loading', 'error'] as const) {
      expect(selectionLine(phase, [], KIMURA, 'pc', SELF.id)).toBe('木村 五郎さんを選んでいます');
    }
  });

  it('S1-4: 成功で空の図（中心だけ）に選んでいる人がいなければ「今の図には入っていません」（S1-4-14）', () => {
    expect(selectionLine('ok', [{ id: KIMURA.id }], SATO, 'pc', SELF.id)).toBe(
      '佐藤 花子さんは今の図には入っていません（詳細は右に出ています）',
    );
  });

  it('S1-3: 自分を選び図にいる時は「あなた（山田 太郎）を選んでいます」（「さん」を付けない。PC・スマホとも）（graph.md §2.4。S1-3-20）', () => {
    expect(selectionLine('ok', inGraph, SELF, 'pc', SELF.id)).toBe('あなた（山田 太郎）を選んでいます');
    expect(selectionLine('ok', inGraph, SELF, 'mobile', SELF.id)).toBe('あなた（山田 太郎）を選んでいます');
  });

  it('S1-3: 自分を選び読み込み中・エラーの時も「あなた（山田 太郎）を選んでいます」（graph.md §2.4。S1-3-20）', () => {
    for (const phase of ['loading', 'error'] as const) {
      expect(selectionLine(phase, [], SELF, 'pc', SELF.id)).toBe('あなた（山田 太郎）を選んでいます');
    }
  });

  it('S1-4: 自分を選び図にいない時は「あなた（山田 太郎）は今の図には入っていません（詳細は右／下に出ています）」（graph.md §2.4。画面の操作ではほぼ届かないため純関数で確かめる）（S1-4-14）', () => {
    expect(selectionLine('ok', withoutSelf, SELF, 'pc', SELF.id)).toBe(
      'あなた（山田 太郎）は今の図には入っていません（詳細は右に出ています）',
    );
    expect(selectionLine('ok', withoutSelf, SELF, 'mobile', SELF.id)).toBe(
      'あなた（山田 太郎）は今の図には入っていません（詳細は下に出ています）',
    );
  });

  it('S1-3: 自分かどうかは名前ではなく id で決める（自分と同じ名前の別の人は「さん」付け）（graph.md §2.4。S1-3-20）', () => {
    const sameName = { id: 'other-id', name: SELF.name };
    expect(selectionLine('ok', [{ id: 'other-id' }], sameName, 'pc', SELF.id)).toBe('山田 太郎さんを選んでいます');
  });
});

describe('凡例 legendItems（graph.md §2.5。S1-4-12）', () => {
  const COMMON = ['ring', 'size', 'edge'];

  it('S1-4: 中心が自分なら 共通3項目＋「あなた」、「中心の人」は出さない（S1-4-12）', () => {
    for (const phase of ['loading', 'ok', 'error'] as const) {
      const items = legendItems(phase, [{ id: SELF.id }], SELF.id, SELF.id);
      expect(items.map(({ key }) => key)).toEqual([...COMMON, 'self']);
    }
  });

  it('S1-4: 中心が自分以外で自分が図にいれば「あなた」と「中心の人」（S1-4-12）', () => {
    const items = legendItems('ok', [{ id: SATO.id }, { id: SELF.id }], SATO.id, SELF.id);
    expect(items.map(({ key }) => key)).toEqual([...COMMON, 'self', 'center']);
    expect(items.find(({ key }) => key === 'center')?.text).toBe('真ん中の濃い灰色の円: 中心の人');
  });

  it('S1-4: 中心が自分以外で自分が図にいなければ「あなたはこの図に入っていません」（S1-4-12）', () => {
    const items = legendItems('ok', [{ id: KIMURA.id }, { id: SATO.id }], KIMURA.id, SELF.id);
    expect(items.map(({ key }) => key)).toEqual([...COMMON, 'self-out', 'center']);
    expect(items.find(({ key }) => key === 'self-out')?.text).toBe('あなたはこの図に入っていません');
  });

  it('PG-6: グループがいる時（成功・静かな取り直しの間）は「ring, size, group, group-note, edge, …, membership」の順で、group-note は「四角は輪には数えません（メンバーの近くに置きます）」（Sprint 4 で graph-style.md §14.6 に合わせて読み替え）。PC かスマホかで項目を変えない（引数に配置を取らない）（graph.md §2.5・§7。サイクル2）（PG-6-22・FB2-7）', () => {
    for (const phase of ['ok', 'refreshing'] as const) {
      const items = legendItems(phase, [{ id: SELF.id }], SELF.id, SELF.id, 2);
      expect(items.map(({ key }) => key)).toEqual([
        'ring',
        'size',
        'group',
        'group-note',
        'edge',
        'self',
        'membership',
      ]);
      expect(items.find(({ key }) => key === 'group')?.text).toBe('四角: ピアグループ');
      expect(items.find(({ key }) => key === 'group-note')?.text).toBe(
        '四角は輪には数えません（メンバーの近くに置きます）',
      );
    }
    const other = legendItems('ok', [{ id: SATO.id }, { id: SELF.id }], SATO.id, SELF.id, 1);
    expect(other.map(({ key }) => key)).toEqual([
      'ring',
      'size',
      'group',
      'group-note',
      'edge',
      'self',
      'center',
      'membership',
    ]);
  });

  it('PG-6: グループがいない時・読み込み中・エラーの時は group・group-note・membership が無い（Sprint 1 と同じ）（PG-6-22）', () => {
    expect(legendItems('ok', [{ id: SELF.id }], SELF.id, SELF.id, 0).map(({ key }) => key)).toEqual([
      ...COMMON,
      'self',
    ]);
    for (const phase of ['loading', 'error'] as const) {
      expect(legendItems(phase, [{ id: SELF.id }], SELF.id, SELF.id, 3).map(({ key }) => key)).toEqual([
        ...COMMON,
        'self',
      ]);
    }
  });

  it('S1-4: 中心が自分以外で読み込み中・エラーの時は「あなた」の項目を出し分けない（どちらも出さない）（S1-4-12）', () => {
    for (const phase of ['loading', 'error'] as const) {
      const items = legendItems(phase, [], SATO.id, SELF.id);
      expect(items.map(({ key }) => key)).toEqual([...COMMON, 'center']);
    }
  });
});

// 動作確認 C2 軽微1: グループが10以上で「ピアグループ 10つ」と出た。サイクル3 で数によらず「個」にした（graph.md §2.6.1）
describe('ピアグループの数え方は数によらず「個」（graph.md §2.3・§2.6.1。サイクル3）', () => {
  for (const n of [9, 10, 13]) {
    it(`PG-6: グループが ${n} の時、キャンバスの読み上げ名は「図の人とピアグループ（${n}個）は」、<summary> は「ピアグループ ${n}個」（「つ」を使わない）（PG-6-22）`, () => {
      expect(canvasLabel(SELF, SELF.id, n)).toBe(
        `つながりの図。中心はあなた（山田 太郎）。図の人とピアグループ（${n}個）は、この図より前の「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。`,
      );
      expect(canvasLabel(SATO, SELF.id, n)).toBe(
        `つながりの図。中心は佐藤 花子さん。図の人とピアグループ（${n}個）は、この図より前の「探す・一覧」にある「図の人とピアグループを一覧で選ぶ」からも選べます。`,
      );
      expect(peopleSummary('ok', 47, n)).toBe(`図の人とピアグループを一覧で選ぶ（47人・ピアグループ ${n}個）`);
    });
  }
});

// ---- Sprint 3: 凡例の大きさの文言と接続の線（graph.md §8.1。PG-7-34）----
// legendItems の6つ目の引数に「図の接続の線の数」（groupConnections と groupGroupConnections の合計）を足す（Sprint 3 サイクル1 テスト設計で仮に決めた）
describe('凡例 legendItems の Sprint 3 の項目（graph.md §8.1。PG-7-34）', () => {
  const legend = legendItems as unknown as (
    phase: string,
    nodes: { id: string }[],
    centerId: string,
    selfId: string,
    groupCount?: number,
    connectionCount?: number,
  ) => { key: string; text: string }[];

  it('PG-7: 大きさの項目は「円・四角の大きさ: つながりの多さ」（読み替え: 「円の大きさ: 直接のつながりの多さ」から）（PG-7-34）', () => {
    for (const phase of ['loading', 'ok', 'error'] as const) {
      expect(legend(phase, [{ id: SELF.id }], SELF.id, SELF.id).find(({ key }) => key === 'size')?.text).toBe(
        '円・四角の大きさ: つながりの多さ',
      );
    }
  });

  it('PG-7: 接続の線が1本以上ある時だけ、最後に「四角への実線: 接続」（key group-connection）がある（PG-7-34）', () => {
    const items = legend('ok', [{ id: SELF.id }], SELF.id, SELF.id, 2, 1);
    expect(items.at(-1)).toEqual({ key: 'group-connection', text: '四角への実線: 接続' });
    expect(items.map(({ key }) => key)).toEqual([
      'ring',
      'size',
      'group',
      'group-note',
      'edge',
      'self',
      'membership',
      'group-connection',
    ]);
    const other = legend('ok', [{ id: SATO.id }, { id: SELF.id }], SATO.id, SELF.id, 1, 2);
    expect(other.map(({ key }) => key).at(-1)).toBe('group-connection');
  });

  it('PG-7: 接続の線が0本・読み込み中・エラーの時は「四角への実線: 接続」が無い（PG-7-34）', () => {
    expect(legend('ok', [{ id: SELF.id }], SELF.id, SELF.id, 2, 0).some(({ key }) => key === 'group-connection')).toBe(
      false,
    );
    expect(legend('ok', [{ id: SELF.id }], SELF.id, SELF.id, 2).some(({ key }) => key === 'group-connection')).toBe(
      false,
    );
    for (const phase of ['loading', 'error'] as const) {
      expect(
        legend(phase, [{ id: SELF.id }], SELF.id, SELF.id, 2, 3).some(({ key }) => key === 'group-connection'),
      ).toBe(false);
    }
  });
});
