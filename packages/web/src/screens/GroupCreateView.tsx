// ピアグループを作る（peer-group.md §2）。名前・目的・インターフェース（GET /interfaces の一覧から選ぶ）を入れて POST /peer-groups。
// 入力の下書きはアプリの状態（MainScreen）に置き、ほかの表示に替えても残す（§2.9）
import { useEffect, useRef, useState } from 'react';
import type { CreatePeerGroupRequest, InterfaceItem } from '@scb/shared';
import { StatusView } from '../components/StatusView';
import { INTERFACE_CATEGORIES } from '../detail/labels';
import { type LoadState, RETRY_HINT, RETRY_LABEL } from '../load-state';
import { type CreatedCheck, createdCheckText } from '../peer-group/created-check';
import {
  type CatalogState,
  type GroupDraft,
  type GroupFormCheck,
  type GroupFormFocus,
  INTERFACES_MAX,
  NAME_MAX,
  PURPOSE_MAX,
  countChars,
  normalizePurpose,
  validateGroupForm,
} from '../peer-group/form';
import type { SubmitError } from '../peer-group/submit-result';

type Props = {
  draft: GroupDraft;
  onDraftChange: (draft: GroupDraft) => void;
  /** インターフェースの一覧。まだ読んでいなければ null（読み込み中として扱う） */
  catalog: LoadState<InterfaceItem[]> | null;
  /** 「もう一度読み込む」。押したボタンが消えるので、呼び出し側がペインの見出しへフォーカスを移す */
  onReloadCatalog: () => void;
  /**
   * 送信中か。作るの表示の外（MainScreen）で持つ（peer-group.md §2.6.1 (2)）。
   * 送信中に表示を離れて開き直しても「作っています…」のまま開き、二重に送らないため
   */
  submitting: boolean;
  /** 届いた失敗の内容。表示を離れた後に届いた失敗も、開き直した時に出す（§2.6.1 (3)） */
  submitError: SubmitError | null;
  /** 確かめが通った本文を送る。送信中の印・成功・失敗の扱いは呼び出し側が持つ */
  onSubmit: (body: CreatePeerGroupRequest) => void;
  /** 送信のエラー表示を消す（次に「作る」を押した時。§2.6） */
  onDismissSubmitError: () => void;
  /** 「作れたか確かめる」の状態（API_UNREACHABLE の時だけ使う。§2.6.2）。下書きと同じく呼び出し側が持つ */
  createdCheck: CreatedCheck;
  /** 「作れたか確かめる」を押した。確かめている間の2回目は呼び出し側で無視する */
  onCheckCreated: () => void;
  onCancel: () => void;
  /** 詳細のペインの表示の読み上げ（10個を選んだ直後の1回だけ使う） */
  onAnnounce: (text: string) => void;
};

/** 欄のエラー。インターフェースのエラーは、出した時の一覧の状態が替わったら出さない（§2.5 の注） */
type FieldErrors = GroupFormCheck['errors'] & { interfacesAt: CatalogState | null };

const NO_ERRORS: FieldErrors = { name: null, purpose: null, interfaces: null, interfacesAt: null };

const TEN_ANNOUNCE = '10個を選びました。ほかを選ぶには、選んだものを外してください。';

export function catalogState(catalog: LoadState<InterfaceItem[]> | null): CatalogState {
  if (catalog === null || catalog.kind === 'loading') return 'loading';
  if (catalog.kind === 'error') return 'error';
  return catalog.data.length === 0 ? 'empty' : 'ok';
}

export function GroupCreateView({
  draft,
  onDraftChange,
  catalog,
  onReloadCatalog,
  submitting,
  submitError,
  onSubmit,
  onDismissSubmitError,
  createdCheck,
  onCheckCreated,
  onCancel,
  onAnnounce,
}: Props) {
  const [errors, setErrors] = useState<FieldErrors>(NO_ERRORS);
  const formRef = useRef<HTMLFormElement>(null);

  const state = catalogState(catalog);
  const items = catalog?.kind === 'ok' ? catalog.data : [];
  const picked = new Set(draft.interfaceIds);
  const full = draft.interfaceIds.length >= INTERFACES_MAX;
  const interfaceError = errors.interfaces !== null && errors.interfacesAt === state ? errors.interfaces : null;
  // 名前の重複（409。peer-group.md §7.5）。ふつうは名前の欄のエラーに出し、送信のエラー表示（role="alert"）は空にする
  const nameTakenField = submitError?.nameTaken === 'field' ? submitError : null;
  const alertError = nameTakenField === null ? submitError : null;
  const nameMessage = errors.name ?? (nameTakenField ? `${nameTakenField.message}。${nameTakenField.hint}` : null);
  const nameInvalid = errors.name !== null || submitError?.nameTaken !== undefined;

  // 名前の重複が届いたら、直す所（名前の欄）へフォーカスを移す（§7.5）
  useEffect(() => {
    if (nameTakenField !== null) formRef.current?.querySelector<HTMLElement>('#group-name')?.focus();
  }, [nameTakenField]);

  /** 下書きを変える。出ているエラーだけを確かめ直し、直っていれば消す（新しいエラーは出さない。§2.4） */
  function change(next: GroupDraft) {
    onDraftChange(next);
    // 名前の重複のエラーは、名前を書き換えたら消す（§7.5）
    if (submitError?.nameTaken !== undefined && next.name !== draft.name) onDismissSubmitError();
    setErrors((e) => {
      if (e.name === null && e.purpose === null && e.interfaces === null) return e;
      const check = validateGroupForm(next, state).errors;
      return {
        name: e.name === null ? null : check.name,
        purpose: e.purpose === null ? null : check.purpose,
        interfaces: e.interfaces === null ? null : check.interfaces,
        interfacesAt: e.interfacesAt,
      };
    });
  }

  function toggleInterface(id: string, checked: boolean) {
    const nextIds = checked ? [...draft.interfaceIds, id] : draft.interfaceIds.filter((x) => x !== id);
    change({ ...draft, interfaceIds: nextIds });
    // 10個目を選んだ直後に1回だけ読み上げ、1つ外したら空にする（§2.3）
    if (checked && nextIds.length === INTERFACES_MAX) onAnnounce(TEN_ANNOUNCE);
    else if (!checked && draft.interfaceIds.length === INTERFACES_MAX) onAnnounce('');
  }

  function focusField(focus: GroupFormFocus) {
    const form = formRef.current;
    if (!form) return;
    const target: Record<GroupFormFocus, string> = {
      name: '#group-name',
      purpose: '#group-purpose',
      'interface-first': '.interface-option input:not([disabled])',
      'interface-error': '#interface-error',
      'interface-reload': '.interface-picker .button-retry',
    };
    form.querySelector<HTMLElement>(target[focus])?.focus();
  }

  function submit() {
    // 送信中の2回目の操作は何もしない（POST は1回。PG-2-22）。描画の間の連打は呼び出し側の ref でも止める
    if (submitting) return;
    onDismissSubmitError();
    const check = validateGroupForm(draft, state);
    if (check.focus !== null) {
      setErrors({ ...check.errors, interfacesAt: check.errors.interfaces === null ? null : state });
      // エラーの文言が入った後に移す（読み上げで欄の説明と一緒に読ませるため）
      const focus = check.focus;
      setTimeout(() => focusField(focus), 0);
      return;
    }
    setErrors(NO_ERRORS);
    const body: CreatePeerGroupRequest = {
      name: draft.name.trim(),
      purpose: normalizePurpose(draft.purpose),
      // 選んだ順ではなく一覧の順で送る
      interfaceIds: items.filter((i) => picked.has(i.id)).map((i) => i.id),
    };
    onSubmit(body);
  }

  const nameCount = countChars(draft.name);
  const purposeCount = countChars(normalizePurpose(draft.purpose));

  return (
    <form
      className="group-form"
      noValidate
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className="form-lead">
        目的や志でつながる仲間の集まりを作ります。作ったあなたが最初のメンバーになり、ほかのピアを誘えます。作ると、ほかの全員のお知らせに届きます。同じ名前のピアグループは作れません。
      </p>
      <div className="form-alert" role="alert">
        {alertError && (
          <>
            <p className="form-alert__message">{alertError.message}</p>
            <p className="form-alert__hint">{alertError.hint}</p>
            {alertError.unknownResult && (
              <>
                <button
                  type="button"
                  className="button-sub form-check"
                  // 確かめている間も disabled にしない（押したボタンからフォーカスが外れるため。§2.6.2）
                  aria-disabled={createdCheck === 'checking' ? 'true' : undefined}
                  onClick={() => {
                    if (createdCheck !== 'checking') onCheckCreated();
                  }}
                >
                  作れたか確かめる
                </button>
                {/* 常に置き、中身だけ入れ替える（入れ替えが読み上げられるように） */}
                <p className="form-check-result" role="status">
                  {createdCheckText(createdCheck, alertError.sentName, alertError.nameTaken !== undefined)}
                </p>
              </>
            )}
          </>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="group-name" className="form-field__label">
          名前（{NAME_MAX}文字まで）
        </label>
        <input
          id="group-name"
          className="form-field__input"
          type="text"
          autoComplete="off"
          aria-describedby="group-name-count group-name-error"
          aria-invalid={nameInvalid ? 'true' : undefined}
          value={draft.name}
          onChange={(e) => change({ ...draft, name: e.target.value })}
        />
        <CharCount id="group-name-count" count={nameCount} max={NAME_MAX} />
        <FieldError id="group-name-error" message={nameMessage} />
      </div>

      <div className="form-field">
        <label htmlFor="group-purpose" className="form-field__label">
          目的・志（{PURPOSE_MAX}文字まで。改行できます）
        </label>
        <textarea
          id="group-purpose"
          className="form-field__input form-field__textarea"
          rows={4}
          aria-describedby="group-purpose-count group-purpose-error"
          aria-invalid={errors.purpose !== null ? 'true' : undefined}
          value={draft.purpose}
          onChange={(e) => change({ ...draft, purpose: e.target.value })}
        />
        <CharCount id="group-purpose-count" count={purposeCount} max={PURPOSE_MAX} />
        <FieldError id="group-purpose-error" message={errors.purpose} />
      </div>

      <fieldset
        className="interface-picker"
        aria-describedby="interface-picked interface-error"
        aria-invalid={interfaceError !== null && state === 'ok' ? 'true' : undefined}
      >
        <legend>インターフェース（1〜{INTERFACES_MAX}個）</legend>
        <p id="interface-picked" className="interface-picker__picked">
          グループがつながるもとにする、思い・技術・活動を選びます。
          {draft.interfaceIds.length === 0
            ? 'まだ選んでいません。'
            : `今 ${draft.interfaceIds.length}個を選んでいます。`}
          {full && `${INTERFACES_MAX}個まで選べます。ほかを選ぶには、選んだものを外してください。`}
        </p>
        <StatusView
          state={catalog?.kind === 'error' ? catalog.state : state === 'loading' ? 'checking' : 'idle'}
          message={catalog?.kind === 'error' ? catalog.message : 'インターフェースを読み込み中…'}
          hint={catalog?.kind === 'error' ? RETRY_HINT : undefined}
        />
        {catalog?.kind === 'error' && (
          <button
            type="button"
            className="button-retry"
            aria-describedby={interfaceError !== null ? 'interface-error' : undefined}
            onClick={onReloadCatalog}
          >
            {RETRY_LABEL}
          </button>
        )}
        {state === 'empty' && (
          <p className="interface-picker__empty">
            選べるインターフェースがありません。開発担当の方に確認してください。
          </p>
        )}
        {state === 'ok' &&
          INTERFACE_CATEGORIES.map(({ category, label }) => {
            const list = items.filter((i) => i.category === category);
            if (list.length === 0) return null;
            return (
              <fieldset key={category} className="interface-picker__group">
                <legend data-category={category}>{label}</legend>
                <div className="interface-picker__options">
                  {list.map((i) => {
                    const checked = picked.has(i.id);
                    // 10個を選んだら、選んでいないものは選べなくする（11個目は選べない。§2.5 の注）
                    const disabled = !checked && full;
                    return (
                      <label key={i.id} className="interface-option" data-category={category}>
                        <input
                          type="checkbox"
                          value={i.id}
                          checked={checked}
                          disabled={disabled}
                          onChange={(e) => toggleInterface(i.id, e.target.checked)}
                        />{' '}
                        {i.name}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
        <FieldError id="interface-error" message={interfaceError} focusable />
      </fieldset>

      <div className="form-actions">
        <button
          type="submit"
          className="button-main"
          // 送信中も disabled にしない（押したボタンからフォーカスが外れるため。app-shell.md §5）
          aria-disabled={submitting ? 'true' : undefined}
        >
          {submitting ? '作っています…' : '作る'}
        </button>
        <button
          type="button"
          className="button-sub"
          // 送信中は押せない（送った後に取り消す API が無く、やめたつもりのグループが後からできるため。§2.6.1 (1)）
          aria-disabled={submitting ? 'true' : undefined}
          onClick={() => {
            if (!submitting) onCancel();
          }}
        >
          やめる
        </button>
      </div>
    </form>
  );
}

function CharCount({ id, count, max }: { id: string; count: number; max: number }) {
  const over = count > max;
  return (
    <p id={id} className={over ? 'char-count char-count--over' : 'char-count'}>
      {count} / {max}文字{over && `（${max}文字を超えています）`}
    </p>
  );
}

function FieldError({ id, message, focusable = false }: { id: string; message: string | null; focusable?: boolean }) {
  return (
    <p id={id} className="field-error" tabIndex={focusable ? -1 : undefined}>
      {message !== null && (
        <>
          <span className="field-error__icon" aria-hidden="true">
            ×
          </span>
          {message}
        </>
      )}
    </p>
  );
}
