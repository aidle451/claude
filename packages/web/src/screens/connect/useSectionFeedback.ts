// 「つながる」の欄の結果の文とエラー（connections.md §2.5）。2つの入れ物は常に置き、
// 成功は文を入れてからフォーカスを結果の文へ移して伝え、失敗は role="alert" で読ませる（同じ文を2回読ませない）
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ActionError } from '../../connections/action-error';

/** 欄のエラー。viewGroup があれば「「◯◯」を見る」のボタンを添える（connections.md §4.3） */
export type SectionAlert = ActionError & { viewGroup?: { id: string; name: string } };
/** 欄の結果の文 */
export type SectionResult = { text: string; viewGroup?: { id: string; name: string } };

/** 詳細の静かな取り直しが失敗した時に、エラーの補足に足す文（detail-pane.md §9.3） */
export const REFRESH_FAILED_HINT = '最新の状態を読み込めませんでした。ほかを選んでから選び直すと、読み込み直します。';

type FocusTarget = 'result' | 'state-if-lost';

export type SectionFeedback = {
  alert: SectionAlert | null;
  result: SectionResult | null;
  /** 次のボタンを押した時に、前の結果とエラーを消す */
  clear: () => void;
  /** 成功。文を入れてからフォーカスを結果の文へ移す（押したボタンが消えるため） */
  succeed: (result: SectionResult) => void;
  /** 失敗。フォーカスは押したボタンに残す */
  fail: (alert: SectionAlert) => void;
  /** 静かな取り直しが失敗した（今の表示を残し、エラーに補足を足す） */
  refreshFailed: () => void;
  /** 静かな取り直しの後。押したボタンが消えていたら、欄の状態の文（無ければ詳細の見出し）へ移す */
  focusIfLost: () => void;
  /** 部品がまだ出ているか（応答が届いた時に、別のものへ替わっていたら捨てる） */
  isMounted: () => boolean;
};

/** 欄の要素（フォーカスの移り先を探す範囲）と、結果・エラーの操作 */
export function useSectionFeedback(): { sectionRef: RefObject<HTMLElement | null>; feedback: SectionFeedback } {
  const [alert, setAlert] = useState<SectionAlert | null>(null);
  const [result, setResult] = useState<SectionResult | null>(null);
  const [focus, setFocus] = useState<{ target: FocusTarget; n: number } | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // フォーカスは描画と同じ時点で移す（useLayoutEffect）。useEffect だと、結果の文が画面に入った後、フォーカスが移るまでに
  // 間が空くことがあり、その間は文だけ見えてフォーカスが元のまま（全件のテストで5回に1回落ちた原因。sprint-3-C1-dev-web-fix.md）
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (focus === null || !section) return;
    if (focus.target === 'result') {
      section.querySelector<HTMLElement>('.connect__result')?.focus();
      return;
    }
    const active = document.activeElement;
    if (active !== null && active !== document.body && active.isConnected) return;
    const next = section.querySelector<HTMLElement>('.connect__state') ?? document.getElementById('detail-title');
    next?.focus();
  }, [focus]);

  const feedback: SectionFeedback = {
    alert,
    result,
    clear: () => {
      setAlert(null);
      setResult(null);
    },
    succeed: (r) => {
      setAlert(null);
      setResult(r);
      setFocus((f) => ({ target: 'result', n: (f?.n ?? 0) + 1 }));
    },
    fail: (a) => {
      setResult(null);
      setAlert(a);
    },
    refreshFailed: () =>
      setAlert((a) =>
        a === null ? a : { ...a, hint: a.hint ? `${a.hint}${REFRESH_FAILED_HINT}` : REFRESH_FAILED_HINT },
      ),
    focusIfLost: () => setFocus((f) => ({ target: 'state-if-lost', n: (f?.n ?? 0) + 1 })),
    isMounted: () => mounted.current,
  };
  return { sectionRef, feedback };
}
