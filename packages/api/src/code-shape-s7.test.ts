// Sprint 7 の api の作りの確かめ（振る舞いを変えない作り直し）。受入条件 T7-8-02（MAX_HOP の置き場所）・T7-8-03（返事待ちの申請の SQL の部品）・
// T7-9-01（B5: 過半数の判定を純関数に分け、services から使う）。
// 応答が変わらないことは既存の結合テスト（routes/search.test.ts・routes/peer-detail.test.ts・group-connection-*.test.ts）で確かめる。
// ここではソースの文字を読んで作りの目安を確かめる（注釈は除いて数える）
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(process.cwd(), 'src');

/** src の下のテストでない .ts（相対パスと、注釈を除いた中身） */
function sources(dir = SRC): { path: string; code: string }[] {
  const out: { path: string; code: string }[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sources(full));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts'))
      out.push({ path: relative(SRC, full).replace(/\\/g, '/'), code: stripComments(readFileSync(full, 'utf8')) });
  }
  return out;
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function codeOf(path: string): string {
  const found = sources().find((s) => s.path === path);
  if (!found) throw new Error(`${path} がありません`);
  return found.code;
}

/** export された関数 name の本文（次の export の前まで） */
function functionBody(code: string, name: string): string {
  const start = code.search(new RegExp(`export\\s+(async\\s+)?function\\s+${name}\\b`));
  if (start < 0) throw new Error(`${name} が見つかりません`);
  const rest = code.slice(start + 1);
  const next = rest.search(/\nexport\s/);
  return next < 0 ? rest : rest.slice(0, next);
}

describe('MAX_HOP の置き場所（T7-8-02）', () => {
  it('T7-8: ホップ数を数える上限 MAX_HOP を定めるのは src の中で1か所だけで、domain/ の下にある（T7-8-02）', () => {
    const defs = sources().filter((s) => /export\s+const\s+MAX_HOP\b/.test(s.code));
    expect(defs.map((s) => s.path)).toHaveLength(1);
    expect(defs[0]!.path.startsWith('domain/'), defs[0]!.path).toBe(true);
  });

  it('T7-8: services/peer-detail.ts と services/search.ts の両方が、domain/ から MAX_HOP を読む（T7-8-02）', () => {
    for (const path of ['services/peer-detail.ts', 'services/search.ts']) {
      const code = codeOf(path);
      expect(code, path).toMatch(/import\s*\{[^}]*\bMAX_HOP\b[^}]*\}\s*from\s*'\.\.\/domain\//);
      expect(code.match(/\bMAX_HOP\b/g)?.length ?? 0, `${path} が MAX_HOP を使っていない`).toBeGreaterThanOrEqual(2);
    }
  });

  it('T7-8: services/ のファイルは、ほかの services/ のファイルから読み込まない（定数を services どうしで読まない）（T7-8-02）', () => {
    const offenders = sources()
      .filter((s) => s.path.startsWith('services/'))
      .filter((s) => /from\s*'\.\/[^']+'/.test(s.code))
      .map((s) => s.path);
    expect(offenders).toEqual([]);
  });
});

describe('ピアどうしの返事待ちの申請の SQL の部品（T7-8-03）', () => {
  it('T7-8: pendingRequestToMe（詳細）と pendingPeerRequestsOf（探す）は、向き（direction）の式を自分で書かず、共通の部品を使う（T7-8-03）', () => {
    const detail = functionBody(codeOf('repo/connection-requests.ts'), 'pendingRequestToMe');
    const search = functionBody(codeOf('repo/search.ts'), 'pendingPeerRequestsOf');
    for (const [name, body] of [
      ['pendingRequestToMe', detail],
      ['pendingPeerRequestsOf', search],
    ] as const) {
      expect(body.includes("'outgoing'"), `${name} に direction の式が残っている`).toBe(false);
      expect(body.includes("'incoming'"), `${name} に direction の式が残っている`).toBe(false);
    }
  });

  it("T7-8: repo の中の 'outgoing' の式は、ピアどうしの申請の部品の1か所と、グループの接続の申請（まとめるかは developer が決める）の高々1か所（T7-8-03）", () => {
    const hits = sources()
      .filter((s) => s.path.startsWith('repo/'))
      .flatMap((s) => (s.code.match(/'outgoing'/g) ?? []).map(() => s.path));
    expect(hits.length, hits.join('・')).toBeGreaterThanOrEqual(1);
    expect(hits.length, hits.join('・')).toBeLessThanOrEqual(2);
  });
});

describe('過半数の判定の使い方（T7-9-01。B5）', () => {
  it('T7-9: services/group-requests.ts は、側で先に分けた純関数 judgeVotes（domain/connection-rules.ts）で判定し、isMajority を直接呼ばない（申請の時の判定も同じ関数。T7-9-01）', () => {
    const code = codeOf('services/group-requests.ts');
    expect(code).toMatch(/import\s*\{[^}]*\bjudgeVotes\b[^}]*\}\s*from\s*'\.\.\/domain\/connection-rules'/);
    expect(code.match(/\bjudgeVotes\(/g)?.length ?? 0, '賛否の時と申請の時の両方で使う').toBeGreaterThanOrEqual(2);
    expect(code.includes('isMajority('), 'isMajority を直接呼んでいる（条件の並びの順に頼る分け方）').toBe(false);
  });
});
