// 画面の切り替え・再試行の後にフォーカスを移す見出しの id（app-shell.md §4、errors.md §2.2）
export const BOOT_TITLE_ID = 'boot-title';
export const LOGIN_TITLE_ID = 'login-title';
export const GRAPH_CENTER_TITLE_ID = 'graph-center-title';
export const DETAIL_TITLE_ID = 'detail-title';
export const SIDE_TITLE_ID = 'side-title';
export const ME_TITLE_ID = 'me-title';

/**
 * 見出しへフォーカスを移す。見出しは tabindex="-1" で、状態に関係なく同じ要素のまま置いている。
 * スマホはページを送らない作りなので、送らずに移す（mobile.md §5.5）
 */
export function focusById(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (isMobileLayout()) el.focus({ preventScroll: true });
  else el.focus();
}

/** スマホの配置（幅 1023px 以下）か。useIsPc と同じ問い合わせ（1024px 以上でない）で決め、matchMedia の無い環境（jsdom）では PC とみなす */
function isMobileLayout(): boolean {
  return typeof window.matchMedia === 'function' && !window.matchMedia('(min-width: 1024px)').matches;
}

/** el を含む詳細の入れ物（aside#detail）と中身の入れ物（.detail-pane__body）。シート・パネルの中の送り位置を扱う */
function detailContainers(el: HTMLElement): HTMLElement[] {
  const pane = el.closest<HTMLElement>('#detail');
  const body = pane?.querySelector<HTMLElement>('.detail-pane__body') ?? null;
  return [pane, body].filter((x): x is HTMLElement => x !== null);
}

/**
 * 詳細の見出しへフォーカスを移す（detail-pane.md §0・mobile.md §5.5）。
 * スマホはページを送らない作りなので、シート・パネルの入れ物の送り位置を一番上にしてから、送らずにフォーカスする
 * （scrollIntoView・window.scrollTo を使わない。帯が見出しを持ち、いつも見えているため。S4-1-22）。
 * PC はペインの中だけが送られるので、今までどおり focus() に任せる
 */
export function focusDetailTitle(): void {
  const el = document.getElementById(DETAIL_TITLE_ID);
  if (!el) return;
  if (!isMobileLayout()) {
    el.focus();
    return;
  }
  for (const c of detailContainers(el)) c.scrollTop = 0;
  el.focus({ preventScroll: true });
}

/**
 * 要素を画面（PC はペイン）の真ん中まで送ってからフォーカスする（作った直後の「仲間を誘う」。peer-group.md §4.5）。
 * スマホは詳細シートの中身の入れ物の中だけを送る（ページを送らない。peer-group.md §8.1・mobile.md §5.5）
 */
export function focusCentered(el: HTMLElement | null): void {
  if (!el) return;
  if (!isMobileLayout()) {
    if (typeof el.scrollIntoView !== 'function') {
      el.focus();
      return;
    }
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
    return;
  }
  const body = el.closest<HTMLElement>('.detail-pane__body');
  if (body) {
    const offset = el.getBoundingClientRect().top - body.getBoundingClientRect().top;
    const centered = body.scrollTop + offset - (body.clientHeight - el.offsetHeight) / 2;
    if (centered > 0) body.scrollTop = centered;
  }
  el.focus({ preventScroll: true });
}
