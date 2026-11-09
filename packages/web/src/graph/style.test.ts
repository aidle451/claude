// スタイルを作る関数のテスト。受入条件 T1-5-01（スタイルの値は GRAPH_TOKENS から）・T1-5-02 (1)（選択中の二重枠）・
// T1-5-03（名前）・T1-5-08 (3)(4)（輪の目安の楕円・上の人を手前に描く重なり順）・S1-2-23
// 仕様: docs/design/ui/graph-style.md §5〜§8
// サイクル1 動作確認の不具合1の修正で min-zoomed-font-size をやめ、名前の出し分けはクラス label-hidden で行う（§6.1）。
// 縮尺を使う規則が無くなったので buildGraphStyle(tokens) の1引数で呼ぶ（§8）
import cytoscape from 'cytoscape';
import { describe, expect, it } from 'vitest';
import { toGraphElements } from './elements';
import { ringGuideElements } from './layout';
import { graphScale } from './scale';
import { buildGraphStyle } from './style';
import { GRAPH_TOKENS } from './tokens';
import { SEED_LIKE_CENTER, seedLikeNetwork } from '../test/seed-like-network';

type Rule = { selector: string; style: Record<string, unknown> };

const RULES = (): Rule[] => buildGraphStyle(GRAPH_TOKENS) as unknown as Rule[];

/** セレクタの空白の違いを無視して比べる */
function norm(selector: string): string {
  return selector.replace(/\s+/g, '');
}

function ruleIndex(rules: Rule[], selector: string): number {
  return rules.findIndex((r) => norm(r.selector) === norm(selector));
}

function rule(rules: Rule[], selector: string): Rule {
  const i = ruleIndex(rules, selector);
  if (i < 0) throw new Error(`セレクタ ${selector} がありません`);
  return rules[i]!;
}

/**
 * 数値と「12px」のような文字列を数値にそろえる。
 * Sprint 4 で読み替え（sprint-4.md の読み替えの表「トークンの照合テスト（T1-5-01）のプロパティの一覧」。graph-style.md §13.2）:
 * 名前の大きさなど拡大率の関数になる値は、拡大率 1 の要素を渡した値で照らす
 */
function num(v: unknown): number | undefined {
  if (typeof v === 'function') {
    const ele = { cy: () => ({ zoom: () => 1 }), data: () => undefined };
    return num((v as (e: unknown) => unknown)(ele));
  }
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && /^-?\d+(\.\d+)?(px)?$/.test(v)) return Number.parseFloat(v);
  return undefined;
}

const COLOR_PROP = /-color$|^color$/;
// graph-style.md §8 に列挙した大きさのプロパティ（不具合1の修正で min-zoomed-font-size を削除）
const SIZE_PROPS = new Set([
  'border-width',
  'outline-width',
  'font-size',
  'text-margin-y',
  'text-background-padding',
  'text-max-width',
  // Sprint 4 で足した（候補の黄色の帯の幅・濃い黄の細い線の幅。graph-style.md §12.2・§15.4）
  'underlay-padding',
]);

/** border-width: 0（枠なし）を許すセレクタ（graph-style.md §7 の表。ほかのセレクタの 0 は照合で失敗にする） */
const BORDER_ZERO_SELECTORS = new Set([norm('node'), norm('node[?isCenter]')]);

describe('buildGraphStyle', () => {
  it('T1-5: 照合の対象のプロパティ（-color で終わる色・大きさ6種・font-family）の値はすべて GRAPH_TOKENS の値のどれか（T1-5-01）', () => {
    const tokenValues = Object.values(GRAPH_TOKENS as Record<string, unknown>);
    const strings = new Set(tokenValues.filter((v) => typeof v === 'string').map((v) => (v as string).toLowerCase()));
    const numbers = new Set(tokenValues.filter((v) => typeof v === 'number') as number[]);
    const problems: string[] = [];
    for (const r of RULES()) {
      for (const [prop, value] of Object.entries(r.style)) {
        if (COLOR_PROP.test(prop) || prop === 'font-family') {
          if (typeof value !== 'string' || !strings.has(value.toLowerCase()))
            problems.push(`${r.selector} ${prop}: ${String(value)}`);
        } else if (SIZE_PROPS.has(prop)) {
          const n = num(value);
          // border-width の 0（枠なし）は graph-style.md §7 の表で 0 と書かれた node と node[?isCenter] だけ許す
          if (prop === 'border-width' && n === 0 && BORDER_ZERO_SELECTORS.has(norm(r.selector))) continue;
          if (n === undefined || !numbers.has(n)) problems.push(`${r.selector} ${prop}: ${String(value)}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('T1-5: 出力のどの規則にも min-zoomed-font-size が無い（不具合1の再発防止。graph-style.md §8）（T1-5-01）', () => {
    const found = RULES()
      .filter((r) => Object.prototype.hasOwnProperty.call(r.style, 'min-zoomed-font-size'))
      .map((r) => r.selector);
    expect(found).toEqual([]);
  });

  it('T1-5: node.is-selected は border-width 3・border-color #ffffff・outline-width 3・outline-color #1f2937（T1-5-02 (1)）', () => {
    const s = rule(RULES(), 'node.is-selected').style;
    expect(num(s['border-width'])).toBe(GRAPH_TOKENS.selectedBorder);
    expect(num(s['border-width'])).toBe(3);
    expect(String(s['border-color']).toLowerCase()).toBe('#ffffff');
    expect(String(s['border-color']).toLowerCase()).toBe(GRAPH_TOKENS.colorSelectedInner.toLowerCase());
    expect(num(s['outline-width'])).toBe(GRAPH_TOKENS.selectedOutline);
    expect(num(s['outline-width'])).toBe(3);
    expect(String(s['outline-color']).toLowerCase()).toBe('#1f2937');
    expect(String(s['outline-color']).toLowerCase()).toBe(GRAPH_TOKENS.colorSelectedOuter.toLowerCase());
  });

  it('T1-5: node.is-selected はノードの色のセレクタ（node[hop = 2]・node[hop = 3]・node[?isCenter]・node[?isSelf]）より後にある（T1-5-02 (1)）', () => {
    const rules = RULES();
    const selected = ruleIndex(rules, 'node.is-selected');
    expect(selected).toBeGreaterThanOrEqual(0);
    for (const sel of ['node[hop = 2]', 'node[hop = 3]', 'node[?isCenter]', 'node[?isSelf]']) {
      const i = ruleIndex(rules, sel);
      expect(i, `${sel} がありません`).toBeGreaterThanOrEqual(0);
      expect(i, `${sel} が node.is-selected より後にある`).toBeLessThan(selected);
    }
  });

  it('T1-5: node[hop = 3] の border-width は depth3Border（2）、node[?isSelf] の border-width は selfBorder（3）で、どちらも 0 にしない（graph-style.md §2・§7）（T1-5-01）', () => {
    const rules = RULES();
    const depth3 = num(rule(rules, 'node[hop = 3]').style['border-width']);
    expect(depth3).toBe(GRAPH_TOKENS.depth3Border);
    expect(depth3).toBe(2);
    const self = num(rule(rules, 'node[?isSelf]').style['border-width']);
    expect(self).toBe(GRAPH_TOKENS.selfBorder);
    expect(self).toBe(3);
  });

  it('T1-5: node は label が data(label)、text-valign bottom、text-background-opacity 1、text-background-color #ffffff、color・font-size がトークンの値で、min-zoomed-font-size を持たない（T1-5-03）', () => {
    const s = rule(RULES(), 'node').style;
    expect(s.label).toBe('data(label)');
    expect(s['text-valign']).toBe('bottom');
    expect(num(s['text-background-opacity'])).toBe(1);
    expect(String(s['text-background-color']).toLowerCase()).toBe('#ffffff');
    expect(String(s['text-background-color']).toLowerCase()).toBe(GRAPH_TOKENS.colorLabelBg.toLowerCase());
    expect(String(s.color).toLowerCase()).toBe(GRAPH_TOKENS.colorNodeLabel.toLowerCase());
    expect(num(s['font-size'])).toBe(GRAPH_TOKENS.labelSize);
    expect(s).not.toHaveProperty('min-zoomed-font-size');
  });

  it('T1-5: node.label-hidden があり label が空。node.is-selected はその後にあり label が data(label)（隠すクラスが付いても選択中は名前を戻す）（T1-5-03）', () => {
    const rules = RULES();
    const hidden = ruleIndex(rules, 'node.label-hidden');
    const selected = ruleIndex(rules, 'node.is-selected');
    expect(hidden, 'node.label-hidden がありません').toBeGreaterThanOrEqual(0);
    expect(rules[hidden]!.style.label).toBe('');
    expect(selected).toBeGreaterThan(hidden);
    expect(rules[selected]!.style.label).toBe('data(label)');
  });

  it('S1-2: ノードの大きさは data(size)、線の太さは data(width)（関数で計算した値を要素のデータから使う）（S1-2-23）', () => {
    const rules = RULES();
    const node = rule(rules, 'node').style;
    expect(node.width).toBe('data(size)');
    expect(node.height).toBe('data(size)');
    expect(rule(rules, 'edge').style.width).toBe('data(width)');
  });

  it('T1-5: node.ring-guide の width が data(w)、height が data(h)（輪の目安を楕円で描く）（T1-5-08 (3)）', () => {
    const s = rule(RULES(), 'node.ring-guide').style;
    expect(s.width).toBe('data(w)');
    expect(s.height).toBe('data(h)');
  });

  it('T1-5: node[z] の z-index が data(z)、node[hop <= 1] の規則が無く、node.is-selected の z-index は 2000（人の z の最大 1380 より大きい）（T1-5-08 (4)）', () => {
    const rules = RULES();
    expect(rule(rules, 'node[z]').style['z-index']).toBe('data(z)');
    expect(ruleIndex(rules, 'node[hop <= 1]')).toBe(-1);
    const selectedZ = num(rule(rules, 'node.is-selected').style['z-index']);
    expect(selectedZ).toBe(2000);
    // 人の z は 1000 − round(y)、y は ±380 以内なので 620〜1380（graph-style.md §2）
    expect(selectedZ!).toBeGreaterThan(1000 + GRAPH_TOKENS.ring3);
  });
});

/** シードの 山田 太郎 中心と同じ人数（1次7・2次21・3次19）。多さは 1〜10 でばらす（円の大きさが違っても重なり順は y で決まる） */
const seedLikeVaried = () => seedLikeNetwork((_hop, i) => (i % 10) + 1);

describe('描画なしの Cytoscape.js での重なり順（T1-5-08 (4)）', () => {
  // Sprint 4 の図の見直し（ユーザー決定 2026-11-02。graph-style.md §7 の「2つの帯」）で読み替えた: 比べるのは同じ帯の2人
  // （手前の帯 = 自分・中心・1次、奥の帯 = 2次・3次）。手前の帯の人はどの奥の帯の人よりも z-index が大きい
  it('T1-5: シードと同じ人数を 870×458 の縮尺で入れると、同じ帯のどの2人でも y が小さい方の z-index が大きい（y の四捨五入が同じなら同じ）。自分・中心・1次の人は 2次・3次のどの人よりも大きい（T1-5-08 (4)・S2-4）', () => {
    const scale = graphScale(870, 458);
    const el = toGraphElements(seedLikeVaried(), SEED_LIKE_CENTER, scale);
    // 描画なしの Cytoscape.js は作る時に既定の null レイアウトで全員を (0, 0) に置き、
    // 渡した position を参照のまま書き換える。y は作る前に控えておく
    const ys = new Map(el.nodes.map((n) => [n.data.id, Math.round(n.position.y)]));
    const front = new Set(
      el.nodes.filter((n) => n.data.isSelf || n.data.isCenter || n.data.hop <= 1).map((n) => n.data.id),
    );
    // 前提: 位置が実際にばらけている（全員 0 のまま比べて素通りしないため）
    expect(new Set(ys.values()).size).toBeGreaterThan(3);
    const cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: [...ringGuideElements(scale), ...el.nodes, ...el.edges] as cytoscape.ElementDefinition[],
    });
    try {
      const people = el.nodes.map((n) => ({
        id: n.data.id,
        y: ys.get(n.data.id)!,
        z: Number(cy.getElementById(n.data.id).style('z-index')),
        front: front.has(n.data.id),
      }));
      const problems: string[] = [];
      for (const a of people) {
        if (!Number.isFinite(a.z)) problems.push(`${a.id} の z-index が数でない`);
        for (const b of people) {
          if (a.front && !b.front && !(a.z > b.z))
            problems.push(`${a.id}（手前の帯 z ${a.z}）が ${b.id}（奥の帯 z ${b.z}）より手前でない`);
          if (a.front !== b.front) continue;
          if (a.front) {
            // 手前の帯は 0.7 × y を丸めるので、y の差が小さいと同じ z になることがある。上にある方が奥にならないことを見る
            if (a.y < b.y && !(a.z >= b.z))
              problems.push(`${a.id}(y ${a.y}, z ${a.z}) が ${b.id}(y ${b.y}, z ${b.z}) より奥`);
            continue;
          }
          if (a.y < b.y && !(a.z > b.z))
            problems.push(`${a.id}(y ${a.y}, z ${a.z}) が ${b.id}(y ${b.y}, z ${b.z}) より手前でない`);
          if (a.y === b.y && a.z !== b.z) problems.push(`${a.id} と ${b.id} は y が同じなのに z-index が違う`);
        }
      }
      expect(problems.slice(0, 10)).toEqual([]);
    } finally {
      cy.destroy();
    }
  });

  it('T1-5: 選択中（is-selected）の人は、どの人よりも z-index が大きい（T1-5-08 (4)）', () => {
    const scale = graphScale(870, 458);
    const el = toGraphElements(seedLikeVaried(), SEED_LIKE_CENTER, scale);
    // いちばん下（y が最大）の人を選ぶ。Cytoscape.js が作る時に position を (0, 0) に書き換えるので、作る前に決める
    const bottom = [...el.nodes].sort((a, b) => b.position.y - a.position.y)[0]!;
    expect(bottom.position.y).toBeGreaterThan(0);
    const cy = cytoscape({
      headless: true,
      styleEnabled: true,
      style: buildGraphStyle(GRAPH_TOKENS) as unknown as cytoscape.StylesheetJson,
      elements: [...el.nodes] as cytoscape.ElementDefinition[],
    });
    try {
      cy.getElementById(bottom.data.id).addClass('is-selected');
      const selectedZ = Number(cy.getElementById(bottom.data.id).style('z-index'));
      const others = el.nodes
        .filter((n) => n.data.id !== bottom.data.id)
        .map((n) => Number(cy.getElementById(n.data.id).style('z-index')));
      expect(selectedZ).toBeGreaterThan(Math.max(...others));
    } finally {
      cy.destroy();
    }
  });
});
