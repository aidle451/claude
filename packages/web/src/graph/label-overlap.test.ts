// 名前どうしの重なりと、名前に円がかかる組を数える回帰テスト。受入条件 T1-5-08（楕円の輪と重なり順）・S1-2-40 の自動で確かめられる部分
// サイクル1 動作確認の不具合2（PC 1280×800 で2次の名前どうしが重なり、後から描かれる円に名前が隠れる）と、
// スマホ 390×844 で中心と1次の名前が重なる問題の回帰を、位置の計算だけで確かめる（描画はしない）。
// 計算の考え方は docs/design/ui/graph-style.md §4.5.1 と報告 sprint-1-C1-ui-ellipse.md §3:
//   名前の箱は 幅 W × 高さ 20 で、ノードの中心から（円の半径 ＋ 4 ＋ 10）下に中心がある。
//   2つの箱は、横の差 < 幅の平均 かつ 縦の差 < 20 の時に重なるとみなす。
//   名前の幅はふつうの見積もり 56（全角4文字）と厳しめ 62、中心の「あなた（山田 太郎）」は省かれて 100。
// 人数はシードの 山田 太郎 中心と同じ（1次7人・2次21人・3次19人）
import { describe, expect, it } from 'vitest';
import { toGraphElements } from './elements';
import { graphScale } from './scale';
import { SEED_LIKE_CENTER, seedLikeNetwork } from '../test/seed-like-network';

const LABEL_H = 20;
const CENTER_LABEL_W = 100;

type Person = { id: string; hop: number; x: number; y: number; r: number; z: number; front: boolean };

function people(width: number, height: number, degree: number): Person[] {
  // degree を全員同じにして円の大きさをそろえる（重なりの式の前提）
  const el = toGraphElements(
    seedLikeNetwork(() => degree),
    SEED_LIKE_CENTER,
    graphScale(width, height),
  );
  return el.nodes.map((n) => ({
    id: n.data.id,
    hop: n.data.hop,
    x: n.position.x,
    y: n.position.y,
    r: n.data.size / 2,
    z: (n.data as unknown as { z: number }).z,
    front: n.data.isSelf || n.data.isCenter || n.data.hop <= 1,
  }));
}

function labelBox(p: Person, w: number) {
  return { x: p.x, y: p.y + p.r + 4 + LABEL_H / 2, w: p.hop === 0 ? CENTER_LABEL_W : w };
}

/** 名前の箱どうしが重なる組（maxHop までの人の名前だけを数える） */
function overlappingLabels(ps: Person[], w: number, maxHop: number): string[] {
  const shown = ps.filter((p) => p.hop <= maxHop);
  const pairs: string[] = [];
  for (let i = 0; i < shown.length; i += 1) {
    for (let j = i + 1; j < shown.length; j += 1) {
      const a = labelBox(shown[i]!, w);
      const b = labelBox(shown[j]!, w);
      if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < LABEL_H)
        pairs.push(`${shown[i]!.id}×${shown[j]!.id}`);
    }
  }
  return pairs;
}

/**
 * 名前の箱に、その人より手前に描かれる（z が大きいか同じ）人の円がかかる組。手前の円は名前を隠す。
 * Sprint 4 の図の見直し（ユーザー決定 2026-11-02。graph-style.md §7 の「2つの帯」）で、自分・中心・1次の人は 2次・3次の人より
 * いつも手前に描く。2次・3次の名前（段6・7）は名前の間引きでどの点にもかからない所にしか出ない（§13.6。label-place.test.ts の (1)）ので、
 * 2次・3次の名前と手前の帯（自分・中心・1次）の円の組は数えない（その名前は出ないので隠れない）
 */
function labelsCoveredByFrontCircles(ps: Person[], w: number, maxHop: number): string[] {
  const found: string[] = [];
  for (const a of ps.filter((p) => p.hop <= maxHop)) {
    const box = labelBox(a, w);
    for (const b of ps) {
      if (a === b || b.z < a.z) continue;
      if (!a.front && b.front) continue;
      const cx = Math.max(box.x - box.w / 2, Math.min(b.x, box.x + box.w / 2));
      const cy = Math.max(box.y - LABEL_H / 2, Math.min(b.y, box.y + LABEL_H / 2));
      if (Math.hypot(cx - b.x, cy - b.y) < b.r) found.push(`${a.id} の名前に ${b.id} の円`);
    }
  }
  return found;
}

describe('名前の重なり（不具合2の回帰）', () => {
  for (const [label, w, h] of [
    ['PC 1280×800 の実測のキャンバス 870×458', 870, 458],
    ['PC 1280×800 の設計のキャンバス 869×465', 869, 465],
  ] as const) {
    for (const nameW of [56, 62]) {
      it(`T1-5: ${label} で全員（中心・1次・2次・3次）の名前の幅 ${nameW} の箱どうしが重ならない（T1-5-08・S1-2-40）`, () => {
        expect(overlappingLabels(people(w, h, 4), nameW, 3)).toEqual([]);
      });
    }
  }

  for (const [label, w, h] of [
    ['スマホ 390×844 のキャンバス 390×388', 390, 388],
    ['スマホ 375×812 のキャンバス 375×373', 375, 373],
    ['スマホ 320×568 のキャンバス 320×318', 320, 318],
  ] as const) {
    for (const nameW of [56, 62]) {
      it(`T1-5: ${label} で中心と1次の名前（幅 ${nameW}、中心は 100）の箱どうしが重ならない（T1-5-08・S1-2-40）`, () => {
        expect(overlappingLabels(people(w, h, 4), nameW, 1)).toEqual([]);
      });
    }
  }
});

describe('名前に手前の円がかからない（不具合2の回帰。上の人を手前に描く重なり順）', () => {
  // 円の大きさ: degree 4（ふつう）と 12 以上（最大。直径 32）
  for (const degree of [4, 12]) {
    it(`T1-5: PC 870×458（degree ${degree}）で、どの人の名前にも、その人より手前に描かれる円がかからない（T1-5-08 (4)・S1-2-40）`, () => {
      expect(labelsCoveredByFrontCircles(people(870, 458, degree), 56, 3)).toEqual([]);
    });

    it(`T1-5: スマホ 390×388（degree ${degree}）で、中心と1次の名前に手前に描かれる円がかからない（T1-5-08 (4)・S1-2-40）`, () => {
      expect(labelsCoveredByFrontCircles(people(390, 388, degree), 56, 1)).toEqual([]);
    });
  }
});
