// CSS の規則を文字列で照らすテストの道具（Sprint 4。screens/layout-css.test.ts と同じ読み方を、新しいテストでも使えるようにした）。
// jsdom は CSS の配置を当てないので、「規則がその場所（スマホの既定の規則か、PC の @media (min-width: 1024px)）にあること」だけを確かめる。
// どのファイル（screens.css・groups.css など）に書くかは決めていないので、src の CSS をすべて読む
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// jsdom の環境では import.meta.url が file: でないことがあるので、テストを動かす場所（packages/web）から src を決める
const SRC = join(process.cwd(), 'src');

// ファイルごとに stat を呼ばず、一覧の種類で分ける（Docker のバインドマウントでは stat が遅く、ほかのファイルと一緒に流すと
// 最初の読み込みが 10 秒を超えて時間切れになることがあった。総合レビュー C1 P10。Sprint 4 サイクル2 のテスト設計で直した）
function cssFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...cssFiles(path));
    else if (entry.name.endsWith('.css')) out.push(path);
  }
  return out;
}

export type CssRule = { media: string | null; selectors: string[]; decls: Map<string, string> };

/** CSS の文字列を規則の一覧にする（@media の入れ子は1段だけ。コメントは除く） */
export function parseCssRules(css: string): CssRule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: CssRule[] = [];
  function walk(body: string, media: string | null) {
    let i = 0;
    while (i < body.length) {
      const open = body.indexOf('{', i);
      if (open < 0) break;
      const head = body.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < body.length && depth > 0) {
        if (body[j] === '{') depth += 1;
        else if (body[j] === '}') depth -= 1;
        j += 1;
      }
      const inner = body.slice(open + 1, j - 1);
      if (head.startsWith('@media')) {
        walk(inner, head.replace(/\s+/g, ' '));
      } else if (!head.startsWith('@')) {
        const decls = new Map<string, string>();
        for (const part of inner.split(';')) {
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

let cache: CssRule[] | null = null;

/** src の CSS の規則のすべて（1回だけ読む） */
export function allCssRules(): CssRule[] {
  cache ??= cssFiles(SRC).flatMap((f) => parseCssRules(readFileSync(f, 'utf8')));
  return cache;
}

const PC = /min-width:\s*1024px/;

/** セレクタが target そのものか、target で終わる（より細かい指定でもよい） */
function matches(selector: string, target: string): boolean {
  return selector === target || (/^[.#]/.test(target) && selector.endsWith(target));
}

/** where の配置で、target の規則の prop の値（後に書いた規則を優先して最後の値。無ければ undefined） */
export function cssValueOf(target: string, prop: string, where: 'mobile' | 'pc'): string | undefined {
  let found: string | undefined;
  for (const r of allCssRules()) {
    const isPc = r.media !== null && PC.test(r.media);
    const inWhere = where === 'pc' ? isPc : r.media === null || /max-width:\s*1023px/.test(r.media);
    if (!inWhere) continue;
    if (!r.selectors.some((s) => matches(s, target))) continue;
    const v = r.decls.get(prop);
    if (v !== undefined) found = v;
  }
  return found;
}
