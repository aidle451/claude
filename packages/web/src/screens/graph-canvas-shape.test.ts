// @vitest-environment node
// 図の部品 GraphCanvas.tsx の切り出しの作りの目安（Sprint 7 T7-1。振る舞いは変えない）。受入条件 T7-1-01（外の形）・T7-1-02（行数）・
// T7-1-03（Lint を止める注釈を足さない）。振る舞いは既存の図の画面のテスト（T7-1-04・T7-1-07）と App.graph-view-lazy.test.tsx（T7-1-05・T7-1-06）で確かめる。
// 切り出した hook・関数の名前は developer が決める（T7-1-02）ので、GraphCanvas.tsx が同じフォルダから読み込むファイル（./…）を切り出し先とみなして数える
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { GraphCanvas, type GraphCanvasControl, type MatchSets, NO_MATCH } from './GraphCanvas';

const DIR = join(process.cwd(), 'src', 'screens');
const SOURCE = readFileSync(join(DIR, 'GraphCanvas.tsx'), 'utf8');

/** 行数（整形の後の行数。空行・注釈を含む。末尾の改行の後の空の行は数えない） */
function lines(text: string): number {
  return text.replace(/\n$/, '').split('\n').length;
}

/** GraphCanvas.tsx が同じフォルダから読み込むファイル（型だけの読み込みと GraphPane・mobile-nav を除く） */
function localImports(): string[] {
  const names = [...SOURCE.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'\.\/([^']+)';/gm)]
    .filter((m) => m[1] === undefined)
    .map((m) => m[2]!);
  const files = readdirSync(DIR);
  return names
    .map((n) => files.find((f) => f === `${n}.ts` || f === `${n}.tsx`))
    .filter((f): f is string => f !== undefined);
}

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
    const all = [SOURCE, ...localImports().map((f) => readFileSync(join(DIR, f), 'utf8'))].join('\n');
    expect(all).toMatch(/from '\.\.\/graph\/createCy'/);
  });
});

describe('作りの目安（T7-1-02・T7-1-03）', () => {
  it('T7-1: GraphCanvas.tsx は 300 行以下（Sprint 6 の終わりは 526 行）（T7-1-02）', () => {
    expect(lines(SOURCE)).toBeLessThanOrEqual(300);
  });

  it('T7-1: GraphCanvas.tsx が同じフォルダから読み込むファイル（切り出した hook・関数）は、どれも 250 行以下（T7-1-02）', () => {
    const over = localImports()
      .map((f) => [f, lines(readFileSync(join(DIR, f), 'utf8'))] as const)
      .filter(([, n]) => n > 250);
    expect(over).toEqual([]);
  });

  it('T7-1: GraphCanvas.tsx と切り出したファイルに Lint を止める注釈（eslint-disable）が無い（T7-1-03）', () => {
    const files = ['GraphCanvas.tsx', ...localImports()];
    const found = files.filter((f) => readFileSync(join(DIR, f), 'utf8').includes('eslint-disable'));
    expect(found).toEqual([]);
  });
});
