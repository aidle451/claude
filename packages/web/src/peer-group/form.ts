// ピアグループを作る画面の入力の扱い（peer-group.md §2.4・§2.5・§6）。文字数の数え方と送る前の確かめは API と同じ考え方の純関数にする
export const NAME_MAX = 40;
export const PURPOSE_MAX = 200;
export const INTERFACES_MAX = 10;

/** インターフェースの一覧（GET /interfaces）の状態 */
export type CatalogState = 'loading' | 'ok' | 'empty' | 'error';

export type GroupDraft = { name: string; purpose: string; interfaceIds: readonly string[] };

/** 最初に通らなかった欄（フォーカスの移り先。一覧が出ていない時の移り先は §2.5 の表） */
export type GroupFormFocus = 'name' | 'purpose' | 'interface-first' | 'interface-error' | 'interface-reload';

export type GroupFormCheck = {
  errors: { name: string | null; purpose: string | null; interfaces: string | null };
  focus: GroupFormFocus | null;
};

/**
 * 前後の空白を除いた後のコードポイントの数。UTF-16 の長さ（length）で数えると絵文字が2文字になり、
 * API（コードポイントで数える）とずれるため
 */
export function countChars(s: string): number {
  return [...s.trim()].length;
}

/** 改行を \n にそろえて前後の空白を除く（中の改行は残す） */
export function normalizePurpose(s: string): string {
  return s.replace(/\r\n?/g, '\n').trim();
}

/** 一覧が出ていない時のインターフェースのエラーとフォーカスの移り先（§2.5 の表） */
const CATALOG_PROBLEM: Record<Exclude<CatalogState, 'ok'>, { message: string; focus: GroupFormFocus }> = {
  loading: {
    message: 'インターフェースを読み込み中です。読み込みが終わってから選んでください',
    focus: 'interface-error',
  },
  empty: {
    message: '選べるインターフェースが無いため、作れません。開発担当の方に確認してください',
    focus: 'interface-error',
  },
  error: {
    message: 'インターフェースを読み込めなかったため、選べません。「もう一度読み込む」を押してください',
    focus: 'interface-reload',
  },
};

function nameError(name: string): string | null {
  const n = countChars(name);
  if (n === 0) return '名前を入れてください';
  if (n > NAME_MAX) return `名前は${NAME_MAX}文字までです（今 ${n}文字）`;
  return null;
}

function purposeError(purpose: string): string | null {
  const n = countChars(normalizePurpose(purpose));
  if (n === 0) return '目的・志を入れてください';
  if (n > PURPOSE_MAX) return `目的・志は${PURPOSE_MAX}文字までです（今 ${n}文字）`;
  return null;
}

/** 「作る」を押した時の確かめ。すべての欄のエラーと、最初に通らなかった欄（名前 → 目的 → インターフェース）を返す */
export function validateGroupForm(draft: GroupDraft, catalog: CatalogState): GroupFormCheck {
  const name = nameError(draft.name);
  const purpose = purposeError(draft.purpose);
  let interfaces: string | null = null;
  let interfaceFocus: GroupFormFocus | null = null;
  if (catalog !== 'ok') {
    interfaces = CATALOG_PROBLEM[catalog].message;
    interfaceFocus = CATALOG_PROBLEM[catalog].focus;
  } else if (draft.interfaceIds.length === 0) {
    interfaces = 'インターフェースを1つ以上選んでください';
    interfaceFocus = 'interface-first';
  }
  const focus: GroupFormFocus | null = name !== null ? 'name' : purpose !== null ? 'purpose' : interfaceFocus;
  return { errors: { name, purpose, interfaces }, focus };
}

// 「作れたか確かめる」の判定は created-check.ts に置いた（決まりを1か所にまとめるため。コードレビュー C2 提案2）。
// 判定のテスト（created-check.test.ts）はここから読むので、同じ名前で書き出し続ける
export { findCreatedGroup } from './created-check';
