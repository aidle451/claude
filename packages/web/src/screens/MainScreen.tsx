// メイン画面の本文（graph.md §1・§9.1、search.md §1、mobile.md）。PC は 探す・一覧｜グラフ｜詳細 の3ペイン、
// スマホは 探す・一覧・グラフ・詳細・自分 を本文に重ね、下のタブで今のタブだけを見せる（詳細はグラフの上の詳細シート。mobile.md §1.2）。
// この部品は3つのペインを並べて hook をつなぐだけにする（T4-1 の B1・T6-1）。状態は次の hook に分けた:
//   useNetworkGraph（図）・useSelectionDetail（選択と詳細）・useSearch（相手を探す）・useSharedLists（インターフェースとピアの一覧）・
//   useDetailConnect（申請・承認の成功の後の口）・usePaneView（詳細のペインの表示と読み上げ）・useGroupCreate（作る）・
//   useUnreadCount（件数の表示と30秒ごとの取り直し）・useMobileNav（スマホの下のタブ・詳細シート・フォーカス）・
//   useMainActions（きっかけごとの動き）・useMobileLayout（タブとシートからペインへ渡す見せ方）・useSearchMatch（候補の印）
// 表示の値の計算（詳細の状態表示・図にいるか）は selection-view.ts の純関数にある
import type { Me } from '@scb/shared';
import { type RefObject, useCallback, useState } from 'react';
import { inviteToGroup } from '../api/groups';
import type { GraphView } from '../graph/view-layout';
import { useIsPc } from '../hooks/useIsPc';
import type { ApiGuard } from './api-guard';
import { BottomTabs } from './BottomTabs';
import { DetailPane } from './DetailPane';
import { focusDetailTitle } from './focus-targets';
import { GraphPane } from './GraphPane';
import { GroupCreateView } from './GroupCreateView';
import { GroupDetailView } from './GroupDetailView';
import { MePane } from './MePane';
import { NoticesView } from './NoticesView';
import { type DetailState, emptySelectionText, paneTitle } from './pane';
import { PeerDetailView } from './PeerDetailView';
import { PeopleList } from './PeopleList';
import { SearchPanel } from './SearchPanel';
import { canRetry, detailAnnounce, detailStatus, inGraphOf } from './selection-view';
import { SidePane } from './SidePane';
import { useDetailConnect } from './useDetailConnect';
import { useGroupCreate } from './useGroupCreate';
import { type MainControl, useMainActions } from './useMainActions';
import { measureSheet, useMobileLayout } from './useMobileLayout';
import { useMobileNav } from './useMobileNav';
import { useNetworkGraph } from './useNetworkGraph';
import { usePaneView } from './usePaneView';
import { useSearch } from './useSearch';
import { useSearchMatch } from './useSearchMatch';
import { useSelectionDetail } from './useSelectionDetail';
import { useSharedLists } from './useSharedLists';
import { useUnreadCount } from './useUnreadCount';

export type { ApiGuard } from './api-guard';
export type { MainControl } from './useMainActions';

/** スマホの「自分」のタブのログアウト（ヘッダーのログアウトと同じ口。App が持つ） */
export type MainSession = { loggingOut: boolean; onLogout: () => void };

type Props = {
  me: Me;
  guard: ApiGuard;
  /** 未読のお知らせの件数が変わった（ヘッダーの件数の表示。notifications.md §3.3） */
  onUnreadChange?: (count: number) => void;
  controlRef?: RefObject<MainControl | null>;
  /** 未読のお知らせの件数（スマホの下のタブのバッジ。mobile.md §3.2） */
  unread?: number;
  /** スマホの「自分」のタブのログアウト（無ければ「自分」のタブのログアウトは何もしない） */
  session?: MainSession;
};

const NO_SESSION: MainSession = { loggingOut: false, onLogout: () => {} };

export function MainScreen({ me, guard, onUnreadChange, controlRef, unread = 0, session = NO_SESSION }: Props) {
  const selfId = me.peer.id;
  const isPc = useIsPc();
  const mobile = !isPc;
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
  const nav = useMobileNav(isPc, pane.view, selected !== null);
  const lists = useSharedLists(guard);
  const search = useSearch(guard);
  // 左のペインの開閉（たたむ・相手を探す・図の一覧）。「相手を探す」はスマホでも最初から開く（探す・一覧のタブは探すための画面。
  // mobile.md §6）。その後は利用者のものを保つ
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(true);
  // 図の一覧の開閉は中心ごとではなくペインの状態として1つ持つ（中心を変えても開いたままにする。graph.md §2.6）
  const [peopleOpen, setPeopleOpen] = useState(false);
  // 図の表示（同心円・ネットワーク）。画面を開いている間だけ覚え、中心の切り替え・取り直し・タブの移動では変えない。
  // ログアウト・401 ではこの画面ごと外れるので、ログインし直すと同心円から（graph.md §11.8・mobile.md §16.4）
  const [graphView, setGraphView] = useState<GraphView>('concentric');
  const { beginCount, pollRef: noticesPollRef } = useUnreadCount(guard, onUnreadChange);

  const actions = useMainActions({
    mobile,
    self: { id: selfId, name: me.peer.name },
    pane,
    details,
    nav,
    loadCatalog: lists.loadCatalog,
    changeCenter,
    refreshNetwork,
    dropPulseHold,
    controlRef,
  });
  const { selectFromGraph, selectFromSide, selectFromPane, openFromNotice, viewGraph } = actions;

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
    onCreated: actions.created,
    onFailed: actions.createFailed,
    beginSelfNetwork,
  });

  /** 作るの「やめる」。下書きを捨ててから表示を戻す（下書きは useGroupCreate が持つ） */
  function cancelCreate() {
    create.discard();
    actions.leaveCreate();
  }

  const network = graph.load.kind === 'ok' ? graph.load.data : null;
  const inGraph = inGraphOf(network, graph.refreshing, detail);
  const { match, matchCounts } = useSearchMatch(search.result, network, selfId);
  const graphPhase = graph.load.kind;
  // 図の最初の応答（成功・失敗）が届いたか。一度届いたら戻さない（サブネットの一覧を読み始める合図）
  const [graphSettled, setGraphSettled] = useState(false);
  if (!graphSettled && graphPhase !== 'loading') setGraphSettled(true);

  // スマホのタブとシート（mobile.md §3.3 の表）。PC はどれも使わない
  const tab = nav.tab;
  const { sheetShown, sheetMoved, graphSheet, onOpenDetail, detailMobile, panel } = useMobileLayout(nav, {
    mobile,
    view: pane.view,
    hasSelection: selected !== null,
  });

  return (
    <>
      <main className="main-layout" data-side={sideCollapsed && isPc ? 'collapsed' : undefined}>
        <SidePane
          layout={layout}
          collapsed={sideCollapsed}
          onCollapsedChange={setSideCollapsed}
          tabPanel={panel('search', tab === 'search')}
        >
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
            onSelect={selectFromSide}
            onViewGraph={viewGraph}
          />
          <PeopleList
            phase={graphPhase}
            nodes={network?.nodes ?? []}
            groups={network?.groups ?? []}
            center={center}
            selfId={selfId}
            selectedId={selected?.id ?? null}
            hasConnections={
              network ? network.groupConnections.length + network.groupGroupConnections.length > 0 : false
            }
            open={peopleOpen}
            onToggle={setPeopleOpen}
            showJump={isPc}
            onSelect={selectFromSide}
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
          detailShown={mobile ? sheetShown : pane.view === 'selection'}
          onSelect={selectFromGraph}
          onBackToSelf={() => changeCenter({ id: selfId, name: me.peer.name })}
          onRetry={retryNetwork}
          tabPanel={panel('graph', tab === 'graph')}
          visible={isPc || tab === 'graph'}
          sheet={graphSheet}
          measureSheet={measureSheet}
          sheetMoved={sheetMoved}
          onOpenDetail={onOpenDetail}
          view={graphView}
          onViewChange={setGraphView}
        />
        <DetailPane
          title={paneTitle(pane.view, detail)}
          titleMain={pane.view !== 'selection'}
          status={pane.view === 'selection' ? detailStatus(detail) : { state: 'idle' }}
          announce={
            pane.view === 'selection' ? (pane.resultAnnounce ?? detailAnnounce(detail, selfId)) : pane.paneAnnounce
          }
          onRetry={pane.view === 'selection' && canRetry(detail) ? actions.retryDetail : null}
          mobile={detailMobile}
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
              onCancel={cancelCreate}
              onAnnounce={pane.setPaneAnnounce}
            />
          )}
          {pane.view === 'notifications' && (
            <NoticesView
              key={actions.noticesKey}
              guard={guard}
              selfId={selfId}
              beginCount={beginCount}
              onConnected={connect.onConnected}
              onRelationChanged={connect.onRelationChanged}
              onOpenGroup={(g) => openFromNotice('group', g)}
              onOpenPeer={(p) => openFromNotice('peer', p)}
              onClose={actions.closeNotices}
              beginAnnounce={pane.beginPaneAnnounce}
              pollRef={noticesPollRef}
              onViewGraph={mobile ? viewGraph : null}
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
              onViewNetwork={actions.viewNetwork}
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
        {mobile && (
          <MePane
            name={me.peer.name}
            loggingOut={session.loggingOut}
            onShowSelf={actions.showSelf}
            onCreate={actions.openCreate}
            onLogout={session.onLogout}
            tabPanel={{ name: 'me', active: tab === 'me' && pane.view !== 'create' }}
          />
        )}
      </main>
      {mobile && <BottomTabs current={tab} unread={unread} onSelect={actions.changeTab} />}
    </>
  );
}
