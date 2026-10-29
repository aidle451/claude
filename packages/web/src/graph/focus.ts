// 注目の線（graph-style.md §11、graph.md §8.6）。中心か選んだ点に着く線を濃く太くし、ほかの線を控えめにする。
// 注目かどうかはクラスで付ける（要素の data は変えない。S1-2-21・PG-6-20 のまま）
import type { Core } from 'cytoscape';

export const FOCUS_EDGE_CLASS = 'is-focus-edge';
export const DIM_EDGE_CLASS = 'is-dim-edge';
export const PULSE_CLASS = 'is-pulse';

/** 注目の点（§11.1）。選んだ点が図にいればその点、それ以外は図の中心。図が無ければ null */
export function focusTarget(args: {
  selectedId: string | null;
  selectedInGraph: boolean;
  centerId: string | null;
}): string | null {
  if (args.centerId === null) return null;
  if (args.selectedId !== null && args.selectedInGraph) return args.selectedId;
  return args.centerId;
}

/** 注目の線・控えめの線の印を付け直す（§11.4）。注目の点が無ければどの線にも付けない（もとの色のまま） */
export function applyFocus(cy: Core, focusId: string | null): void {
  cy.batch(() => {
    const edges = cy.edges();
    edges.removeClass(`${FOCUS_EDGE_CLASS} ${DIM_EDGE_CLASS} ${PULSE_CLASS}`);
    if (focusId === null) return;
    const node = cy.getElementById(focusId);
    if (node.empty() || !node.isNode() || node.hasClass('ring-guide')) return;
    const focus = node.connectedEdges();
    focus.addClass(FOCUS_EDGE_CLASS);
    edges.difference(focus).addClass(DIM_EDGE_CLASS);
  });
}

export type PulseTimer = {
  set: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clear: (handle: ReturnType<typeof setTimeout>) => void;
};

/**
 * 注目の線を count 回だけ脈打たせる（§11.3）。cycleMs の半分ごとに is-pulse を付け外しする。
 * 戻り値で途中で止める（止めるとすぐ外す）。動きを減らす設定では何もしない
 */
export function startFocusPulse(
  cy: Core,
  options: { reducedMotion: boolean; cycleMs: number; count: number },
  timer: PulseTimer,
): () => void {
  if (options.reducedMotion || options.count <= 0) return () => {};
  const half = options.cycleMs / 2;
  let handle: ReturnType<typeof setTimeout> | null = null;
  let step = 0;
  let stopped = false;
  // 付け外しは今の注目の線に対して行う（脈打つ途中で印を付け直した時も、新しい注目の線に合わせる）
  const tick = () => {
    handle = null;
    if (stopped || cy.destroyed()) return;
    step += 1;
    const peak = step % 2 === 1;
    if (peak) cy.edges(`.${FOCUS_EDGE_CLASS}`).addClass(PULSE_CLASS);
    else cy.edges().removeClass(PULSE_CLASS);
    if (step < options.count * 2) handle = timer.set(tick, half);
  };
  handle = timer.set(tick, half);
  return () => {
    stopped = true;
    if (handle !== null) timer.clear(handle);
    handle = null;
    if (!cy.destroyed()) cy.edges().removeClass(PULSE_CLASS);
  };
}

/** 動きを減らすか（§11.3）。matchMedia が無い環境は「動きを減らす」として扱う（テストが時計に左右されない） */
export function prefersReducedMotion(win: { matchMedia?: (query: string) => { matches: boolean } }): boolean {
  if (typeof win.matchMedia !== 'function') return true;
  return win.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 選択中の行の後ろに出す説明（graph.md §8.6）。図にいない点を選んでいる時は足さない（空文字）。
 * focusKind・focusName・isSelf は注目の点（選んでいなければ図の中心）のもの
 */
export function focusHint(args: {
  focusKind: 'peer' | 'group' | null;
  focusName: string;
  isSelf: boolean;
  selected: boolean;
  selectedInGraph: boolean;
  groupDegree: number | null;
}): string {
  if (args.focusKind === null) return '';
  if (!args.selected) {
    return args.isSelf ? '濃い線は、あなたのつながりです' : `濃い線は、${args.focusName}さんのつながりです`;
  }
  if (!args.selectedInGraph) return '';
  if (args.focusKind === 'group') return `接続 ${args.groupDegree ?? 0}。濃い線がそのつながりです`;
  return '濃い線がそのつながりです';
}

/**
 * 成立のお知らせの「見る」で、同じ注目の点の時に注目の線の id の組が増えたか（graph-style.md §11.3・§11.4・§11.6。
 * ユーザー決定 2026-10-29）。新しい線が1本でもあれば、ほかの線が減っていても「増えた」とみなす
 */
export function focusEdgesGrew(before: ReadonlySet<string>, after: ReadonlySet<string>): boolean {
  for (const id of after) {
    if (!before.has(id)) return true;
  }
  return false;
}
