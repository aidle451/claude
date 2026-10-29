// @vitest-environment node
// 送信中のボタンの文字のコントラストの規則（CSS を文字列として読む）。受入条件 S3-1-23（デザインレビュー C1 指摘3）
// 画面仕様: connections.md §7・§9、notifications.md §5（返事のボタン）・§8.7
//   主ボタン（.button-main）の送信中（[aria-disabled='true']）の文字は var(--color-text-on-primary-sub)、
//   副ボタン（.button-sub）の送信中の文字は var(--color-text-sub)。
//   Sprint 2 の .notice__actions [aria-disabled='true']（主ボタンにも --color-text-sub が効いて主色の上で 1.4:1）も同じ規則に直す
// 画面のテスト（App.connect-peer.test.tsx・App.notifications-s3.test.tsx）で、送信中の主ボタン・副ボタンがそのクラスと aria-disabled を持つことを確かめる
// どのファイルに書くかは決めていないので、src の CSS をすべて読む（layout-css.test.ts と同じ読み方）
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

type Rule = { media: string | null; selector: string; decls: Map<string, string> };

/** CSS の文字列を規則の一覧にする（@media の入れ子は1段だけ。コメントは除く。「,」でまとめたセレクタは分ける） */
function parse(css: string): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  function walk(text: string, media: string | null) {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === '{') depth += 1;
        else if (text[j] === '}') depth -= 1;
        j += 1;
      }
      const body = text.slice(open + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head);
      else if (!head.startsWith('@')) {
        const decls = new Map<string, string>();
        for (const part of body.split(';')) {
          const c = part.indexOf(':');
          if (c >= 0)
            decls.set(
              part.slice(0, c).trim(),
              part
                .slice(c + 1)
                .replace(/\s+/g, ' ')
                .trim(),
            );
        }
        for (const sel of head.split(',')) rules.push({ media, selector: sel.replace(/\s+/g, ' ').trim(), decls });
      }
      i = j;
    }
  }
  walk(src, null);
  return rules;
}

const RULES = cssFiles(SRC).flatMap((f) => parse(readFileSync(f, 'utf8')));

/** 送信中（aria-disabled="true"）の規則で color を決めるもの */
const BUSY_COLOR_RULES = RULES.filter(
  (r) => /\[aria-disabled=['"]?true['"]?\]/.test(r.selector) && r.decls.has('color'),
);

describe('送信中のボタンの文字色（S3-1-23）', () => {
  it('S3-1: .button-main[aria-disabled=true] を含む規則があり、color が var(--color-text-on-primary-sub)（S3-1-23）', () => {
    const main = BUSY_COLOR_RULES.filter((r) => /\.button-main\[aria-disabled/.test(r.selector));
    expect(main.length, '主ボタンの送信中の色の規則が無い').toBeGreaterThanOrEqual(1);
    for (const r of main) expect(r.decls.get('color'), r.selector).toBe('var(--color-text-on-primary-sub)');
  });

  it('S3-1: .button-sub[aria-disabled=true] を含む規則があり、color が var(--color-text-sub)（S3-1-23）', () => {
    const sub = BUSY_COLOR_RULES.filter((r) => /\.button-sub\[aria-disabled/.test(r.selector));
    expect(sub.length, '副ボタンの送信中の色の規則が無い').toBeGreaterThanOrEqual(1);
    for (const r of sub) expect(r.decls.get('color'), r.selector).toBe('var(--color-text-sub)');
  });

  it('S3-1: ボタンの種類を区別しない送信中の規則（例 .notice__actions [aria-disabled=true]）で文字色を決めない（主ボタンにも効いて主色の上で読めなくなるため。Sprint 2 の規則の直し）（S3-1-23）', () => {
    const generic = BUSY_COLOR_RULES.filter((r) => /(^|\s)\[aria-disabled/.test(r.selector));
    expect(generic.map((r) => `${r.selector} { color: ${r.decls.get('color')} }`)).toEqual([]);
  });
});
