// メイン画面のきっかけごとの動き（選ぶ・詳細の取り直し・作る・お知らせ・スマホのタブとシート・図で見る・中心を変える）。
// きっかけごとに「詳細のペインの表示」「選択と詳細の読み込み」「脈打ちの待ち」「スマホのタブ・シート・フォーカス」を
// どう動かすかをこの1か所に集める（graph.md §4・§8.3、detail-pane.md §0、peer-group.md §2.6、mobile.md §3〜§10）。
// MainScreen から分けた（T6-1）。きっかけを足す時はここに関数を足し、MainScreen は部品へ渡すだけにする。
// 関数は描画ごとに作り直し、その描画の状態を読む（分ける前と同じ。useCallback にすると古い状態を読むおそれがある）
import type { PeerGroupDetail } from '@scb/shared';
import { type RefObject, useEffect, useState } from 'react';
import type { Center } from '../graph/view-text';
import { createdElsewhereMessage, notCreatedElsewhereMessage } from '../peer-group/submit-result';
import { focusDetailTitle } from './focus-targets';
import type { MobileTab } from './mobile-nav';
import type { NoticeOpenTarget } from './NoticeItem';
import type { PaneView, Selection } from './pane';
import { type MobileNav, tabHeadingTarget } from './useMobileNav';
import type { PaneViewState } from './usePaneView';
import type { SelectionDetail } from './useSelectionDetail';

/** ヘッダーの「お知らせ」「ピアグループを作る」から呼ぶ口（ヘッダーは App が描くため） */
export type MainControl = { openCreate: () => void; openNotices: () => void };

type Kind = Selection['kind'];

type Options = {
  mobile: boolean;
  self: Center;
  pane: PaneViewState;
  details: SelectionDetail;
  nav: MobileNav;
  /** 作るの表示を開いた時にインターフェースの一覧を読む（一度読めたら持ち続ける。peer-group.md §2.1） */
  loadCatalog: () => void;
  /** 図の側の口（useNetworkGraph） */
  changeCenter: (next: Center) => void;
  refreshNetwork: () => void;
  dropPulseHold: () => void;
  controlRef?: RefObject<MainControl | null>;
};

export type MainActions = {
  /** 「お知らせ」を押すたびに増える（お知らせの表示を作り直して取り直す。表示の中の世代もそこで数え直す） */
  noticesKey: number;
  selectFromGraph: (kind: Kind, id: string, name: string) => void;
  selectFromSide: (kind: Kind, id: string, name: string) => void;
  selectFromPane: (kind: Kind, id: string, name: string) => void;
  openFromNotice: (kind: Kind, target: NoticeOpenTarget) => void;
  retryDetail: () => void;
  openCreate: () => void;
  openNotices: () => void;
  /** 作るの「やめる」の、下書きを捨てた後の動き（下書きは useGroupCreate が持つので、捨てるのは呼び出し側） */
  leaveCreate: () => void;
  closeNotices: () => void;
  changeTab: (next: MobileTab) => void;
  viewGraph: () => void;
  showSelf: () => void;
  viewNetwork: (id: string, name: string) => void;
  /** 作るのに成功した（useGroupCreate の onCreated） */
  created: (group: PeerGroupDetail) => void;
  /** 作れなかった（useGroupCreate の onFailed） */
  createFailed: (err: unknown, name: string) => void;
};

export function useMainActions({
  mobile,
  self,
  pane,
  details,
  nav,
  loadCatalog,
  changeCenter,
  refreshNetwork,
  dropPulseHold,
  controlRef,
}: Options): MainActions {
  const [noticesKey, setNoticesKey] = useState(0);
  const { selected } = details;

  /** スマホで、選んだものの詳細を出す: つながりのタブに替え、閉じていればシートを低く開き、見出しへ（mobile.md §9 の表） */
  function showSelectionSheet() {
    nav.setTab('graph');
    nav.setSheet((s) => (s === 'closed' ? 'low' : s));
    nav.requestFocus('detail-title');
  }

  function select(kind: Kind, id: string, name: string) {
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
  function selectFromGraph(kind: Kind, id: string, name: string) {
    select(kind, id, name);
    if (mobile) nav.setSheet((s) => (s === 'closed' ? 'low' : s));
  }

  /** 探す・一覧の行（候補・図の一覧）で選んだ。スマホはつながりのタブ・シート・見出しへ（M2。mobile.md §6） */
  function selectFromSide(kind: Kind, id: string, name: string) {
    select(kind, id, name);
    if (mobile) showSelectionSheet();
  }

  /** ペインの中のボタン（共通の知人・メンバー・「◯◯を見る」）で選んだ。押したボタンが消えるので見出しへ移す */
  function selectFromPane(kind: Kind, id: string, name: string) {
    select(kind, id, name);
    if (mobile) showSelectionSheet();
    else focusDetailTitle();
  }

  /**
   * お知らせの「見る」。成立のお知らせなら、選ぶ動きに加えて今の中心のまま図を静かに取り直し、
   * 脈打ちはその成功の後に作り直した図で決める（graph.md §8.3、graph-style.md §15.1）
   */
  function openFromNotice(kind: Kind, target: NoticeOpenTarget) {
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
    loadCatalog();
  }

  function openNotices() {
    setNoticesKey((k) => k + 1);
    switchView('notifications');
    if (mobile) nav.setTab('notices');
  }

  /** 作るの「やめる」（下書きを捨てた後）。スマホは自分のパネルへ戻り、フォーカスは「ピアグループを作る」（mobile.md §8） */
  function leaveCreate() {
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
    select('peer', self.id, self.name);
    showSelectionSheet();
  }

  /** この人のつながりを見る。スマホはシートを閉じて新しい図を見せる（フォーカスは中心の見出し。mobile.md §5.6） */
  function viewNetwork(id: string, name: string) {
    changeCenter({ id, name });
    if (mobile) nav.setSheet('closed');
  }

  /**
   * 作るのに成功した（下書きは useGroupCreate が捨てた後）。届いた時に作るの表示なら、201 の本文でそのままグループの詳細を出す
   * （GET し直さない）。ほかの表示へ移っていたら、表示・選択・フォーカスは変えず、読み上げで伝える（peer-group.md §2.6・§2.6.1 (3)）。
   * どちらも図を静かに取り直す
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

  /** 作れなかった。作るの表示ならその場のエラー表示だけ。ほかの表示なら読み上げで伝える（peer-group.md §2.6.1 (3)） */
  function createFailed(err: unknown, name: string) {
    if (pane.viewRef.current !== 'create') pane.announceResult(notCreatedElsewhereMessage(err, name));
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

  return {
    noticesKey,
    selectFromGraph,
    selectFromSide,
    selectFromPane,
    openFromNotice,
    retryDetail,
    openCreate,
    openNotices,
    leaveCreate,
    closeNotices,
    changeTab,
    viewGraph,
    showSelf,
    viewNetwork,
    created,
    createFailed,
  };
}
