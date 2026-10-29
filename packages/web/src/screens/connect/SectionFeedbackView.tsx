// 「つながる」の欄のエラー（role="alert"）と結果の文（tabindex="-1"）。どちらも常に置き、中身だけ替える（connections.md §2.5）
import type { SectionFeedback } from './useSectionFeedback';

type Props = {
  feedback: Pick<SectionFeedback, 'alert' | 'result'>;
  onOpenGroup: (group: { id: string; name: string }) => void;
};

export function SectionFeedbackView({ feedback, onOpenGroup }: Props) {
  const { alert, result } = feedback;
  return (
    <>
      <div className="connect__alert" role="alert">
        {alert && (
          <>
            <p className="connect__alert-message">{alert.message}</p>
            {alert.hint !== null && <p className="connect__alert-hint">{alert.hint}</p>}
          </>
        )}
      </div>
      {alert?.viewGroup && (
        <button type="button" className="button-sub" onClick={() => onOpenGroup(alert.viewGroup!)}>
          「{alert.viewGroup.name}」を見る
        </button>
      )}
      {/* 読み上げ領域にしない（フォーカスの移動で読ませる）。先頭のチェックの印は CSS で描く（文字に入れない） */}
      <p className="connect__result" tabIndex={-1}>
        {result?.text ?? ''}
      </p>
      {result?.viewGroup && (
        <button type="button" className="button-sub" onClick={() => onOpenGroup(result.viewGroup!)}>
          「{result.viewGroup.name}」を見る
        </button>
      )}
    </>
  );
}
