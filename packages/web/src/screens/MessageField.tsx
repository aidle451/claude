// 申請のメッセージの欄（connections.md §2.2）。ラベル・文字数・欄のエラーを1つにまとめる。
// maxlength は付けない（コードポイントで数えるため。peer-group.md §2.3 と同じ理由）
import { type RefObject } from 'react';
import { MESSAGE_MAX, messageCountText, messageLength } from '../connections/message';

type Props = {
  /** 欄の id（文字数・エラーの id はこれに -count・-error を付ける） */
  id: string;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
  inputRef?: RefObject<HTMLTextAreaElement | null>;
};

export function MessageField({ id, value, onChange, error, inputRef }: Props) {
  const over = messageLength(value) > MESSAGE_MAX;
  return (
    <div className="form-field connect__field">
      <label htmlFor={id} className="form-field__label">
        メッセージ（なくても申請できます。{MESSAGE_MAX}文字まで）
      </label>
      <textarea
        id={id}
        ref={inputRef}
        className="form-field__input form-field__textarea"
        rows={3}
        aria-describedby={`${id}-count ${id}-error`}
        aria-invalid={error !== null ? 'true' : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <p id={`${id}-count`} className={over ? 'char-count char-count--over' : 'char-count'}>
        {messageCountText(value)}
      </p>
      <p id={`${id}-error`} className="field-error">
        {error ?? ''}
      </p>
    </div>
  );
}
