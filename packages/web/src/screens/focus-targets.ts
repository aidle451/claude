// 画面の切り替え・再試行の後にフォーカスを移す見出しの id（app-shell.md §4、errors.md §2.2）
export const BOOT_TITLE_ID = 'boot-title';
export const LOGIN_TITLE_ID = 'login-title';
export const GRAPH_CENTER_TITLE_ID = 'graph-center-title';
export const DETAIL_TITLE_ID = 'detail-title';

/** 見出しへフォーカスを移す。見出しは tabindex="-1" で、状態に関係なく同じ要素のまま置いている */
export function focusById(id: string): void {
  document.getElementById(id)?.focus();
}
