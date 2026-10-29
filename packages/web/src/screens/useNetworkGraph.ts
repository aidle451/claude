// つながりの図の状態（中心・図の読み込み）と、図の要求の出し方（graph.md §4・§4.1・§4.2）。
// 図の応答を図に反映するのは applyNetwork の1か所だけにし、図の要求の応答と「作れたか確かめる」の応答の両方から使う
// （コードレビュー C2 提案1。片方だけ処理を足して食い違うのを防ぐ）
import type { Network } from '@scb/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../api/client';
import { fetchNetwork } from '../api/peers';
import type { Center } from '../graph/view-text';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { LOADING, type LoadState, toErrorLoad } from '../load-state';
import type { ApiGuard } from './api-guard';
import { GRAPH_CENTER_TITLE_ID, focusById } from './focus-targets';
import { type GraphState, NO_PULSE_HOLD } from './GraphPane';

export type NetworkGraph = {
  center: Center;
  graph: GraphState;
  /** 中心を変える。見出しはすぐ新しい中心にし、フォーカスを見出しへ移す（押したボタンが消えるため） */
  changeCenter: (next: Center) => void;
  /** 図の「もう一度読み込む」 */
  retryNetwork: () => void;
  /** 今の中心のまま図を静かに取り直す（作った直後・承認の直後。graph.md §4.2） */
  refreshNetwork: () => void;
  /**
   * 成立のお知らせの「見る」: 今の中心のまま図を静かに取り直し、脈打ちはその成功の後に作り直した図で始める
   * （ユーザー決定 2026-10-28。graph.md §8.3、graph-style.md §11.3）
   */
  refreshNetworkHoldingPulse: () => void;
  /** 待っている脈打ちを捨てる（取り直しの間にほかの点を選んだ。graph.md §8.3） */
  dropPulseHold: () => void;
  /**
   * 図の外で自分を中心にした network を取る（「作れたか確かめる」）。取り始める時に呼び、戻り値の関数に届いた応答を渡すと、
   * 図の中心が自分で、取り始めた後に図の要求が始まっていない時だけ、その応答で図を作り直す（graph.md §4.2 の注）
   */
  beginSelfNetwork: () => (data: Network) => void;
};

export function useNetworkGraph(guard: ApiGuard, self: Center): NetworkGraph {
  const selfId = self.id;
  const [center, setCenter] = useState<Center>(self);
  const [graph, setGraph] = useState<GraphState>({
    centerId: selfId,
    load: LOADING,
    switched: false,
    refreshing: false,
    pulseHold: NO_PULSE_HOLD,
  });
  // 要求ごとに番号を振り、最後に要求したものの応答だけを反映する（先に要求した応答が後から届いても捨てる。S1-3-26・S1-4-11）
  const networkRequests = useRequestTracker();
  // 図の要求を始めた回数。確かめの応答で図を作り直すのは、確かめの後に図の要求が始まっていない時だけ（graph.md §4.2 の注）
  const networkStartsRef = useRef(0);
  // 今の中心。静かな取り直しは利用者が操作した時点の中心ではなく、今の中心で行う（graph.md §4.2）
  const centerIdRef = useRef(selfId);
  // 応答待ちの図の要求が中心の切り替え（読み上げあり）か。静かな取り直しがその途中に始まると切り替えの要求の応答は捨てられるので、
  // 読み上げを取り直しの応答へ引き継ぐ（コードレビュー C1 提案）
  const switchPendingRef = useRef(false);
  // 脈打ちを待っている「見る」の番号（0 は待っていない）と、番号の数え上げ。
  // 取り直しの応答がこの番号の要求の時だけ、作り直した図で脈打ちを始める（graph-style.md §11.4）
  const pulseHoldRef = useRef(0);
  const pulseTokenRef = useRef(0);

  /** 届いた図（またはエラー）を図に出す。応答待ちだった切り替えの読み上げは、ここで引き継いで落とす */
  const applyNetwork = useCallback((centerId: string, load: LoadState<Network>, holdToken = 0) => {
    const switched = switchPendingRef.current;
    switchPendingRef.current = false;
    // 待っていた「見る」の取り直しが成功した時だけ脈打ちを放す。失敗（エラーの表示）では脈打たない
    const release = load.kind === 'ok' && holdToken !== 0 && holdToken === pulseHoldRef.current;
    pulseHoldRef.current = 0;
    setGraph({
      centerId,
      load,
      switched,
      refreshing: false,
      pulseHold: release ? { mode: 'release', token: holdToken } : NO_PULSE_HOLD,
    });
  }, []);

  const requestNetwork = useCallback(
    (centerId: string, switched: boolean, quiet = false, holdToken = 0) => {
      const isCurrent = networkRequests.start();
      networkStartsRef.current += 1;
      // 静かな取り直しでは読み上げ文を出さない（中心は変わっていない）。ただし切り替えの応答を待つ間に始めた取り直しは、
      // 切り替えの読み上げを引き継ぐ（取り直しが切り替えの要求を追い越して捨てるため）
      switchPendingRef.current = quiet ? switchPendingRef.current : switched;
      guard(fetchNetwork(centerId)).then(
        (data: Network) => {
          if (isCurrent()) applyNetwork(centerId, { kind: 'ok', data }, holdToken);
        },
        (err: unknown) => {
          // 401 はアプリ全体がログイン画面へ戻すので、この場所には出さない
          if (isCurrent() && !isUnauthorized(err)) applyNetwork(centerId, toErrorLoad(err));
        },
      );
    },
    [guard, networkRequests, applyNetwork],
  );

  // 最初の要求は表示した時の1回だけ出す。自分が変わった時は App が key で MainScreen ごと作り直すので
  // （中心・選択・詳細も新しい自分で始まる）、selfId はこの部品の中では変わらない。
  // 依存に requestNetwork（＝guard）を入れると、guard が作り直されただけで自分の network を要求し、
  // 見出しは別の中心のまま図だけ自分中心に戻ってしまう（コードレビュー C1）。最新の requestNetwork は ref から読む
  const requestNetworkRef = useRef(requestNetwork);
  useEffect(() => {
    requestNetworkRef.current = requestNetwork;
  }, [requestNetwork]);

  useEffect(() => {
    requestNetworkRef.current(selfId, false);
  }, [selfId]);

  // 片付けは最初の要求とは別の effect にする。同じ effect に置くと、guard の作り直しのたびに
  // 応答待ちの要求まで取り消され、読み込み中のまま止まる。画面を離れた後の応答で図を書き換えない
  useEffect(() => () => networkRequests.cancel(), [networkRequests]);

  function changeCenter(next: Center) {
    centerIdRef.current = next.id;
    setCenter(next);
    // 中心の切り替えを優先し、待っている脈打ちは捨てる（graph.md §8.3）
    pulseHoldRef.current = 0;
    setGraph({ centerId: next.id, load: LOADING, switched: true, refreshing: false, pulseHold: NO_PULSE_HOLD });
    focusById(GRAPH_CENTER_TITLE_ID);
    requestNetwork(next.id, true);
  }

  function retryNetwork() {
    pulseHoldRef.current = 0;
    setGraph((g) => ({ ...g, load: LOADING, refreshing: false, pulseHold: NO_PULSE_HOLD }));
    focusById(GRAPH_CENTER_TITLE_ID);
    requestNetwork(graph.centerId, graph.switched);
  }

  // 今の図は出したままにし、読み込み中を出さない。世代は中心の切り替えと共通に数える
  function refreshNetwork() {
    // 放した後の印は残さない（待っている印は、この取り直しの応答で捨てられる）
    setGraph((g) => ({
      ...g,
      refreshing: true,
      pulseHold: g.pulseHold.mode === 'release' ? NO_PULSE_HOLD : g.pulseHold,
    }));
    requestNetwork(centerIdRef.current, false, true);
  }

  function refreshNetworkHoldingPulse() {
    pulseTokenRef.current += 1;
    const token = pulseTokenRef.current;
    pulseHoldRef.current = token;
    setGraph((g) => ({ ...g, refreshing: true, pulseHold: { mode: 'hold', token } }));
    requestNetwork(centerIdRef.current, false, true, token);
  }

  function dropPulseHold() {
    if (pulseHoldRef.current === 0) return;
    pulseHoldRef.current = 0;
    setGraph((g) => (g.pulseHold.mode === 'hold' ? { ...g, pulseHold: NO_PULSE_HOLD } : g));
  }

  function beginSelfNetwork() {
    const startsBefore = networkStartsRef.current;
    return (data: Network) => {
      if (centerIdRef.current !== selfId || networkStartsRef.current !== startsBefore) return;
      // 先に出ていた図の要求はこの応答より古いので捨てる（切り替えの読み上げは applyNetwork が引き継ぐ）
      networkRequests.start();
      applyNetwork(selfId, { kind: 'ok', data });
    };
  }

  return {
    center,
    graph,
    changeCenter,
    retryNetwork,
    refreshNetwork,
    refreshNetworkHoldingPulse,
    dropPulseHold,
    beginSelfNetwork,
  };
}
