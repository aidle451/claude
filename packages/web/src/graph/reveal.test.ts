// @vitest-environment node
// 詳細シートに隠れた点を見える所へずらす量の純関数のテスト。受入条件 S4-1-26 (1)
// 画面仕様: docs/design/ui/graph-style.md §15.6（revealPan の形・決まり 1〜3・テスト (1)〜(5)）、mobile.md §5.4
// 関数の形（graph-style.md §15.6 の例のとおり。置き場所 packages/web/src/graph/reveal.ts）:
//   revealPan(first: {x,y}, second: {x,y} | null, visible: {top,bottom,left,right}, margin) → { dx, dy } | null
//   first・second は画面での位置（renderedPosition。キャンバスの左上が 0）。戻り値は pan に足す量
// 枠は visible を margin だけ内側に縮めた所。枠の端の上は「入っている」とみなす
// 期待値は、枠と点から手で求めた「一番少ない量」（真ん中に寄せない）
import { describe, expect, it } from 'vitest';
import { revealPan } from './reveal';

type Pt = { x: number; y: number };
type Rect = { top: number; bottom: number; left: number; right: number };

const M = 48; // --graph-reveal-margin
// 375×812 の低いシート（mobile.md §4.4・graph-style.md §15.6 の見込みを、キャンバスの左上を 0 にして単純にした形）:
// キャンバス 375×517 のうち、シートの上端（キャンバスの上から 350）より上が見えている。枠は x 48〜327・y 48〜302（高さ 254）
const LOW: Rect = { top: 0, bottom: 350, left: 0, right: 375 };

/** -0 を 0 にそろえる（toEqual は 0 と -0 を分けるため） */
function run(first: Pt, second: Pt | null, visible: Rect, margin = M) {
  const r = revealPan(first, second, visible, margin);
  return r === null ? null : { dx: r.dx + 0, dy: r.dy + 0 };
}

/** ずらした後の点が枠の中か */
function inFrame(p: Pt, d: { dx: number; dy: number }, visible: Rect, margin = M): boolean {
  const x = p.x + d.dx;
  const y = p.y + d.dy;
  return (
    x >= visible.left + margin &&
    x <= visible.right - margin &&
    y >= visible.top + margin &&
    y <= visible.bottom - margin
  );
}

describe('revealPan（graph-style.md §15.6。S4-1-26 (1)）', () => {
  it('S4-1: (a) 選んだ点と中心の両方が枠に入っている → 0・0（ずらさない）（S4-1-26）', () => {
    expect(run({ x: 100, y: 100 }, { x: 200, y: 200 }, LOW)).toEqual({ dx: 0, dy: 0 });
    // 枠の端の上も「入っている」
    expect(run({ x: 48, y: 48 }, { x: 327, y: 302 }, LOW)).toEqual({ dx: 0, dy: 0 });
  });

  it('S4-1: (b) 中心がシートの下（枠の下）にはみ出し、2つを囲む箱が枠に入る大きさ → 両方が入る一番少ない量（上へ 69。真ん中には寄せない）（S4-1-26）', () => {
    const first = { x: 187, y: 200 };
    const second = { x: 187, y: 371 };
    const d = run(first, second, LOW);
    expect(d).toEqual({ dx: 0, dy: 302 - 371 });
    expect(inFrame(first, d!, LOW) && inFrame(second, d!, LOW)).toBe(true);
  });

  it('S4-1: (b) 選んだ点が枠の上・中心が枠の下でも、箱が入る大きさなら両方が入る量（横もはみ出していれば横も一番少ない量）（S4-1-26）', () => {
    // 選んだ点が左に 18 はみ出し、中心が下に 20 はみ出す。箱は 100×202 で枠（279×254）に入る
    const first = { x: 30, y: 120 };
    const second = { x: 130, y: 322 };
    const d = run(first, second, LOW);
    expect(d).toEqual({ dx: 18, dy: -20 });
    expect(inFrame(first, d!, LOW) && inFrame(second, d!, LOW)).toBe(true);
  });

  it('S4-1: (c) 2つを囲む箱が枠より大きい → 選んだ点だけが入る一番少ない量。中心は見えなくてよい（S4-1-26）', () => {
    // 箱の高さ 310 > 枠の高さ 254。選んだ点（330）が枠の下（302）を 28 越えている
    expect(run({ x: 187, y: 330 }, { x: 187, y: 20 }, LOW)).toEqual({ dx: 0, dy: -28 });
    // 選んだ点がもう枠に入っていれば 0・0（中心が入らなくても動かさない）
    expect(run({ x: 187, y: 100 }, { x: 187, y: 450 }, LOW)).toEqual({ dx: 0, dy: 0 });
  });

  it('S4-1: (d) 見えている所の高さが 96（2 × margin）以下・0 以下 → null（ずらさない。点をキャンバスの外へ動かさない）（S4-1-26）', () => {
    const p = { x: 187, y: 300 };
    expect(run(p, { x: 187, y: 371 }, { top: 0, bottom: 96, left: 0, right: 375 })).toBeNull();
    expect(run(p, null, { top: 0, bottom: 60, left: 0, right: 375 })).toBeNull();
    expect(run(p, null, { top: 0, bottom: 0, left: 0, right: 375 })).toBeNull();
    // 広いシートの上端がキャンバスより上（見えている所が負）
    expect(run(p, null, { top: 0, bottom: -8, left: 0, right: 375 })).toBeNull();
    // 幅も同じ
    expect(run(p, null, { top: 0, bottom: 350, left: 0, right: 96 })).toBeNull();
    // 97 なら枠が 1 あるので null でない
    expect(run({ x: 187, y: 48 }, null, { top: 0, bottom: 97, left: 0, right: 375 })).toEqual({ dx: 0, dy: 0 });
  });

  it('S4-1: (e) second が null（選んだ点が中心・図に中心がいない）→ 選んだ点だけで (a)(c)(d) を返す（S4-1-26）', () => {
    expect(run({ x: 187, y: 200 }, null, LOW)).toEqual({ dx: 0, dy: 0 });
    expect(run({ x: 187, y: 400 }, null, LOW)).toEqual({ dx: 0, dy: 302 - 400 });
    expect(run({ x: 10, y: 200 }, null, LOW)).toEqual({ dx: 48 - 10, dy: 0 });
    expect(run({ x: 187, y: 400 }, null, { top: 0, bottom: 90, left: 0, right: 375 })).toBeNull();
  });

  it('S4-1: 見えている所がキャンバスの途中から始まる時（top が 0 でない）も、枠は top + margin から（S4-1-26）', () => {
    const visible = { top: 100, bottom: 400, left: 0, right: 375 };
    expect(run({ x: 187, y: 120 }, null, visible)).toEqual({ dx: 0, dy: 148 - 120 });
  });

  it('S4-1: 同じ入力で同じ答え・入力を書き換えない（純関数）（S4-1-26）', () => {
    const first = { x: 187, y: 200 };
    const second = { x: 187, y: 371 };
    const visible = { ...LOW };
    const a = run(first, second, visible);
    const b = run(first, second, visible);
    expect(a).toEqual(b);
    expect(first).toEqual({ x: 187, y: 200 });
    expect(second).toEqual({ x: 187, y: 371 });
    expect(visible).toEqual(LOW);
  });
});
