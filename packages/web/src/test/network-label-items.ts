// ネットワーク表示（Sprint 6。S2-3）の名前の間引きの入力と結果を、シードを写した応答からテストの側で作る道具。
// 配置は networkPositions、キャンバスへの合わせ方は graph-style.md §18.3 の式（test/network-geometry.ts の fitToCanvas）、
// 名前の間引きは本番の toLabelItems・placeLabels（§18.6: §13 の決まりをそのまま使い、グループの labelRoom はすべて false）。
// 単体（network-labels.test.ts の S2-3-17・S2-3-88）と画面（App.graph-view-seed.test.tsx の S2-3-17 (3)(6)）で同じ入力を使う
// （テスト設計レビュー C1 要修正1）
import type { Network } from '@scb/shared';
import { selfLabel } from '../graph/elements';
import { type LabelPlacementArgs, toLabelItems } from '../graph/labels';
import { type LabelItem, type LabelSide, placeLabels } from '../graph/label-place';
import { networkPositions } from '../graph/network-layout';
import { groupSize, nodeSize } from '../graph/size';
import { type Fitted, fitToCanvas } from './network-geometry';
import { SEED_NETWORK, SEED_YAMADA_ID } from './seed-network-response';

/** 山田 太郎 でログインし、山田 太郎 が中心・選択なし・候補なし */
export const SEED_NO_MATCH: LabelPlacementArgs = {
  selectedId: null,
  selfId: SEED_YAMADA_ID,
  centerId: SEED_YAMADA_ID,
  peerMatch: new Set(),
  groupMatch: new Set(),
  matchOrder: [],
};

/**
 * シードのネットワーク表示の名前の間引きの入力（§18.6: 人は nodeSize、グループは groupSize・labelRoom false）。
 * order を渡すと、人とグループをその id の順に並べる（画面の点の順。多さが同じ点の順の決め方を画面と同じにするため）。
 * 渡さない時は応答の順
 */
export function seedNetworkLabelItems(fit: Fitted, args: LabelPlacementArgs, order?: readonly string[]): LabelItem[] {
  const net = SEED_NETWORK;
  const rank = new Map((order ?? []).map((id, i) => [id, i] as const));
  const byOrder = <T extends { id: string }>(list: readonly T[]): T[] =>
    order === undefined ? [...list] : [...list].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9));
  const persons = byOrder(net.nodes).map((n) => {
    const p = fit.pos.get(n.id)!;
    return {
      id: n.id,
      x: p.x,
      y: p.y,
      size: nodeSize(n.degree, n.id === net.center, fit.scale.node),
      label: n.id === args.selfId ? selfLabel(n.name) : n.name,
      hop: n.hop,
      degree: n.degree,
    };
  });
  const groups = byOrder(net.groups).map((g) => {
    const p = fit.pos.get(g.id)!;
    return {
      id: g.id,
      x: p.x,
      y: p.y,
      size: groupSize(g.degree, fit.scale.node),
      label: g.name,
      degree: g.degree,
      labelRoom: false,
    };
  });
  return toLabelItems(persons, groups, args);
}

/** シードのネットワーク表示の配置をキャンバスに合わせたもの（入力の応答は書き換えない） */
export function seedNetworkFit(width: number, height: number): Fitted {
  return fitToCanvas(networkPositions(JSON.parse(JSON.stringify(SEED_NETWORK)) as Network), width, height);
}

/** シードのネットワーク表示の最初の表示（拡大率は viewportFor）での名前の出し方（id → below・above・hidden） */
export function seedNetworkLabelSides(
  width: number,
  height: number,
  args: LabelPlacementArgs = SEED_NO_MATCH,
  order?: readonly string[],
): Map<string, LabelSide> {
  const fit = seedNetworkFit(width, height);
  return placeLabels(seedNetworkLabelItems(fit, args, order), fit.zoom);
}
