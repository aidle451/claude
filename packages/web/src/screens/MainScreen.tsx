// メイン画面の本文（graph.md §1）。PC は グラフ｜詳細 の2ペイン、スマホはグラフの下に詳細を縦に並べる。
// 中心・選択・グラフ・詳細の状態をここで持ち、2つのペインへ配る
import type { Me, Network, PeerDetail } from '@scb/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../api/client';
import { fetchNetwork, fetchPeerDetail } from '../api/peers';
import type { Center } from '../graph/view-text';
import { useIsPc } from '../hooks/useIsPc';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { LOADING, type LoadState, toErrorLoad } from '../load-state';
import { DetailPane } from './DetailPane';
import { DETAIL_TITLE_ID, GRAPH_CENTER_TITLE_ID, focusById } from './focus-targets';
import { GraphPane, type GraphState } from './GraphPane';

/** 401 をアプリ全体の「ログイン画面へ戻す」につなぐための包み（app-shell.md §7） */
export type ApiGuard = <T>(request: Promise<T>) => Promise<T>;

type Selected = { id: string; name: string };

type Props = { me: Me; guard: ApiGuard };

export function MainScreen({ me, guard }: Props) {
  const selfId = me.peer.id;
  const isPc = useIsPc();
  const [center, setCenter] = useState<Center>({ id: selfId, name: me.peer.name });
  const [graph, setGraph] = useState<GraphState>({ centerId: selfId, load: LOADING, switched: false });
  const [selected, setSelected] = useState<Selected | null>(null);
  const [detail, setDetail] = useState<LoadState<PeerDetail> | null>(null);
  // 要求ごとに番号を振り、最後に要求したものの応答だけを反映する（先に要求した応答が後から届いても捨てる。S1-3-26・S1-4-11）
  const networkRequests = useRequestTracker();
  const detailRequests = useRequestTracker();

  const requestNetwork = useCallback(
    (centerId: string, switched: boolean) => {
      const isCurrent = networkRequests.start();
      guard(fetchNetwork(centerId)).then(
        (data: Network) => {
          if (isCurrent()) setGraph({ centerId, load: { kind: 'ok', data }, switched });
        },
        (err: unknown) => {
          // 401 はアプリ全体がログイン画面へ戻すので、この場所には出さない
          if (isCurrent() && !isUnauthorized(err)) {
            setGraph({ centerId, load: toErrorLoad(err), switched });
          }
        },
      );
    },
    [guard, networkRequests],
  );

  const requestDetail = useCallback(
    (id: string) => {
      const isCurrent = detailRequests.start();
      guard(fetchPeerDetail(id)).then(
        (data) => {
          if (isCurrent()) setDetail({ kind: 'ok', data });
        },
        (err: unknown) => {
          if (isCurrent() && !isUnauthorized(err)) setDetail(toErrorLoad(err));
        },
      );
    },
    [guard, detailRequests],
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
  // 応答待ちの要求まで取り消され、読み込み中のまま止まる
  useEffect(
    () => () => {
      // 画面を離れた後の応答で状態を書き換えない
      networkRequests.cancel();
      detailRequests.cancel();
    },
    [detailRequests, networkRequests],
  );

  /** 中心を変える。見出しはすぐ新しい中心にし、フォーカスを見出しへ移す（押したボタンが消えるため） */
  function changeCenter(next: Center) {
    setCenter(next);
    setGraph({ centerId: next.id, load: LOADING, switched: true });
    focusById(GRAPH_CENTER_TITLE_ID);
    requestNetwork(next.id, true);
  }

  function retryNetwork() {
    setGraph((g) => ({ ...g, load: LOADING }));
    focusById(GRAPH_CENTER_TITLE_ID);
    requestNetwork(graph.centerId, graph.switched);
  }

  function select(id: string, name: string) {
    // 同じ人をもう一度選んでも詳細を取り直さない（graph.md §4）
    if (selected?.id === id) return;
    setSelected({ id, name });
    setDetail(LOADING);
    requestDetail(id);
  }

  function retryDetail() {
    if (!selected) return;
    setDetail(LOADING);
    focusById(DETAIL_TITLE_ID);
    requestDetail(selected.id);
  }

  const network = graph.load.kind === 'ok' ? graph.load.data : null;
  const inGraph = network && selected ? network.nodes.some((n) => n.id === selected.id) : null;

  return (
    <main className="main-layout">
      <GraphPane
        selfId={selfId}
        center={center}
        graph={graph}
        selected={selected}
        layout={isPc ? 'pc' : 'mobile'}
        onSelect={select}
        onBackToSelf={() => changeCenter({ id: selfId, name: me.peer.name })}
        onRetry={retryNetwork}
      />
      <DetailPane
        detail={detail}
        selfId={selfId}
        centerId={center.id}
        inGraph={inGraph}
        onSelect={select}
        onViewNetwork={(id, name) => changeCenter({ id, name })}
        onRetry={retryDetail}
      />
    </main>
  );
}
