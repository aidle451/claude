// 画面の切り替え・再試行の後にフォーカスを移す見出しの id（app-shell.md §4、errors.md §2.2）
export const BOOT_TITLE_ID = 'boot-title';
export const LOGIN_TITLE_ID = 'login-title';
export const GRAPH_CENTER_TITLE_ID = 'graph-center-title';
export const DETAIL_TITLE_ID = 'detail-title';

/** 見出しへフォーカスを移す。見出しは tabindex="-1" で、状態に関係なく同じ要素のまま置いている */
export function focusById(id: string): void {
  document.getElementById(id)?.focus();
}

/** スマホの配置（幅 1023px 以下）か。matchMedia の無い環境（jsdom）では PC とみなす（useIsPc と同じ） */
function isMobileLayout(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023px)').matches;
}

/** 要素を block の位置まで送ってから、送らずにフォーカスする。scrollIntoView の無い環境（jsdom）ではフォーカスだけ */
function scrollThenFocus(el: HTMLElement, block: ScrollLogicalPosition): void {
  if (typeof el.scrollIntoView !== 'function') {
    el.focus();
    return;
  }
  el.scrollIntoView({ block });
  el.focus({ preventScroll: true });
}

/**
 * 詳細のペインの見出しへフォーカスを移す（detail-pane.md §0・§0.1）。
 * スマホでは focus() の既定の送り方だと見出しが画面の下の端に出るので、上端にそろえて送ってからフォーカスする。
 * PC はペインの中だけが送られるので、今までどおり focus() に任せる
 */
export function focusDetailTitle(): void {
  const el = document.getElementById(DETAIL_TITLE_ID);
  if (!el) return;
  if (isMobileLayout()) scrollThenFocus(el, 'start');
  else el.focus();
}

/** 要素を画面（PC はペイン）の真ん中まで送ってからフォーカスする（作った直後の「仲間を誘う」。peer-group.md §4.5） */
export function focusCentered(el: HTMLElement | null): void {
  if (el) scrollThenFocus(el, 'center');
}
