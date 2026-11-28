// 軸にそろった長方形（箱）の重なりを数える索引（ピアグループの置き場所の計算と名前の間引きで使う。graph-style.md §4.6.2 の4・8、§13.3）。
// 候補ごとにぶつかる物すべてと比べると、大きい画面・グループが多い時に主スレッドを長く止めるので（コードレビュー C1 要修正1）、
// 箱を一定の大きさのマスに振り分け、候補の箱がかかるマスの物だけと比べる

/** 中心 (x, y)・幅 w・高さ h の箱 */
export type Box = { x: number; y: number; w: number; h: number };

/** 2つの箱が、間 clearance をあけて比べた時に重なるか（ちょうど接するのは重ならない） */
export function overlaps(a: Box, b: Box, clearance: number): boolean {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + clearance && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + clearance;
}

/** マスの一辺（グラフの座標）。点・名前の箱の大きさと同じくらいにして、1つの箱がかかるマスを数個に抑える */
const CELL = 64;
/** マスの添字を1つの数の鍵にする時のずらし幅（描ける範囲はこれより十分小さい） */
const KEY_SPAN = 1 << 20;

function cellOf(v: number): number {
  return Math.floor(v / CELL);
}

function keyOf(cx: number, cy: number): number {
  return (cx + KEY_SPAN / 2) * KEY_SPAN + (cy + KEY_SPAN / 2);
}

export class BoxIndex {
  private readonly boxes: Box[] = [];
  private readonly cells = new Map<number, number[]>();
  /** 1回の数え上げで同じ物を2回数えないための印（物の番号 → 数え上げの番号） */
  private readonly marks: number[] = [];
  private query = 0;

  /** clearance: 重なりを比べる時にあける間（物の箱を上下左右にこれだけ広げてマスに入れる） */
  constructor(private readonly clearance: number) {}

  add(box: Box): void {
    const index = this.boxes.length;
    this.boxes.push(box);
    this.marks.push(0);
    const hw = box.w / 2 + this.clearance;
    const hh = box.h / 2 + this.clearance;
    for (let cx = cellOf(box.x - hw); cx <= cellOf(box.x + hw); cx += 1) {
      for (let cy = cellOf(box.y - hh); cy <= cellOf(box.y + hh); cy += 1) {
        const key = keyOf(cx, cy);
        const list = this.cells.get(key);
        if (list) list.push(index);
        else this.cells.set(key, [index]);
      }
    }
  }

  /**
   * query の箱と重なる物のうち、accept が true を返す物が1つでもあるか（名前の間引き。graph-style.md §13.3）。
   * accept には add した順の番号を渡す。重なりの比べ方は countOverlaps と同じ
   */
  someOverlap(query: Box, accept: (index: number) => boolean): boolean {
    for (let cx = cellOf(query.x - query.w / 2); cx <= cellOf(query.x + query.w / 2); cx += 1) {
      for (let cy = cellOf(query.y - query.h / 2); cy <= cellOf(query.y + query.h / 2); cy += 1) {
        const list = this.cells.get(keyOf(cx, cy));
        if (!list) continue;
        for (const index of list) {
          // 同じ物が複数のマスに入っていても、答えは「あるか」なので数え直しを気にしなくてよい
          if (overlaps(query, this.boxes[index]!, this.clearance) && accept(index)) return true;
        }
      }
    }
    return false;
  }

  /**
   * query の箱のどれかと重なる物の数。limit を超えたら数えるのをやめる（それ以上多い候補は選ばれないため）。
   * 物はマスに広げて入れてあるので、query の箱そのものがかかるマスだけを見れば、重なる物は漏れない
   */
  countOverlaps(query: readonly Box[], limit: number): number {
    this.query += 1;
    const stamp = this.query;
    let count = 0;
    for (const q of query) {
      for (let cx = cellOf(q.x - q.w / 2); cx <= cellOf(q.x + q.w / 2); cx += 1) {
        for (let cy = cellOf(q.y - q.h / 2); cy <= cellOf(q.y + q.h / 2); cy += 1) {
          const list = this.cells.get(keyOf(cx, cy));
          if (!list) continue;
          for (const index of list) {
            if (this.marks[index] === stamp) continue;
            if (!overlaps(q, this.boxes[index]!, this.clearance)) continue;
            this.marks[index] = stamp;
            count += 1;
            if (count > limit) return count;
          }
        }
      }
    }
    return count;
  }
}
