// 相手を探す要求（GET /search）のクエリの検証（openapi の `GET /search` の parameters・「クエリの読み方」。ADR 0011）
// Hono の c.req.queries は壊れたパーセントエンコーディングをそのままの文字列で返し 400 にできないため、生のクエリ文字列を自分で読む
import { ERROR_CODE } from '@scb/shared';
import { AppError } from '../errors';
import { ANY_CASE_UUID } from '../uuid';
import { NAME_FORBIDDEN, codePoints, hasOnlyAllowedChars } from './text-rules';
import { searchWords } from './search-text';

export const SEARCH_Q_MAX = 50;
export const SEARCH_SUBNET_MAX = 50;
export const SEARCH_INTERFACES_MAX = 10;

/** 検証を通った探す条件 */
export type SearchInput = {
  /** キーワードを正規化して区切った語（空なら、キーワードの条件は無い） */
  words: string[];
  /** 小文字にそろえたインターフェースの id（空なら、インターフェースの条件は無い）。存在の確かめは DB で行う */
  interfaceIds: string[];
  /** サブネットの名前（指定なしは undefined） */
  subnet: string | undefined;
};

function invalid(): AppError {
  return new AppError(400, ERROR_CODE.VALIDATION_ERROR);
}

/** `+` を空白にしてからパーセントエンコーディングを UTF-8 として戻す。壊れた並びは undefined */
function decodePart(part: string): string | undefined {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch {
    return undefined;
  }
}

/**
 * 見るクエリの名前だけを、名前ごとに値の配列へ集める。
 * すべての部分の名前と値を先に戻し、どこか1つでも壊れていれば 400（知らない名前の値でも。本文の UTF-8 の決まりとそろえる。ADR 0011 Sprint 4 サイクル1 開発 追記）。
 * 知らない名前を無視するのは戻した後
 */
function collect(rawQuery: string): Map<string, string[]> {
  const known = new Set(['q', 'interfaceId', 'subnet']);
  const out = new Map<string, string[]>();
  if (rawQuery === '') {
    return out;
  }
  for (const pair of rawQuery.split('&')) {
    if (pair === '') {
      continue;
    }
    const eq = pair.indexOf('=');
    const name = decodePart(eq < 0 ? pair : pair.slice(0, eq));
    const value = decodePart(eq < 0 ? '' : pair.slice(eq + 1));
    if (name === undefined || value === undefined) {
      throw invalid();
    }
    if (!known.has(name)) {
      continue;
    }
    const list = out.get(name) ?? [];
    list.push(value);
    out.set(name, list);
  }
  return out;
}

/** 1回だけ指定できる名前の値。2回以上は 400 */
function single(values: string[] | undefined): string | undefined {
  if (values === undefined) {
    return undefined;
  }
  if (values.length > 1) {
    throw invalid();
  }
  return values[0];
}

function parseWords(raw: string | undefined): string[] {
  if (raw === undefined) {
    return [];
  }
  // 長さ・文字の決まりは前後の空白（全角空白を含む）を除いた後の値で見る（ピアグループの名前と同じ考え方）
  const trimmed = raw.trim();
  if (codePoints(trimmed) > SEARCH_Q_MAX || !hasOnlyAllowedChars(trimmed, NAME_FORBIDDEN)) {
    throw invalid();
  }
  return searchWords(trimmed);
}

function parseInterfaceIds(raw: string[] | undefined): string[] {
  if (raw === undefined) {
    return [];
  }
  if (raw.length > SEARCH_INTERFACES_MAX || !raw.every((id) => ANY_CASE_UUID.test(id))) {
    throw invalid();
  }
  const ids = raw.map((id) => id.toLowerCase());
  // 大文字と小文字の違いだけの2回も同じ id とみなして断る
  if (new Set(ids).size !== ids.length) {
    throw invalid();
  }
  return ids;
}

function parseSubnet(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  // サブネットはちょうど同じ値で比べるため、前後の空白を除かない
  const length = codePoints(raw);
  if (length < 1 || length > SEARCH_SUBNET_MAX || !hasOnlyAllowedChars(raw, NAME_FORBIDDEN)) {
    throw invalid();
  }
  return raw;
}

/** 生のクエリ文字列（`?` の後ろ、`#` の前）を検証する。失敗は 400 VALIDATION_ERROR */
export function parseSearchQuery(rawQuery: string): SearchInput {
  const values = collect(rawQuery);
  return {
    words: parseWords(single(values.get('q'))),
    interfaceIds: parseInterfaceIds(values.get('interfaceId')),
    subnet: parseSubnet(single(values.get('subnet'))),
  };
}

/** 要求の URL から生のクエリ文字列を取り出す */
export function rawQueryOf(url: string): string {
  const start = url.indexOf('?');
  if (start < 0) {
    return '';
  }
  const end = url.indexOf('#', start);
  return url.slice(start + 1, end < 0 ? undefined : end);
}
