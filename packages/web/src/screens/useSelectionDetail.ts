// 選んでいるもの（ピア・ピアグループ）とその詳細の状態（detail-pane.md §8・§9.3、peer-group.md §3）。
// 選択は図・図の一覧・探した結果・詳細で同じ1つの状態で持つ。詳細の読み込み・静かな取り直し・応答からの作り直しをここにまとめた
// （T4-1 の B1。MainScreen を分けた）
import type { PeerDetail, PeerGroupDetail } from '@scb/shared';
import { useCallback, useEffect, useState } from 'react';
import { isUnauthorized } from '../api/client';
import { fetchPeerGroup } from '../api/groups';
import { fetchPeerDetail } from '../api/peers';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { LOADING, toErrorLoad } from '../load-state';
import type { ApiGuard } from './api-guard';
import type { DetailState, Selection } from './pane';

export type SelectionDetail = {
  selected: Selection | null;
  setSelected: (next: Selection | null) => void;
  detail: DetailState | null;
  /** 詳細の表示を替える（作るの結果の読み上げは onShow で消す） */
  showDetail: (next: DetailState | null) => void;
  /** 選んだものの詳細を読み込み中にして取りに行く */
  loadSelection: (sel: Selection) => void;
  /** 読み込み中の詳細の応答を捨てる（作る・お知らせの表示に替えた時） */
  cancelDetail: () => void;
  /** 今出している詳細を、読み込み中を出さずに取り直す。失敗・別のものに替わった時は null */
  refreshPeerDetail: (id: string) => Promise<PeerDetail | null>;
  refreshGroupDetail: (id: string) => Promise<PeerGroupDetail | null>;
  /** 応答から今の詳細を作り直す（GET し直さない） */
  patchPeerDetail: (id: string, fn: (peer: PeerDetail) => PeerDetail) => void;
  patchGroupDetail: (id: string, fn: (group: PeerGroupDetail) => PeerGroupDetail) => void;
};

type Options = {
  /** 詳細の表示を替えた（作るの結果の読み上げを消す） */
  onShow: () => void;
  /** 詳細が届いた（作るの結果の読み上げの後ろに、届いた詳細の文を続ける） */
  onArrive: (next: DetailState) => void;
};

export function useSelectionDetail(guard: ApiGuard, { onShow, onArrive }: Options): SelectionDetail {
  const [selected, setSelected] = useState<Selection | null>(null);
  const [detail, setDetail] = useState<DetailState | null>(null);
  // 要求ごとに番号を振り、最後に要求したものの応答だけを反映する（先に要求した応答が後から届いても捨てる。S1-3-26・S1-4-11）
  const detailRequests = useRequestTracker();

  useEffect(() => () => detailRequests.cancel(), [detailRequests]);

  const showDetail = useCallback(
    (next: DetailState | null) => {
      setDetail(next);
      onShow();
    },
    [onShow],
  );

  const arrive = useCallback(
    (next: DetailState) => {
      setDetail(next);
      onArrive(next);
    },
    [onArrive],
  );

  const requestDetail = useCallback(
    (sel: Selection) => {
      const isCurrent = detailRequests.start();
      if (sel.kind === 'peer') {
        guard(fetchPeerDetail(sel.id)).then(
          (data) => {
            if (isCurrent()) arrive({ kind: 'peer', id: sel.id, load: { kind: 'ok', data } });
          },
          (err: unknown) => {
            if (isCurrent() && !isUnauthorized(err)) arrive({ kind: 'peer', id: sel.id, load: toErrorLoad(err) });
          },
        );
        return;
      }
      guard(fetchPeerGroup(sel.id)).then(
        (data) => {
          if (isCurrent()) {
            arrive({ kind: 'group', id: sel.id, load: { kind: 'ok', data }, justCreated: false, at: new Date() });
          }
        },
        (err: unknown) => {
          if (isCurrent() && !isUnauthorized(err)) {
            arrive({ kind: 'group', id: sel.id, load: toErrorLoad(err), justCreated: false, at: new Date() });
          }
        },
      );
    },
    [guard, detailRequests, arrive],
  );

  const loadSelection = useCallback(
    (sel: Selection) => {
      showDetail(
        sel.kind === 'peer'
          ? { kind: 'peer', id: sel.id, load: LOADING }
          : { kind: 'group', id: sel.id, load: LOADING, justCreated: false, at: new Date() },
      );
      requestDetail(sel);
    },
    [showDetail, requestDetail],
  );

  const cancelDetail = useCallback(() => detailRequests.cancel(), [detailRequests]);

  const refreshPeerDetail = useCallback(
    (id: string): Promise<PeerDetail | null> => {
      const isCurrent = detailRequests.start();
      return guard(fetchPeerDetail(id)).then(
        (data) => {
          if (!isCurrent()) return null;
          setDetail((d) => (d?.kind === 'peer' && d.id === id ? { ...d, load: { kind: 'ok', data } } : d));
          return data;
        },
        () => null,
      );
    },
    [guard, detailRequests],
  );

  const refreshGroupDetail = useCallback(
    (id: string): Promise<PeerGroupDetail | null> => {
      const isCurrent = detailRequests.start();
      return guard(fetchPeerGroup(id)).then(
        (data) => {
          if (!isCurrent()) return null;
          setDetail((d) => (d?.kind === 'group' && d.id === id ? { ...d, load: { kind: 'ok', data } } : d));
          return data;
        },
        () => null,
      );
    },
    [guard, detailRequests],
  );

  const patchPeerDetail = useCallback((id: string, fn: (peer: PeerDetail) => PeerDetail) => {
    setDetail((d) =>
      d?.kind === 'peer' && d.id === id && d.load.kind === 'ok'
        ? { ...d, load: { kind: 'ok', data: fn(d.load.data) } }
        : d,
    );
  }, []);

  const patchGroupDetail = useCallback((id: string, fn: (group: PeerGroupDetail) => PeerGroupDetail) => {
    setDetail((d) =>
      d?.kind === 'group' && d.id === id && d.load.kind === 'ok'
        ? { ...d, load: { kind: 'ok', data: fn(d.load.data) } }
        : d,
    );
  }, []);

  return {
    selected,
    setSelected,
    detail,
    showDetail,
    loadSelection,
    cancelDetail,
    refreshPeerDetail,
    refreshGroupDetail,
    patchPeerDetail,
    patchGroupDetail,
  };
}
