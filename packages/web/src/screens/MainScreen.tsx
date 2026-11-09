// メイン画面の本文（graph.md §1・§9.1、search.md §1）。PC は 探す・一覧｜グラフ｜詳細 の3ペイン、
// スマホは 探す・一覧 → グラフ → 詳細 の順に縦に並べる。
// この部品は3つのペインを並べて hook をつなぐだけにする（T4-1 の B1）。状態は次の hook に分けた:
//   useNetworkGraph（図）・useSelectionDetail（選択と詳細）・useSearch（相手を探す）・useSharedLists（インターフェースとピアの一覧）・
//   useDetailConnect（申請・承認の成功の後の口）・usePaneView（詳細のペインの表示と読み上げ）・useGroupCreate（作る）・
//   useUnreadPolling（30秒ごとの件数）
import type { Me, PeerGroupDetail } from '@scb/shared';
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { inviteToGroup } from '../api/groups';
import { useIsPc } from '../hooks/useIsPc';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { useUnreadPolling } from '../hooks/useUnreadPolling';
import { RETRY_HINT, isGroupNotFound, isPeerNotFound } from '../load-state';
import { createdElsewhereMessage, notCreatedElsewhereMessage } from '../peer-group/submit-result';
import { matchCountsIn } from '../search/view';
import type { ApiGuard } from './api-guard';
import { DetailPane, type PaneStatus } from './DetailPane';
import { focusDetailTitle } from './focus-targets';
import { type MatchSets, NO_MATCH } from './GraphCanvas';
import { GraphPane } from './GraphPane';
import { GroupCreateView } from './GroupCreateView';
import { GroupDetailView, groupShownMessage } from './GroupDetailView';
import type { NoticeOpenTarget } from './NoticeItem';
import { type NoticesPoll, NoticesView } from './NoticesView';
import { type DetailState, type PaneView, type Selection, emptySelectionText, paneTitle } from './pane';
import { PeerDetailView, peerShownMessage } from './PeerDetailView';
import { PeopleList } from './PeopleList';
import { SearchPanel } from './SearchPanel';
import { SidePane } from './SidePane';
import { useDetailConnect } from './useDetailConnect';
import { useGroupCreate } from './useGroupCreate';
import { useNetworkGraph } from './useNetworkGraph';
import { usePaneView } from './usePaneView';
import { useSearch } from './useSearch';
import { useSelectionDetail } from './useSelectionDetail';
import { useSharedLists } from './useSharedLists';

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
  const layout = isPc ? 'pc' : 'mobile';
  const { center, graph, changeCenter, retryNetwork, refreshNetwork, dropPulseHold, beginSelfNetwork } =
    useNetworkGraph(guard, { id: selfId, name: me.peer.name });
  const pane = usePaneView();
  // useCallback の依存に入れる2つだけは取り出す（pane は描画ごとに作り直される入れ物なので、依存にすると関数が毎回替わる）
  const { clearResult, continueResult } = pane;
  const details = useSelectionDetail(guard, {
    onShow: clearResult,
    // 届いた詳細の文は作るの結果の読み上げの後ろへ続ける（成功の時だけ。peer-group.md §2.6.1 (4)）
    onArrive: useCallback(
      (next: DetailState) => {
        const shown = detailAnnounce(next, selfId);
        if (shown !== '') continueResult(shown);
      },
      [selfId, continueResult],
    ),
  });
  const { selected, detail } = details;
  const lists = useSharedLists(guard);
  const search = useSearch(guard);
  // 「お知らせ」を押すたびにお知らせの表示を作り直して取り直す（表示の中の世代もそこで数え直す）
  const [noticesKey, setNoticesKey] = useState(0);
  // 左のペインの開閉（たたむ・相手を探す・図の一覧）。最初の開閉は画面を出した時の配置で決め、その後は利用者のものを保つ
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(isPc);
  // 図の一覧の開閉は中心ごとではなくペインの状態として1つ持つ（中心を変えても開いたままにする。graph.md §2.6）
  const [peopleOpen, setPeopleOpen] = useState(false);
  // 件数の表示は、件数を返す要求（一覧・既読・GET /me）のうち後から始めたものの応答だけを使う（notifications.md §7）
  const countRequests = useRequestTracker();
  // お知らせの一覧を出している時の30秒ごとの取り直しの口（notifications.md §8.5）
  const noticesPollRef = useRef<NoticesPoll | null>(null);

  useEffect(() => () => countRequests.cancel(), [countRequests]);

  /** 件数の要求を1つ始める。戻り値の関数は、その要求がまだ最新の時だけ件数の表示を変える */
  const beginCount = useCallback(() => {
    const isCurrent = countRequests.start();
    return (count: number) => {
      if (isCurrent()) onUnreadChange?.(count);
    };
  }, [countRequests, onUnreadChange]);

  // 30秒ごとに件数を取り直す（notifications.md §8.5。FB2-4-20）
  useUnreadPolling({ guard, beginCount, pollRef: noticesPollRef });

  const connect = useDetailConnect({
    guard,
    detail: details,
    beginCount,
    refreshNetwork,
    refreshSearch: search.refreshIfShown,
    onOpenGroup: (g) => selectFromPane('group', g.id, g.name),
  });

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

  function select(kind: Selection['kind'], id: string, name: string) {
    // 今その詳細を出しているものを選び直しても取り直さない（graph.md §4）。
    // 詳細のペインが作る・お知らせの表示の時だけ、詳細の表示に戻して読み込む
    if (selected?.kind === kind && selected.id === id && pane.view === 'selection') return;
    // 取り直しの間にほかの点を選んだら、待っている脈打ちを捨てる（graph.md §8.3）。
    // 「見る」自身は、この後で待ちを始め直す（openFromNotice）
    dropPulseHold();
    const sel = { kind, id, name };
    details.setSelected(sel);
    pane.setView('selection');
    pane.setPaneAnnounce('');
    details.loadSelection(sel);
  }

  /** ペインの中のボタン（共通の知人・メンバー・「◯◯を見る」）で選んだ。押したボタンが消えるので見出しへ移す */
  function selectFromPane(kind: Selection['kind'], id: string, name: string) {
    select(kind, id, name);
    focusDetailTitle();
  }

  /**
   * お知らせの「見る」。成立のお知らせなら、選ぶ動きに加えて今の中心のまま図を静かに取り直し、
   * 脈打ちはその成功の後に作り直した図で決める（graph.md §8.3、graph-style.md §15.1）
   */
  function openFromNotice(kind: Selection['kind'], target: NoticeOpenTarget) {
    selectFromPane(kind, target.id, target.name);
    if (target.redrawGraph) refreshNetwork();
  }

  function retryDetail() {
    if (!selected) return;
    focusDetailTitle();
    details.loadSelection(selected);
  }

  /** 作る・お知らせの表示に替える。読み込み中の詳細の応答は捨てる（detail-pane.md §0） */
  function switchView(next: Exclude<PaneView, 'selection'>) {
    details.cancelDetail();
    pane.setView(next);
    pane.setPaneAnnounce('');
    focusDetailTitle();
  }

  /** 作る・お知らせの「やめる」「閉じる」。選んでいるものの詳細を読み直して戻る */
  function backToSelection() {
    pane.setView('selection');
    pane.setPaneAnnounce('');
    if (selected) details.loadSelection(selected);
    else details.showDetail(null);
    focusDetailTitle();
  }

  function openCreate() {
    switchView('create');
    // ログインの間は一度読めたら持ち続け、失敗した時だけ読み直す（peer-group.md §2.1）
    lists.loadCatalog();
  }

  function openNotices() {
    setNoticesKey((k) => k + 1);
    switchView('notifications');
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
    details.cancelDetail();
    details.setSelected({ kind: 'group', id: group.id, name: group.name });
    pane.setView('selection');
    pane.setPaneAnnounce('');
    details.showDetail({
      kind: 'group',
      id: group.id,
      load: { kind: 'ok', data: group },
      justCreated: true,
      at: new Date(),
    });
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

  // 探した候補（graph-style.md §12.3）。自分は除く（S2-2-24）。結果が替わった時だけ作り直し、図の印を付け直す
  const result = search.result;
  const match: MatchSets = useMemo(() => {
    if (result === null) return NO_MATCH;
    const peers = result.peers.map((p) => p.id).filter((id) => id !== selfId);
    const groups = result.groups.map((g) => g.id);
    return { peerIds: new Set(peers), groupIds: new Set(groups), order: [...peers, ...groups] };
  }, [result, selfId]);
  const matchCounts = result !== null && network !== null ? matchCountsIn(result, network, selfId) : null;
  const graphPhase = graph.load.kind;
  // 図の最初の応答（成功・失敗）が届いたか。一度届いたら戻さない（サブネットの一覧を読み始める合図）
  const [graphSettled, setGraphSettled] = useState(false);
  if (!graphSettled && graphPhase !== 'loading') setGraphSettled(true);

  return (
    <main className="main-layout" data-side={sideCollapsed && isPc ? 'collapsed' : undefined}>
      <SidePane layout={layout} collapsed={sideCollapsed} onCollapsedChange={setSideCollapsed}>
        <SearchPanel
          search={search}
          layout={layout}
          open={searchOpen}
          onToggle={setSearchOpen}
          catalog={lists.catalog}
          onLoadCatalog={lists.loadCatalog}
          peers={lists.peers}
          onLoadPeers={lists.loadPeers}
          graphSettled={graphSettled}
          network={network}
          selectedId={selected?.id ?? null}
          onSelect={select}
        />
        <PeopleList
          phase={graphPhase}
          nodes={network?.nodes ?? []}
          groups={network?.groups ?? []}
          center={center}
          selfId={selfId}
          selectedId={selected?.id ?? null}
          hasConnections={network ? network.groupConnections.length + network.groupGroupConnections.length > 0 : false}
          open={peopleOpen}
          onToggle={setPeopleOpen}
          onSelect={select}
        />
      </SidePane>
      <GraphPane
        selfId={selfId}
        center={center}
        graph={graph}
        selected={selected}
        layout={layout}
        match={match}
        matchCounts={matchCounts}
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
            catalog={lists.catalog}
            onReloadCatalog={() => {
              focusDetailTitle();
              lists.reloadCatalog();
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
            onConnected={connect.onConnected}
            onRelationChanged={connect.onRelationChanged}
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
            connect={connect.peerConnect(detail.id)}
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
              peers: lists.peers,
              onLoadPeers: lists.loadPeers,
              onInvite: (groupId, peerId) => guard(inviteToGroup(groupId, peerId)),
            }}
            connect={connect.groupConnect(detail.id)}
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
