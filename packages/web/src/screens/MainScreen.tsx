// メイン画面の本文（graph.md §1・§9.1、search.md §1、mobile.md）。PC は 探す・一覧｜グラフ｜詳細 の3ペイン、
// スマホは 探す・一覧・グラフ・詳細・自分 を本文に重ね、下のタブで今のタブだけを見せる（詳細はグラフの上の詳細シート。mobile.md §1.2）。
// この部品は3つのペインを並べて hook をつなぐだけにする（T4-1 の B1）。状態は次の hook に分けた:
//   useNetworkGraph（図）・useSelectionDetail（選択と詳細）・useSearch（相手を探す）・useSharedLists（インターフェースとピアの一覧）・
//   useDetailConnect（申請・承認の成功の後の口）・usePaneView（詳細のペインの表示と読み上げ）・useGroupCreate（作る）・
//   useUnreadPolling（30秒ごとの件数）・useMobileNav（スマホの下のタブ・詳細シート・フォーカス）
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
import { BottomTabs } from './BottomTabs';
import { type DetailMobile, DetailPane, type PaneStatus } from './DetailPane';
import { focusDetailTitle } from './focus-targets';
import { type MatchSets, NO_MATCH } from './GraphCanvas';
import { GraphPane } from './GraphPane';
import { GroupCreateView } from './GroupCreateView';
import { GroupDetailView, groupShownMessage } from './GroupDetailView';
import { MePane } from './MePane';
import { type MobileTab, type TabPanel } from './mobile-nav';
import type { NoticeOpenTarget } from './NoticeItem';
import { type NoticesPoll, NoticesView } from './NoticesView';
import { type DetailState, type PaneView, type Selection, emptySelectionText, paneTitle } from './pane';
import { PeerDetailView, peerShownMessage } from './PeerDetailView';
import { PeopleList } from './PeopleList';
import { SearchPanel } from './SearchPanel';
import { SidePane } from './SidePane';
import { useDetailConnect } from './useDetailConnect';
import { useGroupCreate } from './useGroupCreate';
import { tabHeadingTarget, useMobileNav } from './useMobileNav';
import { useSheetMoved } from './useSheetMoved';
import { useNetworkGraph } from './useNetworkGraph';
import { usePaneView } from './usePaneView';
import { useSearch } from './useSearch';
import { useSelectionDetail } from './useSelectionDetail';
import { useSharedLists } from './useSharedLists';

export type { ApiGuard } from './api-guard';

/** ヘッダーの「お知らせ」「ピアグループを作る」から呼ぶ口（ヘッダーは App が描くため） */
export type MainControl = { openCreate: () => void; openNotices: () => void };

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

/** 詳細シートの画面での位置（見えている所の計算に使う。graph-style.md §15.6） */
function measureSheet(): DOMRect | null {
  const el = document.getElementById('detail');
  if (!el || el.hidden || el.getAttribute('data-presentation') !== 'sheet') return null;
  return el.getBoundingClientRect();
}

const NO_SESSION: MainSession = { loggingOut: false, onLogout: () => {} };

const MISSING_PEER_HINT = 'この人は見つかりませんでした。ほかの人を選んでください。';
const MISSING_GROUP_HINT = 'このピアグループは見つかりませんでした。ほかを選んでください。';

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
  // 「お知らせ」を押すたびにお知らせの表示を作り直して取り直す（表示の中の世代もそこで数え直す）
  const [noticesKey, setNoticesKey] = useState(0);
  // 左のペインの開閉（たたむ・相手を探す・図の一覧）。「相手を探す」はスマホでも最初から開く（探す・一覧のタブは探すための画面。
  // mobile.md §6）。その後は利用者のものを保つ
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(true);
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

  /** スマホで、選んだものの詳細を出す: つながりのタブに替え、閉じていればシートを低く開き、見出しへ（mobile.md §9 の表） */
  function showSelectionSheet() {
    nav.setTab('graph');
    nav.setSheet((s) => (s === 'closed' ? 'low' : s));
    nav.requestFocus('detail-title');
  }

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

  /** 図の点を押した。スマホはシートを低く開く（開いていれば高さはそのまま）。フォーカスは動かさない（mobile.md §5.5） */
  function selectFromGraph(kind: Selection['kind'], id: string, name: string) {
    select(kind, id, name);
    if (mobile) nav.setSheet((s) => (s === 'closed' ? 'low' : s));
  }

  /** 探す・一覧の行（候補・図の一覧）で選んだ。スマホはつながりのタブ・シート・見出しへ（M2。mobile.md §6） */
  function selectFromSide(kind: Selection['kind'], id: string, name: string) {
    select(kind, id, name);
    if (mobile) showSelectionSheet();
  }

  /** ペインの中のボタン（共通の知人・メンバー・「◯◯を見る」）で選んだ。押したボタンが消えるので見出しへ移す */
  function selectFromPane(kind: Selection['kind'], id: string, name: string) {
    select(kind, id, name);
    if (mobile) showSelectionSheet();
    else focusDetailTitle();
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
    // スマホは見出しのパネルが描かれた後に移す（隠れていた間はフォーカスできない）
    if (mobile) nav.requestFocus('detail-title');
    else focusDetailTitle();
  }

  /** 作る・お知らせの「やめる」「閉じる」。選んでいるものの詳細を読み直して戻る。focus が false ならフォーカスは呼び出し側が決める */
  function backToSelection(focus = true) {
    pane.setView('selection');
    pane.setPaneAnnounce('');
    if (selected) details.loadSelection(selected);
    else details.showDetail(null);
    if (focus) focusDetailTitle();
  }

  function openCreate() {
    switchView('create');
    if (mobile) nav.setTab('me');
    // ログインの間は一度読めたら持ち続け、失敗した時だけ読み直す（peer-group.md §2.1）
    lists.loadCatalog();
  }

  function openNotices() {
    setNoticesKey((k) => k + 1);
    switchView('notifications');
    if (mobile) nav.setTab('notices');
  }

  /** 作るの「やめる」。スマホは自分のパネルへ戻り、フォーカスは「ピアグループを作る」（mobile.md §8） */
  function cancelCreate() {
    create.discard();
    if (!mobile) {
      backToSelection();
      return;
    }
    backToSelection(false);
    nav.requestFocus('create-button');
  }

  /** お知らせの「閉じる」。スマホはつながりのタブへ戻る（シートは前の開閉・高さ。mobile.md §7） */
  function closeNotices() {
    if (!mobile) {
      backToSelection();
      return;
    }
    backToSelection(false);
    nav.setTab('graph');
    nav.requestFocus(selected !== null && nav.sheet !== 'closed' ? 'detail-title' : 'center-title');
  }

  /** 下のタブを押した（mobile.md §3.1・§3.3）。お知らせは押すたびに取り直し、ほかのタブは何も取り直さない */
  function changeTab(next: MobileTab) {
    if (next === 'notices') {
      openNotices();
      return;
    }
    if (next === nav.tab) {
      nav.requestFocus(tabHeadingTarget(next, pane.view));
      return;
    }
    // タブと詳細の表示をそろえる。お知らせ・作るは選んでいるものの詳細へ戻す（作るの下書きは残す。mobile.md §3.3）
    if (pane.view !== 'selection') backToSelection(false);
    nav.setTab(next);
    nav.requestFocus(tabHeadingTarget(next, 'selection'));
  }

  /** 「図で見る」（探すの結果・お知らせの返事の後）: つながりのタブ、シートを閉じ（選択は残す）、中心の見出しへ（mobile.md §6・§10） */
  function viewGraph() {
    if (pane.view !== 'selection') backToSelection(false);
    nav.setTab('graph');
    nav.setSheet('closed');
    nav.requestFocus('center-title');
  }

  /** 自分の詳細を見る（自分のタブ。mobile.md §8） */
  function showSelf() {
    select('peer', selfId, me.peer.name);
    showSelectionSheet();
  }

  /** この人のつながりを見る。スマホはシートを閉じて新しい図を見せる（フォーカスは中心の見出し。mobile.md §5.6） */
  function viewNetwork(id: string, name: string) {
    changeCenter({ id, name });
    if (mobile) nav.setSheet('closed');
  }

  /** シートの「閉じる」・Esc。選択は残し、フォーカスは「詳細を開く」へ（M3。mobile.md §5.1・§5.5） */
  function closeSheet() {
    nav.setSheet('closed');
    nav.requestFocus('open-detail');
  }

  /** 「詳細を開く」: シートを低く開き（GET は呼ばない）、見出しへ（mobile.md §4.3） */
  function openSheet() {
    nav.setSheet('low');
    nav.requestFocus('detail-title');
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
    // スマホは、つながりのタブ・広いシートで「仲間を誘う」を開いた形で出す（mobile.md §5.6・§8）
    if (mobile) {
      nav.setTab('graph');
      nav.setSheet('high');
    }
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

  // スマホのタブとシート（mobile.md §3.3 の表）。PC はどれも使わない（どのペインにも inert・data-active を付けない）
  const tab = nav.tab;
  const sheetShown =
    mobile && tab === 'graph' && pane.view === 'selection' && selected !== null && nav.sheet !== 'closed';
  // シートが見えている間、上端が動いたら図の部品へ知らせる（graph-style.md §15.6 の表の最後の行）
  const sheetMoved = useSheetMoved(sheetShown, measureSheet);
  const panel = (name: TabPanel['name'], active: boolean): TabPanel | null => (mobile ? { name, active } : null);
  const detailPanelActive =
    (tab === 'notices' && pane.view === 'notifications') || (tab === 'me' && pane.view === 'create');
  const detailMobile: DetailMobile | null = mobile
    ? {
        presentation: pane.view === 'selection' ? 'sheet' : 'panel',
        hidden: tab === 'graph' && !sheetShown,
        inert: tab !== 'graph' && !detailPanelActive,
        sheet: sheetShown && nav.sheet !== 'closed' ? nav.sheet : null,
        onToggleSize: () => nav.setSheet((s) => (s === 'high' ? 'low' : 'high')),
        onClose: closeSheet,
      }
    : null;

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
          sheet={mobile && selected !== null ? nav.sheet : 'closed'}
          measureSheet={measureSheet}
          sheetMoved={sheetMoved}
          onOpenDetail={mobile && selected !== null && !sheetShown && pane.view === 'selection' ? openSheet : null}
        />
        <DetailPane
          title={paneTitle(pane.view, detail)}
          titleMain={pane.view !== 'selection'}
          status={pane.view === 'selection' ? detailStatus(detail) : { state: 'idle' }}
          announce={
            pane.view === 'selection' ? (pane.resultAnnounce ?? detailAnnounce(detail, selfId)) : pane.paneAnnounce
          }
          onRetry={pane.view === 'selection' && canRetry(detail) ? retryDetail : null}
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
              key={noticesKey}
              guard={guard}
              selfId={selfId}
              beginCount={beginCount}
              onConnected={connect.onConnected}
              onRelationChanged={connect.onRelationChanged}
              onOpenGroup={(g) => openFromNotice('group', g)}
              onOpenPeer={(p) => openFromNotice('peer', p)}
              onClose={closeNotices}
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
              onViewNetwork={viewNetwork}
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
            onShowSelf={showSelf}
            onCreate={openCreate}
            onLogout={session.onLogout}
            tabPanel={{ name: 'me', active: tab === 'me' && pane.view !== 'create' }}
          />
        )}
      </main>
      {mobile && <BottomTabs current={tab} unread={unread} onSelect={changeTab} />}
    </>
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
