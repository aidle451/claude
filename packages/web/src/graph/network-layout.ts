// ネットワーク表示の配置（docs/design/ui/graph-style.md §18.2。ADR 0013・network.md §13.3）。
// 似ている度（主）と線（弱く足す）で引き合い、すべての組が押し合う力の配置を、決まった回数だけ計算する純関数。
// 同じ応答なら、どの環境・どの並びでも同じ位置になるように（テストと E2E を揺らさない。network.md §13.3 の 5）:
// - 乱数・時刻を使わず、最初の位置は id のハッシュから作る（ほかの点の有無・並びに左右されない）
// - 点は id の文字列の順にそろえてから計算し、足し算の順も固定する
// - 演算は四則と Math.sqrt だけ（sin・cos・exp・pow・hypot はブラウザ・Node の版で最後の桁が違いうる）
// 数の値はすべて GRAPH_TOKENS（正は tokens.css。§18.8）から読む。このファイルに値を直書きしない（S2-3-87）
import type { Network } from '@scb/shared';
import { interfaceKeys, similarity } from '@scb/shared';
import { groupSize, nodeSize } from './size';
import { GRAPH_TOKENS } from './tokens';

export type NetPoint = { x: number; y: number };

/**
 * 手順 6 のほどきの比べ方の誤差の許し（§18.2 の手順 6）。動かした後の距離は浮動小数の丸めで g(i, j) より 1e-14 ほど
 * 小さくなることがあり、許しなしで比べると同じ組を毎回動かし続けて終わらない。見た目に効かない値なのでトークンにしない
 */
export const NET_GAP_TOLERANCE = 1e-9;

/** ほどく関数に渡す点（id の順に並べる） */
export type SeparatePoint = { id: string; x: number; y: number; isCenter: boolean };

/** 計算の中で持つ点 */
type LayoutPoint = SeparatePoint & {
  /** g(i, j) の b（本体を囲む円の直径。縮尺 1） */
  body: number;
  interfaces: ReadonlySet<string>;
};

/** id の文字列の順（localeCompare は言語の設定で順が変わるので使わない） */
function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** id の文字列の UTF-16 の単位を順に入れた 32 bit の FNV-1a のハッシュ（整数の演算だけ） */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 固定の種の擬似乱数 mulberry32（api のシードの作り方 createRandom と同じ形。0 以上 1 未満） */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 組ごとの最小の間隔 g(i, j) = max(G, V × (b_i + b_j) ÷ 2 × N_MIN ÷ S_MIN)（§18.2 の手順 6）。
 * 縦の縮尺がいちばん小さいキャンバスでも、合わせ方（§18.3）の f が 1 ÷ V まで下がっても、画面で本体が重ならない間隔
 */
function pairGap(a: LayoutPoint, b: LayoutPoint): number {
  const t = GRAPH_TOKENS;
  return Math.max(t.netMinGap, (((t.netOverflowMax * (a.body + b.body)) / 2) * t.nodeScaleMin) / t.scaleMin);
}

/**
 * 近すぎる2点をほどく（§18.2 の手順 6）。points は id の順に並べた点の列で、その場で書き換えて返す。
 * gaps は2つの点（points の要素）の間隔 g(i, j) を返す関数。組 (i, j) を id の順に見て、g(i, j) − 許し より近ければ
 * 足りない量だけ δ = p_i − p_j の向きに離す（片方が中心ならもう一方だけ、どちらも中心でなければ半分ずつ）。
 * 動かしたらすぐ位置を書き換え、次の組はその位置で見る。1回の中で1組も動かなければ終わる
 */
export function separateOverlaps<P extends SeparatePoint>(points: P[], gaps: (a: P, b: P) => number): P[] {
  const eps = GRAPH_TOKENS.netEpsilon;
  for (let pass = 0; pass < GRAPH_TOKENS.netSeparatePasses; pass += 1) {
    let moved = false;
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        const a = points[i]!;
        const b = points[j]!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d = Math.sqrt(dx * dx + dy * dy);
        const need = gaps(a, b);
        if (d >= need - NET_GAP_TOLERANCE) continue;
        if (d < eps) {
          // 重なった2点は id の小さい方が左へずれる向き（手順 4 と同じ決まり）
          dx = a.id < b.id ? -eps : eps;
          dy = 0;
          d = eps;
        }
        // 動かす量は足りない分のまま（許しの分を足さない。S2-3-19 の「g(i, j) だけ動く」）
        const s = need - d;
        const ux = dx / d;
        const uy = dy / d;
        if (a.isCenter) {
          b.x -= ux * s;
          b.y -= uy * s;
        } else if (b.isCenter) {
          a.x += ux * s;
          a.y += uy * s;
        } else {
          a.x += (ux * s) / 2;
          a.y += (uy * s) / 2;
          b.x -= (ux * s) / 2;
          b.y -= (uy * s) / 2;
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
  return points;
}

/** 応答の点（ピアとピアグループ）を id の順に並べる（手順 1） */
function collectPoints(network: Network): LayoutPoint[] {
  const people = network.nodes.map((n) => {
    const isCenter = n.id === network.center;
    return {
      id: n.id,
      x: 0,
      y: 0,
      isCenter,
      // 多さが数でない時は 0 とみなす（1点の NaN が距離の計算を通じて全点の位置に広がらないように。groupSize と同じ扱い）
      body: nodeSize(Number.isFinite(n.degree) ? n.degree : 0, isCenter, 1),
      interfaces: interfaceKeys(n.interfaces),
    };
  });
  // グループの b は四角の対角線（四角を囲む円の直径）。角が斜めに向き合っても本体が重ならない（§18.2 の手順 6）
  const groups = network.groups.map((g) => ({
    id: g.id,
    x: 0,
    y: 0,
    isCenter: false,
    body: groupSize(g.degree, 1) * Math.SQRT2,
    interfaces: interfaceKeys(g.interfaces),
  }));
  return [...people, ...groups].sort(byId);
}

/** 組ごとの引き合う強さ w = α × 似ている度 + β × 線の有無（手順 2）。表は P × P の対称な行列 */
function attractions(network: Network, points: readonly LayoutPoint[]): Float64Array {
  const count = points.length;
  const index = new Map(points.map((p, i) => [p.id, i]));
  // 線は向きの無い組として数える（source・target の向きに頼らない。同じ組に2本あっても 1）
  const linked = new Set<number>();
  const link = (u: string, v: string) => {
    const a = index.get(u);
    const b = index.get(v);
    if (a === undefined || b === undefined || a === b) return;
    linked.add(Math.min(a, b) * count + Math.max(a, b));
  };
  for (const e of network.edges) link(e.source, e.target);
  for (const m of network.memberships) link(m.group, m.peer);
  for (const c of network.groupConnections) link(c.group, c.peer);
  for (const c of network.groupGroupConnections) link(c.source, c.target);
  const { netAttract: alpha, netEdge: beta } = GRAPH_TOKENS;
  const w = new Float64Array(count * count);
  for (let i = 0; i < count; i += 1) {
    for (let j = i + 1; j < count; j += 1) {
      const value =
        alpha * similarity(points[i]!.interfaces, points[j]!.interfaces) + beta * (linked.has(i * count + j) ? 1 : 0);
      w[i * count + j] = value;
      w[j * count + i] = value;
    }
  }
  return w;
}

/** 最初の位置（手順 3）。中心は (0, 0)、ほかは id のハッシュを種にした値で、中心から上下左右に S までの正方形の中 */
function placeInitial(points: LayoutPoint[]): void {
  const spread = GRAPH_TOKENS.netInitSpread;
  for (const p of points) {
    if (p.isCenter) continue;
    const random = mulberry32(fnv1a(p.id));
    const r1 = random();
    const r2 = random();
    p.x = (2 * r1 - 1) * spread;
    p.y = (2 * r2 - 1) * spread;
  }
}

/**
 * 力の計算を決まった回数くり返す（手順 4）。すべての点の変位を出してから、まとめて動かす。
 * 点 i が受ける力は、ほかの点 j を id の順（j の小さい順）に「押し合い → 引き合い」の順で足す。
 * 組 (i, j) の力は (j, i) の力の符号を変えただけ（差・積・商は符号について対称で、丸めも同じ）なので、組は i < j の
 * 1回だけ計算し、i には足し、j には引く。外の i も小さい順に回すので、どの点でも足す順は前と同じ j の小さい順のままになり、
 * 結果は1ビットも変わらない（Sprint 7 T7-2。計算を半分にして、中心を替えた時の作り直しを短くする）
 */
function relax(points: LayoutPoint[], w: Float64Array): void {
  const t = GRAPH_TOKENS;
  const count = points.length;
  const rounds = t.netIterations;
  const eps = t.netEpsilon;
  const l2 = t.netLength * t.netLength;
  // 位置は型付きの配列に写して計算し、最後に点へ戻す（中で点の位置を読むのはこの関数だけ）
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    xs[i] = points[i]!.x;
    ys[i] = points[i]!.y;
  }
  const sxs = new Float64Array(count);
  const sys = new Float64Array(count);
  for (let k = 0; k < rounds; k += 1) {
    // 動ける量の上限は回数だけで決まる（時間・収束の判定を使わない）
    const limit = (t.netStep * (rounds - k)) / rounds;
    sxs.fill(0);
    sys.fill(0);
    for (let i = 0; i < count; i += 1) {
      const ax = xs[i]!;
      const ay = ys[i]!;
      const row = i * count;
      for (let j = i + 1; j < count; j += 1) {
        let dx = ax - xs[j]!;
        let dy = ay - ys[j]!;
        let d2 = dx * dx + dy * dy;
        if (Math.sqrt(d2) < eps) {
          dx = points[i]!.id < points[j]!.id ? -eps : eps;
          dy = 0;
          d2 = eps * eps;
        }
        // 押し合い（大きさ L² ÷ d）と引き合い（大きさ w × d）。j の側は向きが逆なので、足す・引くを入れ替える
        const rx = (dx * l2) / d2;
        const ry = (dy * l2) / d2;
        sxs[i] += rx;
        sys[i] += ry;
        sxs[j] -= rx;
        sys[j] -= ry;
        const pull = w[row + j]!;
        if (pull !== 0) {
          const px = dx * pull;
          const py = dy * pull;
          sxs[i] -= px;
          sys[i] -= py;
          sxs[j] += px;
          sys[j] += py;
        }
      }
    }
    for (let i = 0; i < count; i += 1) {
      if (points[i]!.isCenter) continue;
      // 真ん中へ弱く引く（どことも似ていない・つながっていない点が遠くへ飛ばないように）
      let sx = sxs[i]! - xs[i]! * t.netGravity;
      let sy = sys[i]! - ys[i]! * t.netGravity;
      const m = Math.sqrt(sx * sx + sy * sy);
      if (m > limit) {
        sx = (sx * limit) / m;
        sy = (sy * limit) / m;
      }
      sxs[i] = sx;
      sys[i] = sy;
    }
    for (let i = 0; i < count; i += 1) {
      if (points[i]!.isCenter) continue;
      xs[i] += sxs[i]!;
      ys[i] += sys[i]!;
    }
  }
  for (let i = 0; i < count; i += 1) {
    points[i]!.x = xs[i]!;
    points[i]!.y = ys[i]!;
  }
}

/**
 * 縮める（手順 5）。いちばん遠い点を 3周目の半径にそろえる。ただし点の少ない図は、遠さの下限を S にして
 * 端まで広げない（似ている度の高い相手が図の端に1つだけ置かれ、凡例の「似ている人ほど近く」と合わなくならないように）
 */
function shrink(points: LayoutPoint[]): void {
  let r = 0;
  for (const p of points) r = Math.max(r, Math.sqrt(p.x * p.x + p.y * p.y));
  if (r <= 0) return;
  const f = GRAPH_TOKENS.ring3 / Math.max(r, GRAPH_TOKENS.netInitSpread);
  for (const p of points) {
    p.x *= f;
    p.y *= f;
  }
}

/**
 * ネットワーク表示の各点（ピアとピアグループ）の位置（抽象の単位。キャンバスの画素ではない）。
 * 引数は応答だけ（キャンバスの大きさ・自分・選択・候補を受け取らない。S2-3-05）。応答は書き換えない。中心は (0, 0)
 */
export function networkPositions(network: Network): Map<string, NetPoint> {
  const points = collectPoints(network);
  const w = attractions(network, points);
  placeInitial(points);
  relax(points, w);
  shrink(points);
  separateOverlaps(points, pairGap);
  return new Map(points.map((p) => [p.id, { x: p.x, y: p.y }]));
}
