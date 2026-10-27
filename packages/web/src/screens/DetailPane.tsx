// 詳細のペイン（detail-pane.md §0・§2.1）。ピアの詳細・ピアグループの詳細・作る・お知らせのどれか1つを出す入れ物。
// 見出し（#detail-title）・状態表示（.status）・表示の読み上げは同じ要素を使い続け、中身だけを替える
// （「詳細へ移動」のリンク先とフォーカスの移り先を1つに保ち、読み上げ領域を作り直さないため）
import type { ReactNode } from 'react';
import { StatusView, type StatusViewState } from '../components/StatusView';
import { RETRY_LABEL } from '../load-state';
import { DETAIL_TITLE_ID } from './focus-targets';

export type PaneStatus = { state: StatusViewState; message?: string; hint?: string };

type Props = {
  title: string;
  /** 作る・お知らせの見出し（そのペインの主役なので大きくする。detail-pane.md §7） */
  titleMain: boolean;
  /** 選んだものの詳細の読み込み・エラー。ほかの表示の時は idle */
  status: PaneStatus;
  /** 表示の読み上げ（成功の時だけ文字を入れる。status とは同時に文字を入れない） */
  announce: string;
  /** 詳細の「もう一度読み込む」（エラーの時だけ。404 では出さない） */
  onRetry: (() => void) | null;
  children: ReactNode;
};

export function DetailPane({ title, titleMain, status, announce, onRetry, children }: Props) {
  return (
    <aside className="detail-pane" id="detail" aria-labelledby={DETAIL_TITLE_ID}>
      <h2
        id={DETAIL_TITLE_ID}
        className={titleMain ? 'detail-pane__title detail-pane__title--main' : 'detail-pane__title'}
        tabIndex={-1}
      >
        {title}
      </h2>
      {/* 読み上げ領域は2つ。同時に文字が入るのはどちらか一方だけ（§6） */}
      <StatusView state={status.state} message={status.message} hint={status.hint} />
      <p className="visually-hidden" role="status">
        {announce}
      </p>
      {onRetry && (
        <button type="button" className="button-retry" onClick={onRetry}>
          {RETRY_LABEL}
        </button>
      )}
      {children}
    </aside>
  );
}
