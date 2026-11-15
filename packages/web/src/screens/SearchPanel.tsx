// 「相手を探す」（docs/design/ui/search.md §2〜§4・§6）。探す欄と探した結果を出す。状態は useSearch が持つ。
// PC は左のペイン、スマホは下のタブ「探す・一覧」のパネルに入る（入れ物は SidePane。mobile.md §6）
import type { InterfaceItem, Network, PeerSummary } from '@scb/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { StatusView } from '../components/StatusView';
import { type LoadState, RETRY_HINT, RETRY_LABEL } from '../load-state';
import { INTERFACES_MAX } from '../peer-group/form';
import {
  KEYWORD_MAX,
  conditionLine,
  keywordLength,
  keywordTooLongMessage,
  notInGraph,
  subnetOptions,
} from '../search/view';
import { CandidateList } from './CandidateList';
import { INTERFACE_CATEGORIES } from '../detail/labels';
import type { Search } from './useSearch';

/** 「探した結果」の見出しの id（「もう一度探す」の後のフォーカス先） */
export const SEARCH_RESULTS_TITLE_ID = 'search-results-title';

const IDLE_TEXT = '条件を入れて「探す」を押すと、ここに候補が出ます。候補は図でも黄色の輪で示します。';
const SEARCH_RETRY_HINT = 'しばらくしてから、「もう一度探す」を押してください';
const SEARCH_FIX_HINT = '条件を見直して、もう一度探してください';

type Props = {
  search: Search;
  layout: 'pc' | 'mobile';
  /** 開いているか（PC・スマホとも最初は開く。開閉は利用者のものを保つ。mobile.md §6） */
  open: boolean;
  onToggle: (open: boolean) => void;
  /** インターフェースの一覧（作る画面と同じものを使い回す） */
  catalog: LoadState<InterfaceItem[]> | null;
  onLoadCatalog: () => void;
  /** サブネットの選択肢の元（GET /peers。誘う一覧と同じものを使い回す） */
  peers: LoadState<PeerSummary[]> | null;
  onLoadPeers: () => void;
  /** 図の最初の読み込みが終わったか（サブネットの一覧は図の後に読む。図の要求を先にするため） */
  graphSettled: boolean;
  /** 今画面に出ている図（「図にいません」の判定。読み込み中・エラーは null。search.md §3.5） */
  network: Network | null;
  selectedId: string | null;
  onSelect: (kind: 'peer' | 'group', id: string, name: string) => void;
  /** スマホの結果の見出しの右の「図で見る」（つながりのタブに替える。mobile.md §6） */
  onViewGraph: () => void;
};

export function SearchPanel({
  search,
  layout,
  open,
  onToggle,
  catalog,
  onLoadCatalog,
  peers,
  onLoadPeers,
  graphSettled,
  network,
  selectedId,
  onSelect,
  onViewGraph,
}: Props) {
  const keywordRef = useRef<HTMLInputElement>(null);
  const resultsTitleRef = useRef<HTMLHeadingElement>(null);
  const [keywordError, setKeywordError] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const { draft, result } = search;

  // 開いている時にサブネットの選択肢を読む（読めていれば読まない。誘う一覧と同じ要求を使い回す）。
  // 画面を出した直後は図の要求を先にし、図の最初の応答が届いてから読む（同時に2つの要求を出さない）
  const peersKind = peers?.kind ?? null;
  useEffect(() => {
    if (open && graphSettled && peersKind === null) onLoadPeers();
  }, [open, graphSettled, peersKind, onLoadPeers]);

  // 「インターフェースで絞る」を初めて開いた時にインターフェースを読む
  const catalogKind = catalog?.kind ?? null;
  useEffect(() => {
    if (filterOpen && catalogKind === null) onLoadCatalog();
  }, [filterOpen, catalogKind, onLoadCatalog]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const length = keywordLength(draft.q);
    if (length > KEYWORD_MAX) {
      setKeywordError(keywordTooLongMessage(length));
      keywordRef.current?.focus();
      return;
    }
    search.submit();
  }

  function clear() {
    search.clear();
    keywordRef.current?.focus();
  }

  function retry() {
    resultsTitleRef.current?.focus();
    search.retry();
  }

  const picked = new Set(draft.interfaceIds);
  const full = picked.size >= INTERFACES_MAX;
  const items = catalog?.kind === 'ok' ? catalog.data : [];
  const subnets = peers?.kind === 'ok' ? subnetOptions(peers.data) : [];
  const outside = result ? notInGraph(result, network) : null;
  const summaryText =
    layout === 'mobile' && result
      ? `相手を探す（ピア ${result.peers.length}人・ピアグループ ${result.groups.length}個）`
      : '相手を探す';

  function toggleInterface(id: string, on: boolean) {
    const next = on ? [...draft.interfaceIds, id] : draft.interfaceIds.filter((x) => x !== id);
    if (next.length > INTERFACES_MAX) return;
    search.setDraft({ ...draft, interfaceIds: next });
  }

  const status = search.showLoading
    ? { state: 'checking' as const, message: '探しています…', hint: undefined }
    : search.error
      ? {
          state: search.error.state,
          message: search.error.message,
          hint: search.error.retryable ? SEARCH_RETRY_HINT : SEARCH_FIX_HINT,
        }
      : { state: 'idle' as const, message: undefined, hint: undefined };

  return (
    <section className="search" aria-labelledby="search-title">
      {/* 見出しは <summary> の外に置く（<summary> の中の見出しを見出しとして読まない組み合わせがあるため。search.md §2） */}
      <h2 id="search-title" className="visually-hidden">
        相手を探す
      </h2>
      <details className="search__details" open={open} onToggle={(e) => onToggle(e.currentTarget.open)}>
        <summary className="side-summary">{summaryText}</summary>
        <form role="search" aria-labelledby="search-title" noValidate className="search-form" onSubmit={submit}>
          <div className="search-field">
            <label htmlFor="search-q">キーワード</label>
            <input
              ref={keywordRef}
              id="search-q"
              type="search"
              className="search-input"
              aria-describedby="search-q-hint search-q-error"
              aria-invalid={keywordError !== null ? 'true' : undefined}
              value={draft.q}
              onChange={(e) => {
                setKeywordError(null);
                search.setDraft({ ...draft, q: e.target.value });
              }}
            />
            <p id="search-q-hint" className="search-hint">
              名前・所属・地域・紹介文・インターフェース、ピアグループの名前・目的から探します。空白で区切ると、すべての言葉を含むもの。
            </p>
            <p id="search-q-error" className="field-error" role="alert">
              {keywordError}
            </p>
          </div>

          <details className="search-filter" open={filterOpen} onToggle={(e) => setFilterOpen(e.currentTarget.open)}>
            <summary>インターフェースで絞る{picked.size > 0 ? `（${picked.size}個を選んでいます）` : ''}</summary>
            <fieldset className="interface-picker">
              <legend>インターフェース（どれか1つ以上を持つ相手）</legend>
              <StatusView
                state={catalog?.kind === 'error' ? catalog.state : catalog?.kind === 'loading' ? 'checking' : 'idle'}
                message={catalog?.kind === 'error' ? catalog.message : 'インターフェースを読み込み中…'}
                hint={catalog?.kind === 'error' ? RETRY_HINT : undefined}
              />
              {catalog?.kind === 'error' && (
                <button type="button" className="button-retry" onClick={onLoadCatalog}>
                  {RETRY_LABEL}
                </button>
              )}
              {catalog?.kind === 'ok' && items.length === 0 && (
                <p className="search-hint">インターフェースがありません。</p>
              )}
              {INTERFACE_CATEGORIES.map(({ category, label }) => {
                const list = items.filter((i) => i.category === category);
                if (list.length === 0) return null;
                return (
                  <fieldset key={category} className="interface-picker__group">
                    <legend data-category={category}>{label}</legend>
                    <div className="interface-picker__options">
                      {list.map((i) => {
                        const checked = picked.has(i.id);
                        return (
                          <label key={i.id} className="interface-option" data-category={category}>
                            <input
                              type="checkbox"
                              value={i.id}
                              checked={checked}
                              // 10個を選んだら、選んでいないものは選べなくする（作る画面と同じ）
                              disabled={!checked && full}
                              onChange={(e) => toggleInterface(i.id, e.target.checked)}
                            />{' '}
                            {i.name}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
              <p className="search-hint">
                どれか1つ以上を持つ相手を探します。
                {full
                  ? `${INTERFACES_MAX}個まで選べます。ほかを選ぶには、選んだものを外してください。`
                  : `${INTERFACES_MAX}個まで選べます。`}
              </p>
            </fieldset>
          </details>

          <div className="search-field">
            <label htmlFor="search-subnet">サブネット</label>
            <select
              id="search-subnet"
              className="search-input"
              value={draft.subnet}
              onChange={(e) => search.setDraft({ ...draft, subnet: e.target.value })}
            >
              <option value="">すべて</option>
              {subnets.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            {peers?.kind === 'loading' && <p className="search-hint">サブネットの一覧を読み込み中…</p>}
            {peers?.kind === 'error' && (
              <>
                <p className="search-hint">サブネットの一覧を読み込めませんでした。</p>
                <button type="button" className="button-retry" onClick={onLoadPeers}>
                  {RETRY_LABEL}
                </button>
              </>
            )}
          </div>

          {/* 送信中も押せる（押すと新しい条件で送り直し、最後の応答だけを使う。search.md §4） */}
          <button type="submit" className="button-main search-submit">
            探す
          </button>
          <p className="search-hint">何も入れずに探すと、まだつながっていない全員を、似ている順に出します。</p>
        </form>

        <div className="search-results" aria-busy={search.phase === 'loading' && result !== null ? 'true' : undefined}>
          <div className="search-results__head">
            <h3 id={SEARCH_RESULTS_TITLE_ID} ref={resultsTitleRef} tabIndex={-1} className="search-results__title">
              探した結果
            </h3>
            {result && (
              <div className="search-results__actions">
                {layout === 'mobile' && (
                  <button type="button" className="button-sub search-jump" onClick={onViewGraph}>
                    図で見る
                  </button>
                )}
                <button type="button" className="button-sub" onClick={clear}>
                  結果を消す
                </button>
              </div>
            )}
          </div>
          <StatusView state={status.state} message={status.message} hint={status.hint} />
          {search.error?.retryable === true && !search.showLoading && (
            <button type="button" className="button-retry" onClick={retry}>
              もう一度探す
            </button>
          )}
          {result === null && search.phase === 'idle' && <p className="search-hint">{IDLE_TEXT}</p>}
          {result && search.lastQuery && <p className="search-condition">{conditionLine(search.lastQuery)}</p>}
          {/* 読み上げ領域は置き続け、同じ文でも読ませる時は中の要素を入れ替える（search.md §3.1） */}
          <p className="search-summary" role="status">
            {search.summary.text !== '' && <span key={search.summary.seq}>{search.summary.text}</span>}
          </p>
          {result && search.lastQuery && (
            <CandidateList
              result={result}
              subnet={search.lastQuery.subnet}
              outside={outside}
              selectedId={selectedId}
              showJump={layout === 'pc'}
              onSelect={onSelect}
            />
          )}
        </div>
      </details>
    </section>
  );
}
