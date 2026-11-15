// 詳細のペイン（detail-pane.md §0・§2.1）。ピアの詳細・ピアグループの詳細・作る・お知らせのどれか1つを出す入れ物。
// 見出し（#detail-title）・状態表示（.status）・表示の読み上げは同じ要素を使い続け、中身だけを替える
// （「詳細へ移動」のリンク先とフォーカスの移り先を1つに保ち、読み上げ領域を作り直さないため）。
// スマホでは、選んだものの詳細を図の上に下から出す詳細シート（sheet）、お知らせ・作るを本文いっぱいのパネル（panel）で出す
// （mobile.md §3.3・§5）。シートの帯（見出し・広げる・閉じる）は中身と一緒に送らない
import type { KeyboardEvent, ReactNode } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StatusView, type StatusViewState } from '../components/StatusView';
import { RETRY_LABEL } from '../load-state';
import { DETAIL_TITLE_ID } from './focus-targets';

export type PaneStatus = { state: StatusViewState; message?: string; hint?: string };

/** スマホの見せ方（PC は null。mobile.md §3.3 の表） */
export type DetailMobile = {
  presentation: 'sheet' | 'panel';
  /** つながりのタブで出さない時（選んでいない・シートを閉じた）。図の大きさに関係しないので hidden でよい */
  hidden: boolean;
  /** ほかのタブの間（探す・一覧、自分）。inert と data-active="false" で隠す */
  inert: boolean;
  /** シートが見えている間の高さ（data-sheet の印。mobile.md §5.2）。見えていない・panel の時は null */
  sheet: 'low' | 'high' | null;
  onToggleSize: () => void;
  onClose: () => void;
};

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
  mobile: DetailMobile | null;
  children: ReactNode;
};

/**
 * 低いシートに中身が収まらないか（mobile.md §5.2。中身の入れ物の scrollHeight > clientHeight）。
 * 中身・大きさが変わった時に測り直す。jsdom では測れないので、テストは測る値と ResizeObserver を差し替える
 */
function useOverflow(bodyRef: { current: HTMLElement | null }, measuring: boolean): boolean {
  const [over, setOver] = useState(false);
  const measure = useCallback(() => {
    const el = bodyRef.current;
    if (!el) return;
    setOver(el.scrollHeight > el.clientHeight);
  }, [bodyRef]);

  // 描くたびに測る（中身が替わった・読み込みが届いた時）。値が同じなら描き直さない
  useLayoutEffect(() => {
    if (measuring) measure();
  });

  useEffect(() => {
    if (!measuring) return;
    const el = bodyRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => measure());
      observer.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measuring, measure, bodyRef]);

  return over;
}

export function DetailPane({ title, titleMain, status, announce, onRetry, mobile, children }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const sheet = mobile !== null && mobile.presentation === 'sheet' ? mobile.sheet : null;
  // 「広げる」は低い時に中身が収まらない時だけ出す（押しても何も変わらない時に出さない）。広い時はいつも「縮める」
  const over = useOverflow(bodyRef, sheet === 'low');
  const sizeButton = sheet === 'high' ? '縮める' : sheet === 'low' && over ? '広げる' : null;

  // シートの中身が替わった時（別のものを選んだ・読み込みが始まった）は、入れ物の送り位置を一番上に戻す（mobile.md §5.3）
  const firstContent = useRef(true);
  useLayoutEffect(() => {
    if (firstContent.current) {
      firstContent.current = false;
      return;
    }
    if (mobile !== null && bodyRef.current) bodyRef.current.scrollTop = 0;
    // 見出し（詳細・ピアグループの詳細）と状態の替わり目だけを見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, status.state]);

  /** シートの中で Esc → 閉じる（「閉じる」と同じ。シートの外の Esc では何もしない。mobile.md §5.5） */
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== 'Escape' || sheet === null || mobile === null) return;
    // 日本語の変換の途中の Esc は変換をやめる操作。ブラウザによっては Escape として届くので、閉じない
    if (e.nativeEvent.isComposing) return;
    e.preventDefault();
    mobile.onClose();
  }

  return (
    <aside
      className="detail-pane"
      id="detail"
      aria-labelledby={DETAIL_TITLE_ID}
      data-presentation={mobile?.presentation}
      data-sheet={sheet ?? undefined}
      data-active={mobile?.inert ? 'false' : undefined}
      inert={mobile?.inert || undefined}
      hidden={mobile?.hidden || undefined}
      onKeyDown={onKeyDown}
    >
      <div className="detail-pane__band">
        <h2
          id={DETAIL_TITLE_ID}
          className={titleMain ? 'detail-pane__title detail-pane__title--main' : 'detail-pane__title'}
          tabIndex={-1}
        >
          {title}
        </h2>
        {mobile !== null && sheet !== null && (
          <div className="sheet__actions">
            {sizeButton !== null && (
              // 文言で状態を言う（aria-expanded は付けない。押してもフォーカスはこのボタンに残る。mobile.md §5.3）
              <button type="button" className="button-sub sheet__size" onClick={mobile.onToggleSize}>
                {sizeButton}
              </button>
            )}
            {/* 名前は aria-label の1つだけで決める。隠した文で「（詳細）」を足すと、ブラウザが前に空白を入れて
                「閉じる （詳細）」と読む（動作確認 C1 の L1。noticeLabel と同じ理由） */}
            <button
              type="button"
              className="button-sub sheet__close"
              aria-label="閉じる（詳細）"
              onClick={mobile.onClose}
            >
              閉じる
            </button>
          </div>
        )}
      </div>
      <div className="detail-pane__body" ref={bodyRef}>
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
      </div>
    </aside>
  );
}
