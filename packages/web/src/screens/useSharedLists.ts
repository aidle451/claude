// ログインの間アプリが持ち続ける一覧（peer-group.md §2.1・§4.2、search.md §2）。
// インターフェースの一覧は作る画面と探す欄の「インターフェースで絞る」、ピアの一覧は誘う相手と探す欄のサブネットで使い回す。
// 一度読めたら持ち続け、失敗した時だけ読み直す（同じ要求を重ねない）
import type { InterfaceItem, PeerSummary } from '@scb/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../api/client';
import { fetchInterfaces } from '../api/groups';
import { fetchPeers } from '../api/peers';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { LOADING, type LoadState, toErrorLoad } from '../load-state';
import type { ApiGuard } from './api-guard';

export type SharedLists = {
  catalog: LoadState<InterfaceItem[]> | null;
  /** インターフェースの一覧を読む（読めていれば読まない） */
  loadCatalog: () => void;
  /** インターフェースの一覧を読み直す（作る画面の「もう一度読み込む」） */
  reloadCatalog: () => void;
  peers: LoadState<PeerSummary[]> | null;
  /** ピアの一覧を読む（読み込み中・読めていれば読まない） */
  loadPeers: () => void;
};

export function useSharedLists(guard: ApiGuard): SharedLists {
  const [catalog, setCatalog] = useState<LoadState<InterfaceItem[]> | null>(null);
  const [peers, setPeers] = useState<LoadState<PeerSummary[]> | null>(null);
  // 守りは state ではなく ref で見る。作った直後は同じ描画の中で「開いた時の effect」と <details> の開閉の知らせから
  // 続けて呼ばれ、state はまだ null のままなので、state で見ると要求が重なる（動作確認 C1 参考4）
  const catalogKindRef = useRef<LoadState<InterfaceItem[]>['kind'] | null>(null);
  const peersKindRef = useRef<LoadState<PeerSummary[]>['kind'] | null>(null);
  // 要求ごとに番号を振り、最後に要求したものの応答だけを反映する
  const catalogRequests = useRequestTracker();
  const peersRequests = useRequestTracker();

  useEffect(
    () => () => {
      catalogRequests.cancel();
      peersRequests.cancel();
    },
    [catalogRequests, peersRequests],
  );

  const updateCatalog = useCallback((next: LoadState<InterfaceItem[]>) => {
    catalogKindRef.current = next.kind;
    setCatalog(next);
  }, []);

  const reloadCatalog = useCallback(() => {
    const isCurrent = catalogRequests.start();
    updateCatalog(LOADING);
    guard(fetchInterfaces()).then(
      (res) => {
        if (isCurrent()) updateCatalog({ kind: 'ok', data: res.interfaces });
      },
      (err: unknown) => {
        if (isCurrent() && !isUnauthorized(err)) updateCatalog(toErrorLoad(err));
      },
    );
  }, [guard, catalogRequests, updateCatalog]);

  const loadCatalog = useCallback(() => {
    const kind = catalogKindRef.current;
    if (kind === null || kind === 'error') reloadCatalog();
  }, [reloadCatalog]);

  const updatePeers = useCallback((next: LoadState<PeerSummary[]>) => {
    peersKindRef.current = next.kind;
    setPeers(next);
  }, []);

  const loadPeers = useCallback(() => {
    const kind = peersKindRef.current;
    if (kind !== null && kind !== 'error') return;
    const isCurrent = peersRequests.start();
    updatePeers(LOADING);
    guard(fetchPeers()).then(
      (res) => {
        if (isCurrent()) updatePeers({ kind: 'ok', data: res.peers });
      },
      (err: unknown) => {
        if (isCurrent() && !isUnauthorized(err)) updatePeers(toErrorLoad(err));
      },
    );
  }, [guard, peersRequests, updatePeers]);

  return { catalog, loadCatalog, reloadCatalog, peers, loadPeers };
}
