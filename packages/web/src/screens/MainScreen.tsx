// メイン画面の本文（graph.md §1）。PC は グラフ｜詳細 の2ペイン、スマホはグラフの下に詳細を縦に並べる。
// 選択・詳細・インターフェースの一覧・誘える人の一覧・お知らせの作り直しの番号をここで持ち、2つのペインへ配る。
// 図の状態は useNetworkGraph、詳細のペインの表示と読み上げは usePaneView（pane. で読む）、作るの送信と確かめは
// useGroupCreate（create. で読む）、30秒ごとの件数の取り直しは useUnreadPolling に分けた。
// 「つながる」の欄・接続の申請の一覧が詳細を作り直す・静かに取り直す口（peerConnect・groupConnect）もここで作る
import type { InterfaceItem, Me, PeerDetail, PeerGroupDetail, PeerSummary } from '@scb/shared';
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../api/client';
import { fetchInterfaces, fetchPeerGroup, inviteToGroup } from '../api/groups';
import { fetchPeerDetail, fetchPeers } from '../api/peers';
import { fetchMe } from '../api/session';
import { useIsPc } from '../hooks/useIsPc';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { useUnreadPolling } from '../hooks/useUnreadPolling';
import { LOADING, type LoadState, RETRY_HINT, isGroupNotFound, isPeerNotFound, toErrorLoad } from '../load-state';
import { createdElsewhereMessage, notCreatedElsewhereMessage } from '../peer-group/submit-result';
import type { ApiGuard } from './api-guard';
import { DetailPane, type PaneStatus } from './DetailPane';
import { focusDetailTitle } from './focus-targets';
import { GraphPane } from './GraphPane';
import { GroupCreateView } from './GroupCreateView';
import { type GroupConnectProps, GroupDetailView, groupShownMessage } from './GroupDetailView';
import type { NoticeOpenTarget } from './NoticeItem';
import { type NoticesPoll, NoticesView } from './NoticesView';
import { type DetailState, type PaneView, type Selection, emptySelectionText, paneTitle } from './pane';
import { type PeerConnectProps, PeerDetailView, peerShownMessage } from './PeerDetailView';
import { useGroupCreate } from './useGroupCreate';
import { useNetworkGraph } from './useNetworkGraph';
import { usePaneView } from './usePaneView';

export type { ApiGuard } from './api-guard';

/** ヘッダーの「お知らせ」「ピアグループを作る」から呼ぶ口（ヘッダーは App が描くため） */
export type MainControl = { openCreate: () => void; openNotices: () => void };

type Props = {
  me: Me;
  guard: ApiGuard;
  /** 未読のお知らせの件数が変わった（ヘッダーの件数の表示。notifications.md §3.3） */
  onUnreadChange?: (count: number) => void;
  controlRef?: RefObject<MainControl | null>;
};

const MISSING_PEER_HINT = 'この人は見つかりませんでした。ほかの人を選んでください。';
const MISSING_GROUP_HINT = 'このピアグループは見つかりませんでした。ほかを選んでください。';

export function MainScreen({ me, guard, onUnreadChange, controlRef }: Props) {
  const selfId = me.peer.id;
  const isPc = useIsPc();
  const {
    center,
    graph,
    changeCenter,
    retryNetwork,
    refreshNetwork,
    refreshNetworkHoldingPulse,
    dropPulseHold,
    beginSelfNetwork,
  } = useNetworkGraph(guard, {
    id: selfId,
    name: me.peer.name,
  });
  const pane = usePaneView();
  const [selected, setSelected] = useState<Selection | null>(null);
  const [detail, setDetail] = useState<DetailState | null>(null);
  // 「お知らせ」を押すたびにお知らせの表示を作り直して取り直す（表示の中の世代もそこで数え直す）
  const [noticesKey, setNoticesKey] = useState(0);
  // インターフェースの一覧・誘う相手の一覧は、ログインの間アプリの状態に置く（peer-group.md §2.1・§4.2）
  const [catalog, setCatalog] = useState<LoadState<InterfaceItem[]> | null>(null);
  const [peers, setPeers] = useState<LoadState<PeerSummary[]> | null>(null);
  // 誘う相手の一覧の今の状態（読んでいなければ null）。二重に読まない判定に使う（loadPeers）
  const peersKindRef = useRef<LoadState<PeerSummary[]>['kind'] | null>(null);
  // 要求ごとに番号を振り、最後に要求したものの応答だけを反映する（先に要求した応答が後から届いても捨てる。S1-3-26・S1-4-11）
  const detailRequests = useRequestTracker();
  const catalogRequests = useRequestTracker();
  const peersRequests = useRequestTracker();
  // 件数の表示は、件数を返す要求（一覧・既読・GET /me）のうち後から始めたものの応答だけを使う（notifications.md §7）
  const countRequests = useRequestTracker();
  // お知らせの一覧を出している時の30秒ごとの取り直しの口（notifications.md §8.5）
  const noticesPollRef = useRef<NoticesPoll | null>(null);

  const create = useGroupCreate({
    guard,
    selfId,
    onCreated: created,
    onFailed: (err, name) => {
      // 作るの表示ならその場のエラー表示だけ。ほかの表示なら読み上げで伝える（peer-group.md §2.6.1 (3)）
      if (pane.viewRef.current !== 'create') pane.announceResult(notCreatedElsewhereMessage(err, name));
    },
    beginSelfNetwork,
  });

  // useCallback の依存に入れる2つだけは取り出す（pane は描画ごとに作り直される入れ物なので、依存にすると関数が毎回替わる）
  const { clearResult, continueResult } = pane;

  /** 詳細の表示を替える。替わったら作るの結果の読み上げは、その詳細の読み上げに置き換える */
  const showDetail = useCallback(
    (next: DetailState | null) => {
      setDetail(next);
      clearResult();
    },
    [clearResult],
  );

  /**
   * 詳細が届いた。表示はその詳細に替え、作るの結果の読み上げは消さずに、その後ろへ届いた詳細の文を続ける
   * （peer-group.md §2.6.1 (4)。ピアとグループで食い違わないよう、続ける処理はこの1か所に置く）。
   * 読み込みを始めた時（loadSelection）に結果の読み上げは消してあるので、残っているのは読み込み中に入った結果だけ
   */
  const applyDetail = useCallback(
    (next: DetailState) => {
      setDetail(next);
      // 続けるのは成功の時だけ（失敗は .status の主文言と補足で読まれる）
      const shown = detailAnnounce(next, selfId);
      if (shown !== '') continueResult(shown);
    },
    [selfId, continueResult],
  );

  const requestDetail = useCallback(
    (sel: Selection) => {
      const isCurrent = detailRequests.start();
      if (sel.kind === 'peer') {
        guard(fetchPeerDetail(sel.id)).then(
          (data) => {
            if (isCurrent()) applyDetail({ kind: 'peer', id: sel.id, load: { kind: 'ok', data } });
          },
          (err: unknown) => {
            if (isCurrent() && !isUnauthorized(err)) applyDetail({ kind: 'peer', id: sel.id, load: toErrorLoad(err) });
          },
        );
        return;
      }
      guard(fetchPeerGroup(sel.id)).then(
        (data) => {
          if (isCurrent()) {
            applyDetail({ kind: 'group', id: sel.id, load: { kind: 'ok', data }, justCreated: false, at: new Date() });
          }
        },
        (err: unknown) => {
          if (isCurrent() && !isUnauthorized(err)) {
            applyDetail({ kind: 'group', id: sel.id, load: toErrorLoad(err), justCreated: false, at: new Date() });
          }
        },
      );
    },
    [guard, detailRequests, applyDetail],
  );

  // 画面を離れた後の応答で状態を書き換えない（図・作るの要求は、それぞれの hook が片付ける）
  useEffect(
    () => () => {
      detailRequests.cancel();
      catalogRequests.cancel();
      peersRequests.cancel();
      countRequests.cancel();
    },
    [catalogRequests, countRequests, detailRequests, peersRequests],
  );

  /** 選んだもの（ピア・ピアグループ）の詳細を読み込み中にして取りに行く */
  function loadSelection(sel: Selection) {
    showDetail(
      sel.kind === 'peer'
        ? { kind: 'peer', id: sel.id, load: LOADING }
        : { kind: 'group', id: sel.id, load: LOADING, justCreated: false, at: new Date() },
    );
    requestDetail(sel);
  }

  function select(kind: Selection['kind'], id: string, name: string) {
    // 今その詳細を出しているものを選び直しても取り直さない（graph.md §4）。
    // 詳細のペインが作る・お知らせの表示の時だけ、詳細の表示に戻して読み込む
    if (selected?.kind === kind && selected.id === id && pane.view === 'selection') return;
    // 成立のお知らせの「見る」の取り直しの間にほかの点を選んだら、待っている脈打ちを捨てる（graph.md §8.3）。
    // 「見る」自身は、この後で待ちを始め直す（openFromNotice）
    dropPulseHold();
    const sel = { kind, id, name };
    setSelected(sel);
    pane.setView('selection');
    pane.setPaneAnnounce('');
    loadSelection(sel);
  }

  /** ペインの中のボタン（共通の知人・メンバー・「◯◯を見る」）で選んだ。押したボタンが消えるので見出しへ移す */
  function selectFromPane(kind: Selection['kind'], id: string, name: string) {
    select(kind, id, name);
    focusDetailTitle();
  }

  /**
   * お知らせの「見る」。成立のお知らせなら、選ぶ動きに加えて今の中心のまま図を静かに取り直し、
   * 脈打ちはその成功の後に作り直した図で始める（ユーザー決定 2026-10-28。graph.md §8.3、notifications.md §8.1）
   */
  function openFromNotice(kind: Selection['kind'], target: NoticeOpenTarget) {
    selectFromPane(kind, target.id, target.name);
    if (target.redrawGraph) refreshNetworkHoldingPulse();
  }

  function retryDetail() {
    if (!selected) return;
    focusDetailTitle();
    loadSelection(selected);
  }

  /** 作る・お知らせの表示に替える。読み込み中の詳細の応答は捨てる（detail-pane.md §0） */
  function switchView(next: Exclude<PaneView, 'selection'>) {
    detailRequests.cancel();
    pane.setView(next);
    pane.setPaneAnnounce('');
    focusDetailTitle();
  }

  /** 作る・お知らせの「やめる」「閉じる」。選んでいるものの詳細を読み直して戻る */
  function backToSelection() {
    pane.setView('selection');
    pane.setPaneAnnounce('');
    if (selected) loadSelection(selected);
    else showDetail(null);
    focusDetailTitle();
  }

  function loadCatalog() {
    const isCurrent = catalogRequests.start();
    setCatalog(LOADING);
    guard(fetchInterfaces()).then(
      (res) => {
        if (isCurrent()) setCatalog({ kind: 'ok', data: res.interfaces });
      },
      (err: unknown) => {
        if (isCurrent() && !isUnauthorized(err)) setCatalog(toErrorLoad(err));
      },
    );
  }

  function openCreate() {
    switchView('create');
    // ログインの間は一度読めたら持ち続け、失敗した時だけ読み直す（peer-group.md §2.1）
    if (catalog === null || catalog.kind === 'error') loadCatalog();
  }

  function openNotices() {
    setNoticesKey((k) => k + 1);
    switchView('notifications');
  }

  function loadPeers() {
    // 守りは state ではなく ref で見る。作った直後は同じ描画の中で「開いた時の effect」と <details> の開閉の知らせから
    // 続けて呼ばれ、state はまだ null のままなので、state で見ると要求が重なる（動作確認 C1 参考4）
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
  }

  function updatePeers(next: LoadState<PeerSummary[]>) {
    peersKindRef.current = next.kind;
    setPeers(next);
  }

  /**
   * 作るのに成功した（下書きは useGroupCreate が捨てた後）。届いた時に作るの表示なら、201 の本文でそのままグループの詳細を出す
   * （GET し直さない）。ほかの表示へ移っていたら、表示・選択・フォーカスは変えず、読み上げで伝える（peer-group.md §2.6・§2.6.1 (3)）。
   * どちらも図を静かに取り直す。useGroupCreate の onCreated に渡す（宣言の巻き上げで上から参照している）
   */
  function created(group: PeerGroupDetail) {
    refreshNetwork();
    if (pane.viewRef.current !== 'create') {
      pane.announceResult(createdElsewhereMessage(group.name));
      return;
    }
    detailRequests.cancel();
    setSelected({ kind: 'group', id: group.id, name: group.name });
    pane.setView('selection');
    pane.setPaneAnnounce('');
    showDetail({ kind: 'group', id: group.id, load: { kind: 'ok', data: group }, justCreated: true, at: new Date() });
  }

  /** 件数の要求を1つ始める。戻り値の関数は、その要求がまだ最新の時だけ件数の表示を変える */
  const beginCount = useCallback(() => {
    const isCurrent = countRequests.start();
    return (count: number) => {
      if (isCurrent()) onUnreadChange?.(count);
    };
  }, [countRequests, onUnreadChange]);

  // 30秒ごとに件数を取り直す（notifications.md §8.5。FB2-4-20）
  useUnreadPolling({ guard, beginCount, pollRef: noticesPollRef });

  /** 件数を GET /me で取り直す（返事・承認の後。手元で数え直さない）。失敗しても何も出さない */
  function refreshCount() {
    const setCount = beginCount();
    guard<Me>(fetchMe()).then(
      (fresh) => setCount(fresh.unreadNotificationCount),
      () => {},
    );
  }

  /**
   * 今出している詳細を、読み込み中を出さずに取り直す（detail-pane.md §9.3）。読み上げは変えない。
   * 失敗・別のものに替わった時は null（今の詳細を残す）
   */
  function refreshPeerDetail(id: string): Promise<PeerDetail | null> {
    const isCurrent = detailRequests.start();
    return guard(fetchPeerDetail(id)).then(
      (data) => {
        if (!isCurrent()) return null;
        setDetail((d) => (d?.kind === 'peer' && d.id === id ? { ...d, load: { kind: 'ok', data } } : d));
        return data;
      },
      () => null,
    );
  }

  function refreshGroupDetail(id: string): Promise<PeerGroupDetail | null> {
    const isCurrent = detailRequests.start();
    return guard(fetchPeerGroup(id)).then(
      (data) => {
        if (!isCurrent()) return null;
        setDetail((d) => (d?.kind === 'group' && d.id === id ? { ...d, load: { kind: 'ok', data } } : d));
        return data;
      },
      () => null,
    );
  }

  /** 応答から今の詳細を作り直す（GET し直さない） */
  function patchPeerDetail(id: string, fn: (peer: PeerDetail) => PeerDetail) {
    setDetail((d) =>
      d?.kind === 'peer' && d.id === id && d.load.kind === 'ok'
        ? { ...d, load: { kind: 'ok', data: fn(d.load.data) } }
        : d,
    );
  }

  function patchGroupDetail(id: string, fn: (group: PeerGroupDetail) => PeerGroupDetail) {
    setDetail((d) =>
      d?.kind === 'group' && d.id === id && d.load.kind === 'ok'
        ? { ...d, load: { kind: 'ok', data: fn(d.load.data) } }
        : d,
    );
  }

  function peerConnect(id: string): PeerConnectProps {
    return {
      guard,
      patch: (fn) => patchPeerDetail(id, fn),
      refresh: () => refreshPeerDetail(id),
      onConnected: refreshNetwork,
      refreshCount,
    };
  }

  function groupConnect(id: string): GroupConnectProps {
    return {
      guard,
      patch: (fn) => patchGroupDetail(id, fn),
      refresh: () => refreshGroupDetail(id),
      onConnected: refreshNetwork,
      refreshCount,
      onOpenGroup: (g) => selectFromPane('group', g.id, g.name),
    };
  }

  // ヘッダー（App が描く）から呼ぶ口。毎回の描画で最新の関数に差し替える
  useEffect(() => {
    if (!controlRef) return;
    controlRef.current = { openCreate, openNotices };
  });
  useEffect(
    () => () => {
      if (controlRef) controlRef.current = null;
    },
    [controlRef],
  );

  const network = graph.load.kind === 'ok' ? graph.load.data : null;
  // 静かな取り直しの間は、図にいるかを「分からない」扱いにする（graph.md §2.4）
  const judged = network !== null && !graph.refreshing ? network : null;
  const inGraph =
    judged && detail
      ? detail.kind === 'peer'
        ? judged.nodes.some((n) => n.id === detail.id)
        : judged.groups.some((g) => g.id === detail.id)
      : null;

  return (
    <main className="main-layout">
      <GraphPane
        selfId={selfId}
        center={center}
        graph={graph}
        selected={selected}
        layout={isPc ? 'pc' : 'mobile'}
        detailShown={pane.view === 'selection'}
        onSelect={select}
        onBackToSelf={() => changeCenter({ id: selfId, name: me.peer.name })}
        onRetry={retryNetwork}
      />
      <DetailPane
        title={paneTitle(pane.view, detail)}
        titleMain={pane.view !== 'selection'}
        status={pane.view === 'selection' ? detailStatus(detail) : { state: 'idle' }}
        announce={
          pane.view === 'selection' ? (pane.resultAnnounce ?? detailAnnounce(detail, selfId)) : pane.paneAnnounce
        }
        onRetry={pane.view === 'selection' && canRetry(detail) ? retryDetail : null}
      >
        {pane.view === 'create' && (
          <GroupCreateView
            draft={create.draft}
            onDraftChange={create.setDraft}
            catalog={catalog}
            onReloadCatalog={() => {
              focusDetailTitle();
              loadCatalog();
            }}
            submitting={create.submitting}
            submitError={create.submitError}
            onSubmit={(body) => void create.submit(body)}
            onDismissSubmitError={create.dismissError}
            createdCheck={create.createdCheck}
            onCheckCreated={create.checkCreated}
            onCancel={() => {
              create.discard();
              backToSelection();
            }}
            onAnnounce={pane.setPaneAnnounce}
          />
        )}
        {pane.view === 'notifications' && (
          <NoticesView
            key={noticesKey}
            guard={guard}
            selfId={selfId}
            beginCount={beginCount}
            onConnected={refreshNetwork}
            onOpenGroup={(g) => openFromNotice('group', g)}
            onOpenPeer={(p) => openFromNotice('peer', p)}
            onClose={backToSelection}
            beginAnnounce={pane.beginPaneAnnounce}
            pollRef={noticesPollRef}
          />
        )}
        {pane.view === 'selection' && detail === null && (
          <p className="detail-pane__empty">{emptySelectionText(network !== null && network.groups.length > 0)}</p>
        )}
        {pane.view === 'selection' && detail?.kind === 'peer' && detail.load.kind === 'ok' && (
          <PeerDetailView
            key={detail.id}
            peer={detail.load.data}
            selfId={selfId}
            centerId={center.id}
            inGraph={inGraph}
            onSelectPeer={(id, name) => selectFromPane('peer', id, name)}
            onViewNetwork={(id, name) => changeCenter({ id, name })}
            onSelectGroup={(id, name) => selectFromPane('group', id, name)}
            connect={peerConnect(detail.id)}
          />
        )}
        {pane.view === 'selection' && detail?.kind === 'group' && detail.load.kind === 'ok' && (
          <GroupDetailView
            key={detail.id}
            group={detail.load.data}
            selfId={selfId}
            inGraph={inGraph}
            justCreated={detail.justCreated}
            now={detail.at}
            onSelectPeer={(id, name) => selectFromPane('peer', id, name)}
            invite={{
              peers,
              onLoadPeers: loadPeers,
              onInvite: (groupId, peerId) => guard(inviteToGroup(groupId, peerId)),
            }}
            connect={groupConnect(detail.id)}
          />
        )}
      </DetailPane>
    </main>
  );
}

/** 選んだものの詳細の読み込み・エラーの状態表示（detail-pane.md §5・peer-group.md §3.8） */
function detailStatus(detail: DetailState | null): PaneStatus {
  if (detail === null || detail.load.kind === 'ok') return { state: 'idle' };
  if (detail.load.kind === 'loading') return { state: 'checking', message: '詳細を読み込み中…' };
  const missing = detail.kind === 'peer' ? isPeerNotFound(detail.load) : isGroupNotFound(detail.load);
  const hint = missing ? (detail.kind === 'peer' ? MISSING_PEER_HINT : MISSING_GROUP_HINT) : RETRY_HINT;
  return { state: detail.load.state, message: detail.load.message, hint };
}

function canRetry(detail: DetailState | null): boolean {
  if (detail === null || detail.load.kind !== 'error') return false;
  return detail.kind === 'peer' ? !isPeerNotFound(detail.load) : !isGroupNotFound(detail.load);
}

/** 詳細を出した時の読み上げ文（成功の時だけ） */
function detailAnnounce(detail: DetailState | null, selfId: string): string {
  if (detail === null || detail.load.kind !== 'ok') return '';
  return detail.kind === 'peer'
    ? peerShownMessage(detail.load.data, selfId)
    : groupShownMessage(detail.load.data, detail.justCreated);
}
