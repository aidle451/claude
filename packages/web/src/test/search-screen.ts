// Sprint 4「相手を探す」の画面のテストの共通の部品（画面仕様 docs/design/ui/search.md、graph.md §9、graph-style.md §12）。
// 応答の形は spec/openapi.yaml 0.5.0 の SearchResult・SearchPeerCandidate・SearchGroupCandidate（@scb/shared の生成物）。
// 値は画面の動きを確かめるための作り物で、API の計算と一致している必要はない
import type { components } from '@scb/shared';
import { act, fireEvent, waitFor, within } from '@testing-library/react';
import { expect } from 'vitest';
import { type Call, type FakeApi, queryOf } from './fake-api';
import {
  GROUP_ID,
  GROUP_NAME,
  type GroupKey,
  ID,
  NAME,
  REQUEST_AT,
  THIS_YEAR_JST,
  type Who,
  summary,
} from './fixtures';
import { text } from './screen';

export type SearchResultBody = components['schemas']['SearchResult'];
export type SearchPeerCandidateBody = components['schemas']['SearchPeerCandidate'];
export type SearchGroupCandidateBody = components['schemas']['SearchGroupCandidate'];

/** 探すの要求（クエリを除いたパス。fake-api の onPath・callsOfPath のキー） */
export const SEARCH = 'GET /api/v1/search';

/** ピアの候補（SearchPeerCandidate） */
export function peerCandidate(
  who: Who,
  args: { similarity: number; hop: 2 | 3 | null; pending?: 'outgoing' | 'incoming' | null },
): SearchPeerCandidateBody {
  const s = summary(who);
  return {
    ...s,
    similarity: args.similarity,
    hop: args.hop,
    pendingRequest:
      args.pending === undefined || args.pending === null
        ? null
        : {
            id: `ffffffff-2000-4000-8000-${who === 'kimura' ? '000000000006' : '000000000004'}`,
            direction: args.pending,
            message: '',
            createdAt: REQUEST_AT,
          },
  } as SearchPeerCandidateBody;
}

/** ピアグループの候補（SearchGroupCandidate） */
export function groupCandidate(
  key: GroupKey,
  args: {
    similarity: number;
    memberCount: number;
    purpose?: string;
    pendingRequest?: { direction: 'outgoing' | 'incoming'; stage: 'from' | 'to' } | null;
    invitedBy?: Who | null;
  },
): SearchGroupCandidateBody {
  return {
    id: GROUP_ID[key],
    name: GROUP_NAME[key],
    purpose: args.purpose ?? `${GROUP_NAME[key]}の目的です。\n二行目の目的です。`,
    memberCount: args.memberCount,
    similarity: args.similarity,
    pendingRequest: args.pendingRequest
      ? {
          id: 'ffffffff-3000-4000-8000-000000000001',
          direction: args.pendingRequest.direction,
          stage: args.pendingRequest.stage,
          message: '',
          createdAt: REQUEST_AT,
        }
      : null,
    pendingInvitation: args.invitedBy
      ? {
          id: 'eeeeeeee-1000-4000-8000-000000000001',
          from: summary(args.invitedBy),
          to: summary('self'),
          createdAt: `${THIS_YEAR_JST}-10-26T23:00:00.000Z`,
        }
      : null,
  } as SearchGroupCandidateBody;
}

export function searchResult(
  peers: SearchPeerCandidateBody[],
  groups: SearchGroupCandidateBody[],
  totals: { peerTotal?: number; groupTotal?: number } = {},
): SearchResultBody {
  return {
    peers,
    peerTotal: totals.peerTotal ?? peers.length,
    groups,
    groupTotal: totals.groupTotal ?? groups.length,
  };
}

/**
 * ふつうの結果: ピア3人（佐藤 花子: 2次・50%・申請中、木村 五郎: 図にいない・33%・申請が届いています、高橋 四郎: 3次・0%）、
 * ピアグループ2個（子どもの居場所づくり: 図にいる・25%・4人・誘われています、まちの実証実験ラボ: 図にいない・0%・3人・あなたへの申請を相談中）。
 * 自分の図（NETWORK_SELF_GROUPS）には佐藤 花子・高橋 四郎・子どもの居場所づくりがいる
 */
export const RESULT_A: SearchResultBody = searchResult(
  [
    peerCandidate('sato', { similarity: 0.5, hop: 2, pending: 'outgoing' }),
    peerCandidate('kimura', { similarity: 1 / 3, hop: null, pending: 'incoming' }),
    peerCandidate('takahashi', { similarity: 0, hop: 3 }),
  ],
  [
    groupCandidate('kodomo', { similarity: 0.25, memberCount: 4, invitedBy: 'sato' }),
    groupCandidate('lab', { similarity: 0, memberCount: 3, pendingRequest: { direction: 'incoming', stage: 'from' } }),
  ],
);

/** 別の条件の結果: ピアは高橋 四郎だけ、ピアグループは無し */
export const RESULT_B: SearchResultBody = searchResult([peerCandidate('takahashi', { similarity: 0, hop: 3 })], []);

/** 0件の結果 */
export const RESULT_EMPTY: SearchResultBody = searchResult([], []);

/** 探すの要求のクエリ */
export function searchQuery(call: Call): { q: string[]; interfaceId: string[]; subnet: string[]; keys: string[] } {
  const p = queryOf(call);
  return {
    q: p.getAll('q'),
    interfaceId: p.getAll('interfaceId'),
    subnet: p.getAll('subnet'),
    keys: [...new Set([...p.keys()])].sort(),
  };
}

export function searchCalls(api: FakeApi): Call[] {
  return api.callsOfPath(SEARCH);
}

// ---- 画面の部品（search.md §2〜§4） ----

/** 左のペイン（PC）／縦に並ぶ探す・一覧の入れ物（search.md §1） */
export function sidePane(): HTMLElement {
  const el = document.querySelector<HTMLElement>('.side-pane');
  if (!el) throw new Error('.side-pane（探す・一覧）がありません');
  return el;
}

/** 「相手を探す」と図の一覧の入れ物（たたむと hidden。search.md §1.4） */
export function sideBody(): HTMLElement {
  const el = document.getElementById('side-body');
  if (!el) throw new Error('#side-body がありません');
  return el;
}

/** 「相手を探す」の <details>（見出し #search-title の直後。search.md §2） */
export function searchDetails(): HTMLDetailsElement {
  const form = searchForm();
  const d = form.closest('details');
  if (!d) throw new Error('探す欄を入れた <details> がありません');
  return d as HTMLDetailsElement;
}

/** 探すのフォーム（form[role=search]） */
export function searchForm(): HTMLFormElement {
  const el = document.querySelector<HTMLFormElement>('form[role="search"]');
  if (!el) throw new Error('form[role="search"]（探す欄）がありません');
  return el;
}

export function keywordInput(): HTMLInputElement {
  const el = document.getElementById('search-q') as HTMLInputElement | null;
  if (!el) throw new Error('#search-q（キーワード）がありません');
  return el;
}

export function subnetSelect(): HTMLSelectElement {
  const el = document.getElementById('search-subnet') as HTMLSelectElement | null;
  if (!el) throw new Error('#search-subnet（サブネット）がありません');
  return el;
}

/** 「探す」の主ボタン */
export function searchButton(): HTMLButtonElement {
  return within(searchForm()).getByRole('button', { name: '探す' }) as HTMLButtonElement;
}

/** 「相手を探す」を開く（スマホは最初は閉じている） */
export function openSearch() {
  const d = searchDetails();
  if (!d.open) {
    const sum = d.querySelector('summary');
    if (sum) fireEvent.click(sum);
    if (!d.open) {
      act(() => {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      });
    }
  }
}

/** 「インターフェースで絞る」を開く */
export function openInterfaceFilter(): HTMLDetailsElement {
  const form = searchForm();
  const d = [...form.querySelectorAll('details')].find((x) =>
    text(x.querySelector('summary')).startsWith('インターフェースで絞る'),
  );
  if (!d) throw new Error('「インターフェースで絞る」の <details> がありません');
  if (!d.open) {
    const sum = d.querySelector('summary');
    if (sum) fireEvent.click(sum);
    if (!d.open) {
      act(() => {
        d.open = true;
        d.dispatchEvent(new Event('toggle'));
      });
    }
  }
  return d;
}

export function setKeyword(value: string) {
  fireEvent.change(keywordInput(), { target: { value } });
}

/** キーワードを入れて「探す」を押す（送るのはフォームの送信） */
export function submitSearch(keyword?: string) {
  if (keyword !== undefined) setKeyword(keyword);
  fireEvent.click(searchButton());
}

/** 「探した結果」の見出し */
export function resultsTitle(): HTMLElement | null {
  return document.getElementById('search-results-title');
}

/** 結果の中のピアの行のボタン */
export function peerRows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('button.candidate-option[data-kind="peer"]')];
}

/** 結果の中のピアグループの行のボタン */
export function groupRows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('button.candidate-option[data-kind="group"]')];
}

export function peerRow(who: Who): HTMLElement {
  const row = peerRows().find((b) => text(b).startsWith(NAME[who]));
  if (!row) throw new Error(`ピアの行「${NAME[who]}」がありません`);
  return row;
}

export function groupRow(key: GroupKey): HTMLElement {
  const row = groupRows().find((b) => text(b).startsWith(GROUP_NAME[key]));
  if (!row) throw new Error(`ピアグループの行「${GROUP_NAME[key]}」がありません`);
  return row;
}

/** 行の <li>（「詳細へ移動」・「図にいません」が行のボタンの外にあってもよいように、行の li 全体の文字を読む） */
export function rowItem(row: HTMLElement): HTMLElement {
  return (row.closest('li') as HTMLElement | null) ?? row;
}

/** 件数の文（.search-summary[role=status]） */
export function summaryText(): string {
  return text(document.querySelector('.search-summary'));
}

/** 条件の行（.search-condition） */
export function conditionText(): string {
  return text(document.querySelector('.search-condition'));
}

/** 左のペインの中の文字（#side-body。たたんで hidden でも読む） */
export function sideText(): string {
  return text(document.getElementById('side-body') ?? document.querySelector('.side-pane'));
}

/** 探す欄のエラー（キーワードの欄の下の role=alert） */
export function keywordAlertText(): string {
  return [...searchForm().querySelectorAll('[role="alert"]')].map((el) => text(el)).join(' / ');
}

/** 結果が出るまで待つ（件数の文に「見つかりました」か「でした」が入る） */
export async function waitForResults() {
  await waitFor(() => expect(summaryText()).toMatch(/見つかりました|でした|新しくしました/));
}

/** 候補の印を持つ点の id（人とグループ。graph-style.md §12） */
export function matchIds(cy: {
  nodes: (sel?: string) => { map: (f: (n: { id: () => string }) => string) => string[] };
}) {
  return cy
    .nodes('.match')
    .map((n) => n.id())
    .sort();
}

export { ID, NAME };
