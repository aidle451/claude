// @vitest-environment node
// Cytoscape.js に渡すトークンの照合テスト。受入条件 T1-5-01（docs/design/ui/graph-style.md §8）。
// サイクル1 動作確認の不具合1・2の修正で変わったトークン（名前を隠す境目・輪の半径など）も確かめる
// 値の正は tokens.css。GRAPH_TOKENS はその写しで、GRAPH_TOKEN_SOURCE がどの CSS 変数の写しかを表す
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRAPH_TOKENS, GRAPH_TOKEN_SOURCE } from './tokens';

const TOKENS_CSS = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

/**
 * CSS の文字列から `--名前: 値;` を取り出す。コメントを先に除き、値は次の `;` まで（改行をまたぐ）読み、
 * 改行と連続する空白を1つの空白にまとめる（graph-style.md §8）
 */
function parseCssVariables(css: string): Map<string, string> {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const vars = new Map<string, string>();
  for (const m of noComments.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    vars.set(`--${m[1]}`, m[2]!.replace(/\s+/g, ' ').trim());
  }
  return vars;
}

/** 照合の規則: 色は小文字の16進、px 付きと単位なしは数値、それ以外は空白をまとめた文字列で完全一致 */
function sameValue(tokenValue: unknown, cssValue: string): boolean {
  if (typeof tokenValue === 'number') {
    const m = /^(-?\d+(?:\.\d+)?)(px)?$/.exec(cssValue);
    return m !== null && Number(m[1]) === tokenValue;
  }
  if (typeof tokenValue === 'string' && tokenValue.startsWith('#')) {
    return /^#[0-9a-fA-F]{3,8}$/.test(cssValue) && cssValue.toLowerCase() === tokenValue.toLowerCase();
  }
  if (typeof tokenValue === 'string') {
    return tokenValue.replace(/\s+/g, ' ').trim() === cssValue;
  }
  return false;
}

/** 対応表の全項目を照合し、一致しない項目名の一覧を返す */
function mismatches(css: string): string[] {
  const vars = parseCssVariables(css);
  const source = GRAPH_TOKEN_SOURCE as Record<string, string>;
  const tokens = GRAPH_TOKENS as Record<string, unknown>;
  return Object.keys(source).filter((name) => {
    const cssValue = vars.get(source[name]!);
    return cssValue === undefined || !sameValue(tokens[name], cssValue);
  });
}

describe('GRAPH_TOKENS と tokens.css の照合', () => {
  it('T1-5: 対応表（GRAPH_TOKEN_SOURCE）の全項目で、GRAPH_TOKENS の値が tokens.css の値と一致する（T1-5-01）', () => {
    expect(mismatches(TOKENS_CSS)).toEqual([]);
  });

  it('T1-5: 対応表の項目は GRAPH_TOKENS の項目とちょうど同じ（数も同じ）（T1-5-01）', () => {
    expect(Object.keys(GRAPH_TOKEN_SOURCE).sort()).toEqual(Object.keys(GRAPH_TOKENS).sort());
  });

  it('T1-5: 対応表の CSS 変数はすべて tokens.css にあり、var() を使わず値を直接書いている（T1-5-01）', () => {
    const vars = parseCssVariables(TOKENS_CSS);
    for (const cssName of Object.values(GRAPH_TOKEN_SOURCE as Record<string, string>)) {
      expect(vars.has(cssName), `${cssName} が tokens.css に無い`).toBe(true);
      expect(vars.get(cssName), `${cssName} が var() を使っている`).not.toMatch(/var\(/);
    }
  });

  it('T1-5: 複数行にまたがる --font-family も次の ; まで読み、GRAPH_TOKENS.fontFamily と文字列で完全一致する（T1-5-01）', () => {
    const vars = parseCssVariables(TOKENS_CSS);
    const family = vars.get('--font-family');
    expect(family).toBeDefined();
    // tokens.css では2行に分かれている（1行ずつ読むと途中で切れる）ことを前提にしている
    expect(TOKENS_CSS).toMatch(/--font-family:[^;]*\n[^;]*;/);
    expect((GRAPH_TOKEN_SOURCE as Record<string, string>).fontFamily).toBe('--font-family');
    expect(sameValue((GRAPH_TOKENS as Record<string, unknown>).fontFamily, family!)).toBe(true);
  });

  it('T1-5: tokens.css の --color-self の値を別の値に置き換えて比べると不一致になる（照合が働いている）（T1-5-01）', () => {
    const changed = TOKENS_CSS.replace(/(--color-self\s*:\s*)[^;]+;/, '$1#000001;');
    expect(changed).not.toBe(TOKENS_CSS);
    const names = mismatches(changed);
    const selfNames = Object.entries(GRAPH_TOKEN_SOURCE as Record<string, string>)
      .filter(([, css]) => css === '--color-self')
      .map(([n]) => n);
    expect(selfNames.length).toBeGreaterThan(0);
    for (const n of selfNames) expect(names).toContain(n);
  });

  it('T1-5: 中心・1次の名前を隠す境目は labelMainMinZoom（0.5、--graph-label-main-min-zoom）。旧 labelMinZoomed（--graph-label-min-zoomed）は無い（不具合1の修正）（T1-5-01・T1-5-07）', () => {
    const tokens = GRAPH_TOKENS as Record<string, unknown>;
    const source = GRAPH_TOKEN_SOURCE as Record<string, string>;
    expect(tokens.labelMainMinZoom).toBe(0.5);
    expect(source.labelMainMinZoom).toBe('--graph-label-main-min-zoom');
    expect(tokens).not.toHaveProperty('labelMinZoomed');
    expect(Object.values(source)).not.toContain('--graph-label-min-zoomed');
  });

  it('T1-5: 輪の半径 214／297／380・外側の余白 28・縮尺の下限 0.39（不具合2の修正で変更した値）（T1-5-01・T1-5-08）', () => {
    expect([GRAPH_TOKENS.ring1, GRAPH_TOKENS.ring2, GRAPH_TOKENS.ring3]).toEqual([214, 297, 380]);
    expect(GRAPH_TOKENS.outerMargin).toBe(28);
    expect(GRAPH_TOKENS.scaleMin).toBe(0.39);
  });

  it('T1-5: 数値の項目を置き換えても不一致になる（--graph-ring-1 を 161px に）（T1-5-01）', () => {
    const changed = TOKENS_CSS.replace(/(--graph-ring-1\s*:\s*)[^;]+;/, '$1161px;');
    expect(mismatches(changed).length).toBeGreaterThan(0);
  });
});
