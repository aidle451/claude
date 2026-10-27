// 日付・日時の書き方（peer-group.md §3.7。お知らせ・ピアグループの詳細で共通）。
// 日本時間で書く。ブラウザの時間帯の設定に左右されないよう、Intl や Date の地方時の値を使わず、
// UTC の時刻に9時間を足して UTC の値として読む（日本は夏時間が無いので常に +9 時間）
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

type JstParts = { year: number; month: number; day: number; hour: number; minute: number };

function jstParts(date: Date): JstParts {
  const d = new Date(date.getTime() + JST_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

/** 日付の部分。今年（日本時間の年が now と同じ）なら年を付けない */
function datePart(p: JstParts, now: Date): string {
  const md = `${p.month}月${p.day}日`;
  return p.year === jstParts(now).year ? md : `${p.year}年${md}`;
}

/** 日付だけ（「10月26日」・去年以前は「2025年10月26日」） */
export function formatJpDate(iso: string, now: Date): string {
  return datePart(jstParts(new Date(iso)), now);
}

/** 日時（「10月26日 18:30」。時は0埋めしない、分は2桁、24時間制） */
export function formatJpDateTime(iso: string, now: Date): string {
  const p = jstParts(new Date(iso));
  return `${datePart(p, now)} ${p.hour}:${String(p.minute).padStart(2, '0')}`;
}
