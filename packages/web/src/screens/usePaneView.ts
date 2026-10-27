// 詳細のペインの表示（詳細・作る・お知らせ）と、その読み上げ（detail-pane.md §2.1・peer-group.md §2.6.1）。
// 作るの結果の読み上げと、その後に届いた表示の文の扱い（置き換える・続ける）は、結果の回数を数えるこの1か所で決める。
// 回数の数え方を詳細とお知らせで分けると、片方だけ結果の文を捨てたり続けなかったりするため（総合レビュー C2 提案11）
import { useCallback, useRef, useState } from 'react';
import type { PaneView } from './pane';

export type PaneViewState = {
  view: PaneView;
  /** 今の表示。作るの応答の受け取りは送った時の閉包で動くので、届いた時の表示はここから読む（peer-group.md §2.6.1 (3)） */
  viewRef: { readonly current: PaneView };
  /** 表示を替える。作るの結果の読み上げはここで消える（利用者の操作で表示が替わったため） */
  setView: (next: PaneView) => void;
  /** 作る・お知らせの表示の読み上げ */
  paneAnnounce: string;
  setPaneAnnounce: (text: string) => void;
  /** 選んだものの詳細を出している時の、作るの結果の読み上げ（無ければ null。詳細の読み上げより優先する） */
  resultAnnounce: string | null;
  /** 作るの結果を今の表示の読み上げに入れる（目に見える文は足さない） */
  announceResult: (message: string) => void;
  /** 詳細の表示を替えた。作るの結果の読み上げを消し、その詳細の読み上げにする */
  clearResult: () => void;
  /** 結果の後に届いた詳細の文を、結果の文の後ろに続ける（結果の読み上げが無ければ何もしない） */
  continueResult: (shown: string) => void;
  /**
   * お知らせの表示の読み上げを1つ始める（読み込みを始める時に呼ぶ）。戻り値の関数に文を渡すと、
   * 始めた後に作るの結果を読み上げていなければその文に置き換え、読み上げていれば結果の文の後ろへ続ける
   */
  beginPaneAnnounce: () => (text: string) => void;
};

export function usePaneView(): PaneViewState {
  const [view, setViewState] = useState<PaneView>('selection');
  const viewRef = useRef<PaneView>('selection');
  const [paneAnnounce, setPaneAnnounce] = useState('');
  // 選ぶ前に始まっていた詳細の読み込みが後から届いても消さない（動作確認 C2 要修正1）
  const [resultAnnounce, setResultAnnounce] = useState<string | null>(null);
  // 作るの結果を読み上げた回数。お知らせの一覧の読み込みは始めた時の値を持ち、届いた時に増えていれば結果の文に続ける
  const resultSeqRef = useRef(0);

  const setView = useCallback((next: PaneView) => {
    viewRef.current = next;
    setViewState(next);
    setResultAnnounce(null);
  }, []);

  const announceResult = useCallback((message: string) => {
    resultSeqRef.current += 1;
    if (viewRef.current === 'selection') setResultAnnounce(message);
    else setPaneAnnounce(message);
  }, []);

  const clearResult = useCallback(() => setResultAnnounce(null), []);

  const continueResult = useCallback((shown: string) => {
    setResultAnnounce((prev) => (prev === null ? null : prev + shown));
  }, []);

  const beginPaneAnnounce = useCallback(() => {
    const seqAtStart = resultSeqRef.current;
    return (text: string) => {
      // 始めた後に作るの結果を読み上げていたら、結果の文を消さずに後ろへ続ける（peer-group.md §2.6.1 (4)）
      if (resultSeqRef.current === seqAtStart) setPaneAnnounce(text);
      else setPaneAnnounce((prev) => prev + text);
    };
  }, []);

  return {
    view,
    viewRef,
    setView,
    paneAnnounce,
    setPaneAnnounce,
    resultAnnounce,
    announceResult,
    clearResult,
    continueResult,
    beginPaneAnnounce,
  };
}
