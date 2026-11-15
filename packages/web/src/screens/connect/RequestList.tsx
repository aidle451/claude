// ピアグループの詳細の「接続の申請」の一覧（connections.md §6。PG-7-32・PG-7-33・PG-7-37）。誰が見ても出す。
// 賛否・取り消しの 200 は応答でその項目を替え、終わった項目は次に詳細を取り直すまで残す（呼び出し側が足し戻す）
import { ERROR_CODE, type GroupConnectionRequest, type PeerGroupDetail } from '@scb/shared';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../../api/client';
import { respondToGroupConnectionRequest } from '../../api/connections';
import {
  type ActionError,
  errorCode,
  isAlreadySettled,
  plainError,
  retryLaterError,
} from '../../connections/action-error';
import { endLabel, involvesMeAsPeer, stageLine, voteLines } from '../../connections/view';
import { formatJpDateTime } from '../../format/date';
import { shouldRefreshSearchAfterError } from '../../search/refresh-on-error';
import type { ApiGuard } from '../api-guard';

type Action = 'approve' | 'reject' | 'cancel';

type CardState = { busy: Action | null; error: ActionError | null; result: string | null };

const NO_CARD: CardState = { busy: null, error: null, result: null };

const ENDED_NOTE = 'この申請はすでに終わっています（成立・不成立・取り消しのどれか）。';
// 404 は終わったのか消えたのかが分からないので、別の文にする（connections.md §10.1）
const MISSING_NOTE = 'この申請は見つかりませんでした（もう終わっているか、無くなっています）。';
const UNDECIDED = '全員が賛否を済ませましたが、賛成・反対のどちらも半数を超えなかったため、今は決まりません。';

type Props = {
  guard: ApiGuard;
  selfId: string;
  /** 出す申請（応答の順。手元で終わった項目を含む） */
  requests: readonly GroupConnectionRequest[];
  now: Date;
  /** 賛否・取り消しの応答でその項目を替える（終わった項目は取り直しの後も残す） */
  onUpdated: (request: GroupConnectionRequest) => void;
  /** 詳細の静かな取り直し（成功は新しい詳細、失敗は null） */
  refresh: () => Promise<PeerGroupDetail | null>;
  /** 接続が成立した（図の静かな取り直し） */
  onConnected: () => void;
  /** 件数を取り直す（GET /me） */
  refreshCount: () => void;
  /**
   * 自分というピアが端にいる申請の取り消し・承認・辞退が成功した、または 409・404 で失敗した（探した結果を探し直す。search.md §5）。
   * 失敗の時も呼ぶので、応答の中身を前提にしない。メンバーとしての賛否では呼ばない
   */
  onRelationChanged: () => void;
};

/** 申請する側の段階の側がピア（あなた）か。ボタンの文言が「承認する」「辞退する」になる（§5） */
function peerSide(r: GroupConnectionRequest): boolean {
  return (r.votes.side === 'from' ? r.from : r.to).kind === 'peer';
}

/** 賛否の 200 の後の結果の文（§6.2） */
export function voteResultText(prev: GroupConnectionRequest, res: GroupConnectionRequest, action: Action): string {
  if (action === 'cancel') return '申請を取り消しました。';
  if (peerSide(prev)) {
    if (action === 'reject') return '辞退しました。';
    return res.status === 'accepted' ? '承認しました。接続が成立しました。' : '承認しました。';
  }
  const base = action === 'approve' ? '賛成しました。' : '反対しました。';
  if (res.status === 'accepted') return `${base}接続が成立しました。`;
  if (res.status === 'declined') {
    return prev.stage === 'from'
      ? `${base}反対が半数を超え、取りやめになりました。`
      : `${base}反対が半数を超え、成立しませんでした。`;
  }
  if (prev.stage === 'from' && res.stage === 'to') {
    const to = res.to.kind === 'group' ? `「${res.to.group.name}」` : `${res.to.peer.name}さん`;
    return `${base}賛成が半数を超え、${to}に届きました。`;
  }
  const left = res.votes.memberCount - res.votes.approvals - res.votes.rejections;
  return left <= 0 ? `${base}${UNDECIDED}` : base;
}

export function RequestList({
  guard,
  selfId,
  requests,
  now,
  onUpdated,
  refresh,
  onConnected,
  refreshCount,
  onRelationChanged,
}: Props) {
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const [note, setNote] = useState('');
  const [focus, setFocus] = useState<{ id: string | null; n: number } | null>(null);
  const busyRef = useRef(new Set<string>());
  const mounted = useRef(true);
  const listRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // 成功の結果の文へ（id）、または一覧の直後の文へ（null）フォーカスを移す
  // フォーカスは描画と同じ時点で移す（useLayoutEffect）。useEffect だと、結果の文が画面に入った後、フォーカスが移るまでに
  // 間が空くことがあり、その間は文だけ見えてフォーカスが元のまま（全件のテストで5回に1回落ちた原因。sprint-3-C1-dev-web-fix.md）
  useLayoutEffect(() => {
    if (focus === null) return;
    const root = listRef.current;
    const el =
      focus.id === null
        ? root?.querySelector<HTMLElement>('.request-list__note')
        : root?.querySelector<HTMLElement>(`[data-request-id="${focus.id}"] .request-card__result`);
    el?.focus();
  }, [focus]);

  function setCard(id: string, next: Partial<CardState>) {
    setCards((m) => ({ ...m, [id]: { ...(m[id] ?? NO_CARD), ...next } }));
  }

  async function act(r: GroupConnectionRequest, action: Action) {
    if (busyRef.current.has(r.id)) return;
    busyRef.current.add(r.id);
    setNote('');
    setCard(r.id, { busy: action, error: null, result: null });
    try {
      const res = await guard(respondToGroupConnectionRequest(r.id, action));
      // 自分（ピア）が端の申請の取り消し・承認・辞退だけ探し直す。メンバーとしての賛否では探し直さない（search.md §5）。
      // 探し直し・件数・図の取り直しは、応答の前に詳細を離れていても呼ぶ（search.md §9）
      if (involvesMeAsPeer(res, selfId)) onRelationChanged();
      if (action !== 'cancel') refreshCount();
      // 成立した時だけ図を取り直す。詳細は取り直さない（項目と結果の文が消えるため。§6.2）
      if (res.status === 'accepted') onConnected();
      if (!mounted.current) return;
      onUpdated(res);
      setCard(r.id, { busy: null, error: null, result: voteResultText(r, res, action) });
      setFocus((f) => ({ id: r.id, n: (f?.n ?? 0) + 1 }));
    } catch (e) {
      if (isUnauthorized(e)) return;
      // 失敗には応答が無いので、押す前の項目の向きで分ける。同じ approve・reject の API に、本人としての承認・辞退と
      // メンバーとしての賛否の両方があり、賛否はどの失敗でも探し直さない（search.md §5）
      if (involvesMeAsPeer(r, selfId) && shouldRefreshSearchAfterError(e)) onRelationChanged();
      if (!mounted.current) return;
      // 404（申請がもう無い）も 409 と同じく、グループの詳細を静かに取り直す（T5-3-20 (2)(3)）
      if (isAlreadySettled(e, [ERROR_CODE.ALREADY_VOTED, ERROR_CODE.REQUEST_NOT_PENDING])) {
        setCard(r.id, { busy: null, error: plainError(e) });
        const d = await refresh();
        if (!mounted.current || d === null) return;
        // 終わっていて取り直しの一覧から消えた時は、足し戻さず、一覧の直後の文で伝える（PG-7-37）
        if (!d.connectionRequests.some((x) => x.id === r.id)) {
          setNote(errorCode(e).status === 404 ? MISSING_NOTE : ENDED_NOTE);
          setFocus((f) => ({ id: null, n: (f?.n ?? 0) + 1 }));
        }
        return;
      }
      setCard(r.id, { busy: null, error: retryLaterError(e) });
    } finally {
      busyRef.current.delete(r.id);
      setCard(r.id, { busy: null });
    }
  }

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <section className="detail__section request-section" aria-labelledby="requests-title" ref={listRef}>
      <h4 id="requests-title" className="detail__heading">
        {requests.length === 0 ? '接続の申請' : `接続の申請（返事待ち ${pendingCount}件）`}
      </h4>
      {/* 読み上げ領域にしない（フォーカスの移動で1回だけ読ませる。§6.2） */}
      <p className="request-list__note" tabIndex={-1}>
        {note}
      </p>
      {requests.length === 0 ? (
        <p className="value-unset">返事待ちの接続の申請はありません。</p>
      ) : (
        <ul className="request-list" aria-label="接続の申請">
          {requests.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              selfId={selfId}
              now={now}
              state={cards[r.id] ?? NO_CARD}
              onAct={(action) => void act(r, action)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

type CardProps = {
  request: GroupConnectionRequest;
  selfId: string;
  now: Date;
  state: CardState;
  onAct: (action: Action) => void;
};

function RequestCard({ request: r, selfId, now, state, onAct }: CardProps) {
  const pending = r.status === 'pending';
  const busy = state.busy !== null;
  const aria = busy ? ('true' as const) : undefined;
  const asPeer = peerSide(r);
  const requester = r.requestedBy.id === selfId ? 'あなた' : `${r.requestedBy.name}さん`;
  const mine = r.requestedBy.id === selfId;
  return (
    <li className="request-card" data-request-id={r.id}>
      <p className="request-card__title">
        {endLabel(r.from, selfId)}
        <span className="visually-hidden">から</span>
        <span aria-hidden="true"> → </span>
        {endLabel(r.to, selfId)}
        <span className="visually-hidden">への申請</span>
      </p>
      <p className="request-card__by">
        {requester}が申請・<time dateTime={r.createdAt}>{formatJpDateTime(r.createdAt, now)}</time>
      </p>
      {r.message !== '' && (
        <blockquote className="connect__message">
          <span className="connect__message-label">メッセージ: </span>
          {r.message}
        </blockquote>
      )}
      {pending && <p className="votes__stage">{stageLine(r, selfId)}</p>}
      {/* 終わった申請も同じ関数（決まった時の賛否の数だけを返す。notifications.md §9.1。FB3-3） */}
      {voteLines(r, selfId).length > 0 && (
        <div className="votes">
          {/* 行の間に空白を置き、文字として続けて読んだ時に行がつながらないようにする */}
          {voteLines(r, selfId).map((line, i) => (
            <Fragment key={i}>
              {i > 0 && ' '}
              <p className="votes__line">{line}</p>
            </Fragment>
          ))}
        </div>
      )}
      <div className="request-card__alert" role="alert">
        {state.error && (
          <>
            <p className="request-card__alert-message">{state.error.message}</p>
            {state.error.hint !== null && <p className="request-card__alert-hint">{state.error.hint}</p>}
          </>
        )}
      </div>
      <p className="request-card__result" tabIndex={-1}>
        {state.result ?? ''}
      </p>
      {pending && r.votes.canVote && (
        <>
          <div className="connect__buttons">
            <button
              type="button"
              className="button-main"
              aria-disabled={aria}
              onClick={() => !busy && onAct('approve')}
            >
              {state.busy === 'approve'
                ? asPeer
                  ? '承認しています…'
                  : '賛成しています…'
                : asPeer
                  ? '承認する'
                  : '賛成する'}
            </button>
            <button type="button" className="button-sub" aria-disabled={aria} onClick={() => !busy && onAct('reject')}>
              {state.busy === 'reject'
                ? asPeer
                  ? '辞退しています…'
                  : '反対しています…'
                : asPeer
                  ? '辞退する'
                  : '反対する'}
            </button>
          </div>
          <p className="notice__reply-note">
            {asPeer ? '承認・辞退は、後から変えられません。' : '賛成・反対は、後から変えられません。'}
          </p>
        </>
      )}
      {pending && mine && (
        <div className="connect__buttons">
          <button type="button" className="button-sub" aria-disabled={aria} onClick={() => !busy && onAct('cancel')}>
            {state.busy === 'cancel' ? '取り消しています…' : '申請を取り消す'}
          </button>
        </div>
      )}
    </li>
  );
}
