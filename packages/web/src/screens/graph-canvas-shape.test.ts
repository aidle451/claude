// @vitest-environment node
// 図の部品 GraphCanvas.tsx の切り出しの作りの目安（Sprint 7 T7-1。振る舞いは変えない）。受入条件 T7-1-01（外の形）・T7-1-02（行数）・
// T7-1-03（Lint を止める注釈を足さない）。振る舞いは既存の図の画面のテスト（T7-1-04・T7-1-07）と App.graph-view-lazy.test.tsx（T7-1-05・T7-1-06）で確かめる。
// 切り出した hook・関数の名前と置き場所は developer が決める（T7-1-02）ので、GraphCanvas.tsx から相対パス（./・../）でたどれるファイルのうち、
// Sprint 7 の開発を始める前に無かったもの（test/sources-s7-start.ts の一覧に無いもの）を「切り出した新しいファイル」とみなす。
// 新しいファイルからはさらにたどる（新しいファイルが読む新しいファイルも数える）。前からあるファイルの中まではたどらない。
// 型だけの読み込み（import type）は数えない。テスト設計レビュー（sprint-7-C1-test-review.md）の要修正2 で、置き場所によって空振りしない形に直した
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { SOURCES_AT_S7_START } from '../test/sources-s7-start';
import { GraphCanvas, type GraphCanvasControl, type MatchSets, NO_MATCH } from './GraphCanvas';

const SRC = join(process.cwd(), 'src');
const ROOT = 'screens/GraphCanvas.tsx';

function read(file: string): string {
  return readFileSync(join(SRC, file), 'utf8');
}

/** 行数（整形の後の行数。空行・注釈を含む。末尾の改行の後の空の行は数えない） */
function lines(text: string): number {
  return text.replace(/\n$/, '').split('\n').length;
}

/** src からの相対パス（posix）に解決する。.ts・.tsx・index のどれも無ければ undefined（CSS などのソースでない読み込み） */
function resolve(from: string, spec: string): string | undefined {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (!/\.tsx?$/.test(cand)) continue;
    const abs = join(SRC, cand);
    if (existsSync(abs) && statSync(abs).isFile()) return cand;
  }
  return undefined;
}

/** ファイルが相対パスで読む（値を読む）ソース。import type・export type は除く。export … from も数える */
function relativeImports(file: string): string[] {
  const out: string[] = [];
  for (const m of read(file).matchAll(/^\s*(?:import|export)\s+(type\s+)?[^;]*?from\s+'(\.{1,2}\/[^']+)'/gm)) {
    if (m[1] !== undefined) continue;
    const r = resolve(file, m[2]!);
    if (r !== undefined) out.push(r);
  }
  return out;
}

/** GraphCanvas.tsx からたどったファイル。fresh = Sprint 7 の前に無かった（切り出した）ファイル、old = 直接読まれている前からあるファイル */
function reached(): { fresh: string[]; old: string[] } {
  const fresh = new Set<string>();
  const old = new Set<string>();
  const queue = [ROOT];
  const seen = new Set(queue);
  while (queue.length > 0) {
    const file = queue.shift()!;
    for (const dep of relativeImports(file)) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      if (dep in SOURCES_AT_S7_START) old.add(dep);
      else {
        fresh.add(dep);
        queue.push(dep);
      }
    }
  }
  return { fresh: [...fresh].sort(), old: [...old].sort() };
}

describe('前提（数える道具）', () => {
  it('T7-1: 道具の前提 — 開発を始める前の一覧に GraphCanvas.tsx（526 行）と、今 GraphCanvas.tsx が読む部品がある。たどった前からあるファイルが1つ以上ある（空振りしない）', () => {
    expect(SOURCES_AT_S7_START[ROOT]).toBe(526);
    expect(SOURCES_AT_S7_START['screens/useFocusPulse.ts']).toBe(147);
    expect(SOURCES_AT_S7_START['graph/createCy.ts']).toBe(7);
    expect(reached().old.length).toBeGreaterThan(0);
  });
});

describe('外の形は変えない（T7-1-01）', () => {
  it('T7-1: GraphCanvas.tsx から GraphCanvas・NO_MATCH（値）と GraphCanvasControl・MatchSets（型）を書き出す', () => {
    expect(typeof GraphCanvas).toBe('function');
    expect(NO_MATCH.peerIds.size + NO_MATCH.groupIds.size + NO_MATCH.order.length).toBe(0);
    expectTypeOf<GraphCanvasControl>().toEqualTypeOf<{ resetView: () => void }>();
    expectTypeOf<MatchSets>().toEqualTypeOf<{
      peerIds: ReadonlySet<string>;
      groupIds: ReadonlySet<string>;
      order: readonly string[];
    }>();
  });

  it('T7-1: テストが差し替える読み込み先（../graph/createCy）は GraphCanvas.tsx か切り出し先から読む（場所を変えない）', () => {
    const { fresh, old } = reached();
    expect(fresh.includes('graph/createCy.ts') || old.includes('graph/createCy.ts')).toBe(true);
    expect(fresh, 'graph/createCy.ts は前からあるファイルのまま').not.toContain('graph/createCy.ts');
  });
});

describe('作りの目安（T7-1-02・T7-1-03）', () => {
  it('T7-1: GraphCanvas.tsx は 300 行以下（Sprint 6 の終わりは 526 行）（T7-1-02）', () => {
    expect(lines(read(ROOT))).toBeLessThanOrEqual(300);
  });

  it('T7-1: GraphCanvas.tsx から切り出した新しいファイルが2つ以上ある（(a) 表示ごとの位置の作りと切り替え、(b) 詳細シートに隠れた点のずらし を別にする）（T7-1-02）', () => {
    const { fresh } = reached();
    expect(fresh.length, `切り出した新しいファイル: ${fresh.join('、') || 'なし'}`).toBeGreaterThanOrEqual(2);
  });

  it('T7-1: 切り出した新しいファイルは、どこに置いても、どれも 250 行以下（T7-1-02）', () => {
    const over = reached()
      .fresh.map((f) => [f, lines(read(f))] as const)
      .filter(([, n]) => n > 250);
    expect(over).toEqual([]);
  });

  it('T7-1: GraphCanvas.tsx・切り出したファイルが読む前からあるファイルに中身を移して、250 行を超えさせていない（前から 250 行を超えていたファイルは除く）（T7-1-02）', () => {
    const over = reached()
      .old.filter((f) => SOURCES_AT_S7_START[f]! <= 250)
      .map((f) => [f, lines(read(f))] as const)
      .filter(([, n]) => n > 250);
    expect(over).toEqual([]);
  });

  it('T7-1: GraphCanvas.tsx・切り出したファイル・それらが読む前からあるファイルに Lint を止める注釈（eslint-disable）が無い（T7-1-03）', () => {
    const { fresh, old } = reached();
    const found = [ROOT, ...fresh, ...old].filter((f) => read(f).includes('eslint-disable'));
    expect(found).toEqual([]);
  });
});
