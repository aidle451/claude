// 日付の書き方の純関数のテスト。受入条件 PG-3-21（お知らせの日時）・PG-5-20（作った日）の前提
// 仕様: docs/design/ui/peer-group.md §3.7（日本時間で書く。今年なら「10月26日」、去年以前なら「2025年10月26日」。
// 日時は「10月26日 18:30」で、時は0埋めしない、分は2桁）。ブラウザの時間帯の設定に左右されない
// 関数の名前は画面仕様の例のとおり。置き場所 src/format/date.ts はテストで仮に決めた（報告に記載）
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatJpDate, formatJpDateTime } from './date';

const NOW = new Date('2026-10-27T03:00:00.000Z'); // 日本時間 2026-10-27 12:00

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('formatJpDate（peer-group.md §3.7）', () => {
  it('PG-5: 今年の日時は「10月26日」（年を付けない）（PG-5-20）', () => {
    expect(formatJpDate('2026-10-26T09:30:00.000Z', NOW)).toBe('10月26日');
  });

  it('PG-5: 日本時間で日付を決める（UTC 15:00 以降は翌日）（PG-5-20）', () => {
    expect(formatJpDate('2026-10-26T15:30:00.000Z', NOW)).toBe('10月27日');
    expect(formatJpDate('2026-10-26T14:59:00.000Z', NOW)).toBe('10月26日');
  });

  it('PG-5: 去年以前は「2025年10月26日」（PG-5-20）', () => {
    expect(formatJpDate('2025-10-26T09:30:00.000Z', NOW)).toBe('2025年10月26日');
    expect(formatJpDate('2020-01-05T00:00:00.000Z', NOW)).toBe('2020年1月5日');
  });

  it('PG-5: 年の境目も日本時間で決める（UTC では去年の 12月31日 15:30 でも、日本時間で今年なら年を付けない）（PG-5-20）', () => {
    const now = new Date('2026-03-01T00:00:00.000Z');
    expect(formatJpDate('2025-12-31T15:30:00.000Z', now)).toBe('1月1日');
    // 今が日本時間の 1月1日 1:00（UTC では去年）で、日本時間で去年の 12月31日 23:00 のものは去年
    const newYear = new Date('2025-12-31T16:00:00.000Z');
    expect(formatJpDate('2025-12-31T14:00:00.000Z', newYear)).toBe('2025年12月31日');
  });
});

describe('formatJpDateTime（peer-group.md §3.7・notifications.md §2.2）', () => {
  it('PG-3: 今年の日時は「10月26日 18:30」（日本時間）（PG-3-21）', () => {
    expect(formatJpDateTime('2026-10-26T09:30:00.000Z', NOW)).toBe('10月26日 18:30');
  });

  it('PG-3: 時は0埋めしない、分は2桁（「10月27日 8:05」「10月27日 0:00」）（PG-3-21）', () => {
    expect(formatJpDateTime('2026-10-26T23:05:00.000Z', NOW)).toBe('10月27日 8:05');
    expect(formatJpDateTime('2026-10-26T15:00:00.000Z', NOW)).toBe('10月27日 0:00');
  });

  it('PG-3: 去年以前は年を付ける（「2025年12月31日 23:00」）（PG-3-21）', () => {
    expect(formatJpDateTime('2025-12-31T14:00:00.000Z', NOW)).toBe('2025年12月31日 23:00');
  });

  it('PG-3: 実行環境の時間帯（TZ）を変えても結果が同じ（PG-3-21）', () => {
    const before = formatJpDateTime('2026-10-26T09:30:00.000Z', NOW);
    vi.stubEnv('TZ', 'America/Los_Angeles');
    expect(formatJpDateTime('2026-10-26T09:30:00.000Z', NOW)).toBe(before);
    vi.stubEnv('TZ', 'UTC');
    expect(formatJpDateTime('2026-10-26T09:30:00.000Z', NOW)).toBe(before);
  });
});
