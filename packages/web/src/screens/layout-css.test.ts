// @vitest-environment node
// Sprint 2 サイクル2 で足した CSS の規則が、決めた配置（スマホ／PC）に書かれていることを、CSS の文字列で照らすテスト
// jsdom は CSS の配置を当てないので、ここでは「規則がその場所にあること」だけを確かめ、見え方は手動の確認（PG-3-31・PG-6-30・PG-6-22 の手動の部分）で行う
// 画面仕様（Sprint 5 で detail-pane.md §0.1 の 2つは読み替えた。下の describe の注）:
//   detail-pane.md §0.1・§8: スマホの配置（既定の規則）の .detail-pane に min-height: var(--detail-min-height-mobile)、
//                            PC（@media (min-width: 1024px)）の .detail-pane で min-height: var(--space-0) に戻す。#detail-title に scroll-margin-top: var(--space-3)
//   peer-group.md §4.5・§4.6: .invite[open] に min-height: var(--invite-open-min-height)（PC・スマホとも）
//   graph.md §2.5・§7:        .graph-legend__item--group-note に padding-left: calc(var(--shape-icon-size) + var(--space-1))、PC では display: none
// どのファイル（screens.css・groups.css など）に書くかは決めていないので、src の CSS をすべて読む
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));

function cssFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...cssFiles(path));
    else if (name.endsWith('.css')) out.push(path);
  }
  return out;
}

type Rule = { media: string | null; selectors: string[]; decls: Map<string, string> };

/** CSS の文字列を規則の一覧にする（@media の入れ子は1段だけ。コメントは除く） */
function parseRules(css: string): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  function walk(text: string, media: string | null) {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      // 対応する閉じ括弧を探す
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth += 1;
        else if (text[j] === '}') depth -= 1;
        j += 1;
      }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) {
        walk(body, head.replace(/\s+/g, ' '));
      } else if (!head.startsWith('@')) {
        const decls = new Map<string, string>();
        for (const part of body.split(';')) {
          const c = part.indexOf(':');
          if (c < 0) continue;
          decls.set(
            part.slice(0, c).trim(),
            part
              .slice(c + 1)
              .replace(/\s+/g, ' ')
              .trim(),
          );
        }
        rules.push({ media, selectors: head.split(',').map((s) => s.replace(/\s+/g, ' ').trim()), decls });
      }
      i = j;
    }
  }
  walk(src, null);
  return rules;
}

const RULES = cssFiles(SRC).flatMap((f) => parseRules(readFileSync(f, 'utf8')));
const PC = /min-width:\s*1024px/;

/**
 * セレクタが target そのものか、target で終わる（例 `.main .detail-pane`、`details.invite[open]`）。
 * target はクラス・id で始まるので、末尾が一致すれば同じ要素を指す（より細かい指定でもよい）
 */
function matches(selector: string, target: string): boolean {
  return selector === target || (/^[.#]/.test(target) && selector.endsWith(target));
}

/** where の配置で、target の規則に prop: value があるか（後に書いた規則を優先して最後の値を返す） */
function valueOf(target: string, prop: string, where: 'mobile' | 'pc'): string | undefined {
  let found: string | undefined;
  for (const r of RULES) {
    const isPc = r.media !== null && PC.test(r.media);
    // スマホ: 既定の規則（@media なし）か max-width の @media。PC: min-width: 1024px の @media
    const inWhere = where === 'pc' ? isPc : r.media === null || /max-width:\s*1023px/.test(r.media);
    if (!inWhere) continue;
    if (!r.selectors.some((s) => matches(s, target))) continue;
    const v = r.decls.get(prop);
    if (v !== undefined) found = v;
  }
  return found;
}

// Sprint 5 の読み替え（sprint-5.md「Sprint 0〜4 の受入条件の読み替え」の1行目。S4-1-21・S4-1-22）:
// スマホの詳細は詳細シート（mobile.md §5）になり、最小の高さ 100vh（--detail-min-height-mobile）と #detail-title の scroll-margin-top を使わない
// （detail-pane.md §10.2）。Sprint 2 の「スマホの .detail-pane に min-height: var(--detail-min-height-mobile)」「#detail-title に scroll-margin-top」
// 「トークン --detail-min-height-mobile は 100vh」を、「無い」に読み替えた（新しい条件は layout-css-s5.test.ts）。
// PC の .detail-pane の min-height は、スマホの値を打ち消す必要が無くなるので、無いか var(--space-0) のどちらでもよい
describe('スマホで見出しへ送る時の CSS（detail-pane.md §0.1 を Sprint 5 で読み替え。PG-3-31・S4-1-21・S4-1-22）', () => {
  it('PG-3: スマホの配置（既定の規則）の .detail-pane に min-height: var(--detail-min-height-mobile) が無い（Sprint 5 の読み替え。S4-1-21）（PG-3-31）', () => {
    const v = valueOf('.detail-pane', 'min-height', 'mobile');
    expect(v === undefined || !/--detail-min-height-mobile|100vh/.test(v), `min-height: ${v}`).toBe(true);
  });

  it('PG-3: PC の配置（@media (min-width: 1024px)）の .detail-pane の min-height は、無いか var(--space-0)（Sprint 5 の読み替え）（PG-3-31）', () => {
    const v = valueOf('.detail-pane', 'min-height', 'pc');
    expect(v === undefined || v === 'var(--space-0)', `min-height: ${v}`).toBe(true);
  });

  it('PG-3: #detail-title に scroll-margin-top が無い（スマホの配置。Sprint 5 の読み替え。S4-1-22）（PG-3-31）', () => {
    expect(valueOf('#detail-title', 'scroll-margin-top', 'mobile')).toBeUndefined();
  });

  it('PG-3: トークン --invite-open-min-height は 50vh のまま（tokens.css。--detail-min-height-mobile は Sprint 5 で使わなくなる）（PG-3-31）', () => {
    expect(valueOf(':root', '--invite-open-min-height', 'mobile')).toBe('50vh');
  });
});

describe('開いた「仲間を誘う」の最小の高さ（peer-group.md §4.5・§4.6。PG-4-25 の補足）', () => {
  it('PG-4: .invite[open] に min-height: var(--invite-open-min-height)（スマホの既定の規則にあり、PC でも別の値で上書きしない）（PG-4-25）', () => {
    expect(valueOf('.invite[open]', 'min-height', 'mobile')).toBe('var(--invite-open-min-height)');
    const pc = valueOf('.invite[open]', 'min-height', 'pc');
    expect(pc === undefined || pc === 'var(--invite-open-min-height)').toBe(true);
  });
});

describe('スマホの凡例の補足（graph.md §2.5・§7。PG-6-22 の補足）', () => {
  it('PG-6: .graph-legend__item--group-note に padding-left: calc(var(--shape-icon-size) + var(--space-1))（PG-6-22）', () => {
    expect(valueOf('.graph-legend__item--group-note', 'padding-left', 'mobile')).toBe(
      'calc(var(--shape-icon-size) + var(--space-1))',
    );
  });

  it('PG-6: PC の配置（@media (min-width: 1024px)）で .graph-legend__item--group-note は display: none。スマホの既定の規則では隠さない（PG-6-22）', () => {
    expect(valueOf('.graph-legend__item--group-note', 'display', 'pc')).toBe('none');
    expect(valueOf('.graph-legend__item--group-note', 'display', 'mobile')).not.toBe('none');
  });
});
