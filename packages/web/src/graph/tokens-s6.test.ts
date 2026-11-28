// @vitest-environment node
// Sprint 6 のトークンのテスト。受入条件 S2-3-87（ネットワーク表示の配置の数の値 11個の照合）・T6-4-01〜T6-4-03（ほかから名前の出てこないトークン）。
// 画面仕様: graph-style.md §18.8（TS の名前・CSS 変数・値）・§8（トークンの渡し方。正は tokens.css）、tokens.css の冒頭のコメント（T6-4 の整理）
// T6-4-03 の確かめ方は tester が決める（sprint-6.md）: tokens.css の CSS 変数ごとに、packages/web/src の tokens.css のほかのファイル
// （CSS・TS・TSX。テストを含む）の注釈の外に名前が出てくるかを、このテストの中で文字の検索で数える（T6-4-01 の「消した12個」は注釈も含めて数える）
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GRAPH_TOKENS, GRAPH_TOKEN_SOURCE } from './tokens';

const SRC = join(process.cwd(), 'src');
const TOKENS_PATH = join(SRC, 'styles', 'tokens.css');
const TOKENS_RAW = readFileSync(TOKENS_PATH, 'utf8');
const TOKENS_CSS = TOKENS_RAW.replace(/\/\*[\s\S]*?\*\//g, '');

const t = GRAPH_TOKENS as unknown as Record<string, string | number | undefined>;
const source = GRAPH_TOKEN_SOURCE as unknown as Record<string, string | undefined>;

/** tokens.css の CSS 変数の宣言（コメントを除いた所） */
function declared(): Map<string, string> {
  const vars = new Map<string, string>();
  for (const m of TOKENS_CSS.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g))
    vars.set(m[1]!, m[2]!.replace(/\s+/g, ' ').trim());
  return vars;
}

/** packages/web/src の tokens.css のほかのファイル（.css・.ts・.tsx） */
function otherFiles(dir = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...otherFiles(path));
    // このテスト自身は、確かめのために名前を書くので数えない
    else if (/\.(css|ts|tsx)$/.test(entry.name) && path !== TOKENS_PATH && entry.name !== 'tokens-s6.test.ts')
      out.push(path);
  }
  return out;
}

let corpus: { path: string; text: string }[] | null = null;
function files() {
  corpus ??= otherFiles().map((path) => ({ path, text: readFileSync(path, 'utf8') }));
  return corpus;
}

/** 名前（-- 付き）がほかのファイルに出てくるか（後ろに名前の文字が続く長い名前は数えない） */
function usedElsewhere(name: string): string[] {
  const re = new RegExp(`${name.replace(/[-]/g, '\\-')}(?![a-z0-9-])`);
  return files()
    .filter((f) => re.test(f.text))
    .map((f) => f.path.slice(SRC.length + 1));
}

/**
 * 注釈を除いた文（T6-4-03 で「使われている」と数えるのは注釈の外だけ。テスト設計レビュー C1 提案）。
 * CSS は「/*」から「*／」まで、TS・TSX はそれに加えて行の // から後ろ（http:// のような「:」の直後は注釈とみなさない）。
 * GRAPH_TOKEN_SOURCE の '--名前' のような文字列は注釈でないので残る
 */
function withoutComments(path: string, text: string): string {
  const block = text.replace(/\/\*[\s\S]*?\*\//g, '');
  return path.endsWith('.css') ? block : block.replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

let codeCorpus: { path: string; text: string }[] | null = null;
function codeFiles() {
  codeCorpus ??= files().map((f) => ({ path: f.path, text: withoutComments(f.path, f.text) }));
  return codeCorpus;
}

/** 名前（-- 付き）がほかのファイルの注釈の外に出てくるか（T6-4-03） */
function usedInCode(name: string): string[] {
  const re = new RegExp(`${name.replace(/[-]/g, '\\-')}(?![a-z0-9-])`);
  return codeFiles()
    .filter((f) => re.test(f.text))
    .map((f) => f.path.slice(SRC.length + 1));
}

describe('ネットワーク表示の配置の数の値（graph-style.md §18.8。S2-3-87）', () => {
  // [TS の名前, CSS 変数（-- を除く）, 値, tokens.css の書き方]
  const EXPECTED: [string, string, number, string][] = [
    ['netIterations', 'graph-net-iterations', 300, '300'],
    ['netLength', 'graph-net-length', 60, '60'],
    ['netInitSpread', 'graph-net-init-spread', 300, '300'],
    ['netAttract', 'graph-net-attract', 1, '1'],
    ['netEdge', 'graph-net-edge', 0.2, '0.2'],
    ['netGravity', 'graph-net-gravity', 0.15, '0.15'],
    ['netStep', 'graph-net-step', 60, '60'],
    ['netMinGap', 'graph-net-min-gap', 56, '56px'],
    ['netOverflowMax', 'graph-net-overflow-max', 1.1, '1.1'],
    ['netSeparatePasses', 'graph-net-separate-passes', 200, '200'],
    ['netEpsilon', 'graph-net-epsilon', 0.01, '0.01'],
  ];

  it('S2-3: 配置の数の値はちょうど11個（tokens.css の --graph-net-* も11個）（S2-3-87）', () => {
    expect(EXPECTED).toHaveLength(11);
    const netVars = [...declared().keys()].filter((k) => k.startsWith('--graph-net-'));
    expect(netVars.sort()).toEqual(EXPECTED.map(([, css]) => `--${css}`).sort());
    expect(
      Object.keys(GRAPH_TOKENS)
        .filter((k) => /^net[A-Z]/.test(k))
        .sort(),
    ).toEqual(EXPECTED.map(([n]) => n).sort());
  });

  for (const [name, css, value, written] of EXPECTED) {
    it(`S2-3: GRAPH_TOKENS.${name} は ${value} で、GRAPH_TOKEN_SOURCE では --${css} の写し。tokens.css の値は ${written}（var() を使わない）（S2-3-87）`, () => {
      expect(t[name]).toBe(value);
      expect(source[name]).toBe(`--${css}`);
      expect(declared().get(`--${css}`), `--${css} が tokens.css に無い`).toBe(written);
    });
  }
});

describe('ほかから名前の出てこないトークン（tokens.css の冒頭のコメント・graph-style.md §18.8。T6-4）', () => {
  // T6-4-01 の12個。このファイル自身に「--名前」の形で書くと検索に当たるので、-- を除いた形で持つ
  const REMOVED = [
    'color-warning-fg',
    'color-warning-bg',
    'color-warning-border',
    'color-interface-thought-accent',
    'color-interface-skill-accent',
    'color-interface-activity-accent',
    'space-8',
    'font-weight-normal',
    'z-header',
    'z-bottom-tab',
    'z-panel',
    'z-toast',
  ];

  it('T6-4: 消した12個は tokens.css に変数としては無く（コメントに名前が残るのはよい）、packages/web/src のほかのどのファイル（CSS・TS・テスト）にも出てこない（T6-4-01）', () => {
    const vars = declared();
    for (const n of REMOVED) {
      expect(vars.has(`--${n}`), `--${n} が tokens.css に変数として残っている`).toBe(false);
      expect(usedElsewhere(`--${n}`), `--${n} を使っているファイル`).toEqual([]);
    }
  });

  it('T6-4: GRAPH_TOKENS・GRAPH_TOKEN_SOURCE に labelSubScale が無く、tokens.css に --graph-label-sub-scale が無い（T6-4-02）', () => {
    expect('labelSubScale' in GRAPH_TOKENS).toBe(false);
    expect('labelSubScale' in GRAPH_TOKEN_SOURCE).toBe(false);
    expect(declared().has('--graph-label-sub-scale')).toBe(false);
  });

  // サイクル2（総合レビュー C1 の直すべき点 #4・#6）: --legend-toggle-clearance は ui-designer が tokens.css から消したので、許す一覧から外した
  it('T6-4: tokens.css の CSS 変数のうち、packages/web/src のほかのファイルに名前が出てこないものは、残す理由をコメントに書いた3つ（--duration-fast・--duration-base・--easing）だけ（T6-4-03）', () => {
    const allowed = ['--duration-fast', '--duration-base', '--easing'];
    const vars = declared();
    // tokens.css の中で、ほかの変数の値（var(--x)）から使われているものは使われているとみなす
    const usedInside = new Set([...TOKENS_CSS.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]!));
    // 注釈の中にだけ名前が出てくるもの（例: 「// --space-6 は使わない」）は使われていないと数える
    const unused = [...vars.keys()].filter((name) => !usedInside.has(name) && usedInCode(name).length === 0);
    console.info(`T6-4-03 ほかから名前の出てこないトークン: ${unused.join('・') || 'なし'}`);
    expect(unused.filter((name) => !allowed.includes(name))).toEqual([]);
    // 残す3つは消していない（動きを減らす設定で止まる約束のため）
    for (const keep of ['--duration-fast', '--duration-base', '--easing']) expect(vars.has(keep), keep).toBe(true);
  });

  // 上の「ほかから名前の出てこないトークン」のテストだけでは、このトークンが tokens.css に残っても落ちない
  // （layout-css-s5-legend.test.ts のテストの名前の文字列に「--名前」が出てくるので、使われていると数えられるため）。そこで別に確かめる。
  // テストのファイルは「使っていないこと」を確かめるために名前を書くので数えない
  it('T6-4: Sprint 5 の状態の文の上の内側のトークン（legend-toggle-clearance）は tokens.css に変数として無く、packages/web/src のテスト以外のファイルの注釈の外にも出てこない（帯の流れで並べる。graph.md §11.2。T6-4-03）', () => {
    const name = '--legend-toggle-clearance';
    expect(declared().has(name), `${name} が tokens.css に変数として残っている`).toBe(false);
    expect(
      usedInCode(name).filter((path) => !/\.test\.tsx?$/.test(path)),
      `${name} を注釈の外で使っているファイル`,
    ).toEqual([]);
  });
});
