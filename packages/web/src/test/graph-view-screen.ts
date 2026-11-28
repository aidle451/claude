// 図の表示の切り替え（Sprint 6。S2-3）の画面のテストの共通の操作と固定の応答
// 画面仕様: docs/design/ui/graph.md §11（切り替えの部品: .graph-stage の中の role="radiogroup"「図の表示」と、ラジオ「同心円」「ネットワーク」）、
// graph-style.md §18（ネットワーク表示の配置・合わせ方・z）、mobile.md §16
import type { Network } from '@scb/shared';
import { fireEvent, waitFor, within } from '@testing-library/react';
import type cytoscape from 'cytoscape';
import { expect } from 'vitest';
import { networkPositions } from '../graph/network-layout';
import { latestCy } from './cy-registry';
import { GROUP_ID, ID, NETWORK_SATO, NETWORK_SELF_GROUPS } from './fixtures';
import { type XY, fitToCanvas } from './network-geometry';
import { graphPane } from './screen';

export type ViewName = '同心円' | 'ネットワーク';

/** キャンバスの台（.graph-stage） */
export function graphStage(): HTMLElement {
  const el = graphPane().querySelector<HTMLElement>('.graph-stage');
  if (!el) throw new Error('.graph-stage がありません');
  return el;
}

/** 図の表示の切り替え（role="radiogroup"、名前「図の表示」。graph.md §11.2） */
export function viewSwitch(): HTMLElement {
  return within(graphStage()).getByRole('radiogroup', { name: '図の表示' });
}

export function viewRadio(name: ViewName): HTMLInputElement {
  return within(viewSwitch()).getByRole('radio', { name }) as HTMLInputElement;
}

/** ラジオを押して表示を選ぶ（ブラウザでは label を押すのと同じ。jsdom では input の click で checked と change が起きる） */
export function chooseView(name: ViewName) {
  fireEvent.click(viewRadio(name));
}

export function currentView(): ViewName | null {
  if (viewRadio('同心円').checked) return '同心円';
  if (viewRadio('ネットワーク').checked) return 'ネットワーク';
  return null;
}

/** 輪の目安の数（Cytoscape.js の中の .ring-guide） */
export function ringGuideCount(cy: cytoscape.Core = latestCy()): number {
  return cy.nodes('.ring-guide').length;
}

/** 輪の目安を除いた点の位置（id → position()） */
export function positionsOfCy(cy: cytoscape.Core = latestCy()): Map<string, XY> {
  const out = new Map<string, XY>();
  cy.nodes()
    .filter((n) => !n.hasClass('ring-guide'))
    .forEach((n) => {
      const p = n.position();
      out.set(n.id(), { x: p.x, y: p.y });
    });
  return out;
}

/**
 * 図の点の位置が、配置の関数の出力をキャンバスに合わせたもの（graph-style.md §18.3 の式）と誤差 1e-9 で合う時の差の一覧（空なら合う）。
 * width・height はキャンバスの大きさ（jsdom で差し替えない時は 0・0）
 */
export function networkLayoutMismatch(net: Network, width: number, height: number, cy = latestCy()): string[] {
  const fit = fitToCanvas(networkPositions(JSON.parse(JSON.stringify(net)) as Network), width, height);
  const now = positionsOfCy(cy);
  const out: string[] = [];
  if (now.size !== fit.pos.size) out.push(`点の数 ${now.size} ≠ ${fit.pos.size}`);
  for (const [id, want] of fit.pos) {
    const got = now.get(id);
    if (!got || Math.abs(got.x - want.x) > 1e-9 || Math.abs(got.y - want.y) > 1e-9)
      out.push(`${id}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
  }
  return out;
}

/** ネットワーク表示の位置になるまで待つ */
export async function waitForNetworkLayout(net: Network, width: number, height: number) {
  await waitFor(() => expect(networkLayoutMismatch(net, width, height)).toEqual([]));
}

const thought = (name: string) => ({ category: 'thought' as const, name });
const skill = (name: string) => ({ category: 'skill' as const, name });
const activity = (name: string) => ({ category: 'activity' as const, name });

/** 画面のテスト用の人のインターフェース（同心円とネットワークで位置がはっきり違うように、似ている度に差を付けた） */
export const VIEW_INTERFACES: Record<string, { category: 'thought' | 'skill' | 'activity'; name: string }[]> = {
  [ID.self]: [thought('地域を元気にしたい'), skill('データ分析'), activity('防災訓練')],
  [ID.suzuki]: [thought('地域を元気にしたい'), skill('データ分析')],
  [ID.tanaka]: [thought('子どもの夢を応援したい'), activity('子ども食堂')],
  [ID.sato]: [thought('地域を元気にしたい'), skill('データ分析'), activity('子ども食堂')],
  [ID.takahashi]: [thought('子どもの夢を応援したい'), activity('子ども食堂'), skill('写真撮影')],
  [ID.kimura]: [skill('Web制作')],
};

function withInterfaces<T extends { nodes: { id: string }[] }>(net: T): T {
  return { ...net, nodes: net.nodes.map((n) => ({ ...n, interfaces: VIEW_INTERFACES[n.id] ?? [] })) };
}

/** 自分が中心・ピアグループ2個（NETWORK_SELF_GROUPS にインターフェースを付けたもの） */
export const NET_VIEW = withInterfaces(NETWORK_SELF_GROUPS) as unknown as Network;

/** 佐藤 花子が中心（NETWORK_SATO にインターフェースを付けたもの。S2-3-26） */
export const NET_VIEW_SATO = withInterfaces(NETWORK_SATO) as unknown as Network;

/** 自分の操作の後の取り直しの応答（NET_VIEW に自分と佐藤 花子の線を足し、佐藤 花子を 1次にしたもの。S2-3-27） */
export const NET_VIEW_AFTER = (() => {
  const [source, target] = [ID.self, ID.sato].sort() as [string, string];
  return {
    ...NET_VIEW,
    nodes: NET_VIEW.nodes.map((n) =>
      n.id === ID.sato ? { ...n, hop: 1, degree: n.degree + 1 } : n.id === ID.self ? { ...n, degree: n.degree + 1 } : n,
    ),
    edges: [...NET_VIEW.edges, { source, target, strength: 2 / 3 }],
  } as Network;
})();

export { GROUP_ID, ID };
