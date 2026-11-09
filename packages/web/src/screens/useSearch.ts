// 「相手を探す」の状態（docs/design/ui/search.md §4・§5・§9）。
// 入力（draft）・最後に成功した条件（lastQuery）・応答待ちの条件（pendingQuery）・結果・状態・世代の番号を1か所に持つ。
// 探すたびに世代の番号を進め、最後に送った要求の応答だけを使う（S2-1-23）。「結果を消す」も番号を進めて応答待ちを捨てる
import { ERROR_CODE, type SearchResult } from '@scb/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError, isUnauthorized } from '../api/client';
import { fetchSearch } from '../api/search';
import { type ErrorLoad, toErrorLoad } from '../load-state';
import {
  EMPTY_QUERY,
  type SearchQuery,
  refreshedSummaryLine,
  sameCounts,
  summaryLine,
  toSearchParams,
} from '../search/view';
import type { ApiGuard } from './api-guard';

export type SearchPhase = 'idle' | 'loading' | 'success' | 'error';

export type SearchError = ErrorLoad & {
  /** 「もう一度探す」を出すか（400 の入力の誤りでは出さない） */
  retryable: boolean;
};

export type SearchView = {
  draft: SearchQuery;
  /** 最後に成功した条件（条件の行に出す） */
  lastQuery: SearchQuery | null;
  result: SearchResult | null;
  phase: SearchPhase;
  /** 「探しています…」を出すか（利用者の探すが応答待ちの時だけ。自動の探し直しでは出さない） */
  showLoading: boolean;
  error: SearchError | null;
  /** 件数の読み上げの文と、同じ文でも読ませるための番号 */
  summary: { text: string; seq: number };
};

export type Search = SearchView & {
  setDraft: (next: SearchQuery) => void;
  /** 利用者の「探す」（キーワードの長さの確かめは呼ぶ側） */
  submit: () => void;
  /** 「もう一度探す」（失敗した要求と同じ条件で送り直す） */
  retry: () => void;
  /** 「結果を消す」 */
  clear: () => void;
  /** 自分の操作が成功した後の探し直し（search.md §5） */
  refreshIfShown: () => void;
};

const INITIAL: SearchView = {
  draft: EMPTY_QUERY,
  lastQuery: null,
  result: null,
  phase: 'idle',
  showLoading: false,
  error: null,
  summary: { text: '', seq: 0 },
};

function toSearchError(err: unknown): SearchError {
  const retryable = !(err instanceof ApiClientError && err.code === ERROR_CODE.VALIDATION_ERROR);
  return { ...toErrorLoad(err), retryable };
}

export function useSearch(guard: ApiGuard): Search {
  const [view, setView] = useState<SearchView>(INITIAL);
  // 世代の番号。最後に送った要求の応答だけを使う
  const generation = useRef(0);
  // 応答待ちの条件と、それが利用者の探すか（自動の探し直しはこの条件で送り直す。search.md §5）
  const pending = useRef<{ query: SearchQuery; byUser: boolean } | null>(null);
  // 失敗した要求の条件（「もう一度探す」用）
  const failed = useRef<SearchQuery | null>(null);
  // 最後に成功した条件と結果（描画を待たずに読むため ref にも写す）
  const shown = useRef<{ query: SearchQuery; result: SearchResult } | null>(null);
  const draftRef = useRef<SearchQuery>(EMPTY_QUERY);

  // 画面を離れた後の応答で状態を書き換えない
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  const send = useCallback(
    (query: SearchQuery, byUser: boolean) => {
      generation.current += 1;
      const mine = generation.current;
      // 利用者の探すが応答待ちの時に自動の探し直しが来たら、利用者の探すとして扱いを引き継ぐ（「探しています…」を出したまま）
      const userWaiting = byUser || (pending.current?.byUser ?? false);
      pending.current = { query, byUser: userWaiting };
      failed.current = null;
      setView((v) => ({ ...v, phase: 'loading', showLoading: userWaiting }));
      guard(fetchSearch(toSearchParams(query))).then(
        (result) => {
          if (mine !== generation.current) return;
          const before = shown.current;
          pending.current = null;
          shown.current = { query, result };
          setView((v) => {
            // 利用者が探した時（前の結果が無い時も）は件数の文を入れ直して読ませる。
            // 自動の探し直しは件数が変わった時だけ「新しくしました」を入れる（同じなら読ませない。search.md §3.1）
            let summary = v.summary;
            if (userWaiting || before === null) summary = { text: summaryLine(result), seq: v.summary.seq + 1 };
            else if (!sameCounts(before.result, result)) {
              summary = { text: refreshedSummaryLine(result), seq: v.summary.seq + 1 };
            }
            return { ...v, lastQuery: query, result, phase: 'success', showLoading: false, error: null, summary };
          });
        },
        (err: unknown) => {
          if (mine !== generation.current || isUnauthorized(err)) return;
          pending.current = null;
          failed.current = query;
          shown.current = null;
          // 失敗では前の結果と図の強調を消す（新しい条件の結果に見えないように。search.md §4）
          setView((v) => ({
            ...v,
            result: null,
            phase: 'error',
            showLoading: false,
            error: toSearchError(err),
            summary: { text: '', seq: v.summary.seq + 1 },
          }));
        },
      );
    },
    [guard],
  );

  const setDraft = useCallback((next: SearchQuery) => {
    draftRef.current = next;
    setView((v) => ({ ...v, draft: next }));
  }, []);

  const submit = useCallback(() => send(draftRef.current, true), [send]);

  const retry = useCallback(() => {
    if (failed.current) send(failed.current, true);
  }, [send]);

  const clear = useCallback(() => {
    generation.current += 1;
    pending.current = null;
    failed.current = null;
    shown.current = null;
    setView((v) => ({
      ...v,
      result: null,
      lastQuery: null,
      phase: 'idle',
      showLoading: false,
      error: null,
      summary: { text: '', seq: v.summary.seq + 1 },
    }));
  }, []);

  const refreshIfShown = useCallback(() => {
    // 応答待ちがあればその条件（＝最後に送った条件）、無くて結果があれば最後に成功した条件で送り直す
    const query = pending.current?.query ?? shown.current?.query ?? null;
    if (query !== null) send(query, false);
  }, [send]);

  return { ...view, setDraft, submit, retry, clear, refreshIfShown };
}
