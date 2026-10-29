// 仲間を誘う（peer-group.md §4）。メンバーだけに出す <details>。
// 誘える人 = GET /peers の全員からメンバーを除いた人。絞り込み・件数・サブネットごとの見出しはログイン画面と同じ部品を使う
import { ERROR_CODE, type GroupInvitation, type PeerGroupDetail, type PeerSummary } from '@scb/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { focusCentered } from './focus-targets';
import { ApiClientError } from '../api/client';
import { PeerFilterField, PeerOptionGroups } from '../components/PeerPicker';
import { StatusView } from '../components/StatusView';
import { statusFromError } from '../connection-status';
import { usePeerFilter } from '../hooks/usePeerFilter';
import { type LoadState, RETRY_HINT, RETRY_LABEL } from '../load-state';

/** 誘える人（全員からメンバーを除く。自分はメンバーなので必ず除かれる）。応答の順のまま */
export function invitablePeers(all: readonly PeerSummary[], members: readonly { id: string }[]): PeerSummary[] {
  const memberIds = new Set(members.map((m) => m.id));
  return all.filter((p) => !memberIds.has(p.id));
}

/** 返事待ちの接続の申請があって誘えない時の補足（peer-group.md §7.3。PG-7-35 (1)） */
const PENDING_WITH_GROUP_HINT =
  'この人とこのピアグループの間の接続の申請が終わる（成立・不成立・取り消し）と、誘えます。';

/** 断られた理由が文言で分かる応答（補足を付けない。§4.3） */
function isRefusal(err: unknown): boolean {
  return err instanceof ApiClientError && (err.status === 409 || err.status === 403 || err.status === 404);
}

export type InviteProps = {
  /** pendingInvitations は返事待ちの誘い（Sprint 3。無ければ空とみなす） */
  group: Pick<PeerGroupDetail, 'id' | 'members'> & Partial<Pick<PeerGroupDetail, 'pendingInvitations'>>;
  /** 最初から開いておくか（作った直後。開いた状態で <summary> にフォーカスを移す。§4.5） */
  initialOpen: boolean;
  /** 誘う相手の候補（GET /peers）。まだ読んでいなければ null */
  peers: LoadState<PeerSummary[]> | null;
  /** 一覧がまだ無い・失敗した時に読み込む */
  onLoadPeers: () => void;
  onInvite: (groupId: string, peerId: string) => Promise<GroupInvitation>;
  /** 誘えた（201）。返事待ちの誘いの一覧に応答から足す（peer-group.md §7.2） */
  onInvited?: (invitation: GroupInvitation) => void;
};

type Feedback = { kind: 'done'; text: string } | { kind: 'error'; message: string; hint: string | null } | null;

export function InvitePanel({ group, initialOpen, peers, onLoadPeers, onInvite, onInvited }: InviteProps) {
  const [open, setOpen] = useState(initialOpen);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<ReadonlySet<string>>(() => new Set());
  const [feedback, setFeedback] = useState<Feedback>(null);
  // 送信中の2回目の操作を止める印（state は次の描画まで反映されないため ref でも持つ）
  const sendingRef = useRef(false);
  const summaryRef = useRef<HTMLElement>(null);

  // 作った直後は開いた状態で出し、フォーカスを <summary> へ移す（「作る → すぐ誘う」。§4.5）
  useEffect(() => {
    if (!initialOpen) return;
    // 上に案内と作った内容、下に絞り込みと一覧の始まりが見えるよう、真ん中まで送ってから移す
    focusCentered(summaryRef.current);
    onLoadPeers();
    // 開いた時の1回だけ行う
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const all = useMemo(() => (peers?.kind === 'ok' ? peers.data : []), [peers]);
  const candidates = useMemo(() => invitablePeers(all, group.members), [all, group.members]);
  const { filter, setFilter, matched, announcedCount } = usePeerFilter(candidates);
  // 返事待ちの人（詳細の pendingInvitations の相手と、この表示で誘えた人・先に誘われていた人）。行は選べない（§7.3）
  const pendingIds = useMemo(() => {
    const ids = new Set((group.pendingInvitations ?? []).map((p) => p.to.id));
    for (const id of doneIds) ids.add(id);
    return ids;
  }, [group.pendingInvitations, doneIds]);
  // 全員がメンバーの時だけ入力欄を出さない。読み込み中・エラーの時も出す（作った直後の Tab の行き先。§7.4）
  const showFilter = !(peers?.kind === 'ok' && candidates.length === 0);

  function toggle(next: boolean) {
    setOpen(next);
    if (next && (peers === null || peers.kind === 'error')) onLoadPeers();
  }

  function reload() {
    // 押したボタンが読み込み中に消えるので、<details> の見出しの役の <summary> へフォーカスを移す（§4.4）
    summaryRef.current?.focus();
    onLoadPeers();
  }

  async function invite(peer: PeerSummary) {
    if (sendingRef.current || pendingIds.has(peer.id)) return;
    sendingRef.current = true;
    setBusyId(peer.id);
    setFeedback(null);
    try {
      const invitation = await onInvite(group.id, peer.id);
      setDoneIds((s) => new Set(s).add(peer.id));
      onInvited?.(invitation);
      setFeedback({ kind: 'done', text: `${peer.name}さんを誘いました。返事を待っています。` });
    } catch (err) {
      const message = statusFromError(err).message;
      const code = err instanceof ApiClientError ? err.code : '';
      // ほかのメンバーが先に誘っていた。その行を「返事待ち」にする（詳細は取り直さない。§7.3）
      if (code === ERROR_CODE.INVITATION_ALREADY_PENDING) setDoneIds((s) => new Set(s).add(peer.id));
      setFeedback({
        kind: 'error',
        message,
        hint:
          code === ERROR_CODE.PENDING_REQUEST_WITH_GROUP
            ? PENDING_WITH_GROUP_HINT
            : isRefusal(err)
              ? null
              : 'しばらくしてから、もう一度その人を押してください',
      });
    } finally {
      sendingRef.current = false;
      setBusyId(null);
    }
  }

  return (
    <details className="invite" open={open} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary className="invite__summary" ref={summaryRef}>
        仲間を誘う
      </summary>
      <div className="invite__body">
        <p className="invite__lead">誘われた人のお知らせに届き、その人が「参加する」を押すとメンバーになります。</p>
        {showFilter && (
          <PeerFilterField
            inputId="invite-filter"
            value={filter}
            onChange={setFilter}
            total={candidates.length}
            announcedCount={announcedCount}
            countPrefix="誘える人 "
            showCount={peers?.kind === 'ok'}
          />
        )}
        <StatusView
          state={peers?.kind === 'error' ? peers.state : peers?.kind === 'loading' ? 'checking' : 'idle'}
          message={peers?.kind === 'error' ? peers.message : '誘える人を読み込み中…'}
          hint={peers?.kind === 'error' ? RETRY_HINT : undefined}
        />
        {peers?.kind === 'error' && (
          <button type="button" className="button-retry" onClick={reload}>
            {RETRY_LABEL}
          </button>
        )}
        {peers?.kind === 'ok' && candidates.length === 0 && (
          <p className="login-empty">誘える人がいません（全員がメンバーです）</p>
        )}
        {/* 結果とエラーの読み上げ領域は常に置き、次に誘う操作を始めた時に両方を消す（§4.3） */}
        <p className="invite__result" role="status">
          {feedback?.kind === 'done' ? feedback.text : ''}
        </p>
        <div className="invite__error" role="alert">
          {feedback?.kind === 'error' && (
            <>
              <p className="invite__error-message">{feedback.message}</p>
              {feedback.hint !== null && <p className="invite__error-hint">{feedback.hint}</p>}
            </>
          )}
        </div>
        {peers?.kind === 'ok' && candidates.length > 0 && matched.length === 0 && (
          <p className="login-empty">「{filter}」に当てはまる人はいません</p>
        )}
        {peers?.kind === 'ok' && (
          <PeerOptionGroups
            peers={matched}
            view={(p) => {
              // 返事待ちの人は「返事待ち」で選べない（誘った直後も同じ見た目。§7.3）
              const pending = pendingIds.has(p.id);
              return {
                busy: busyId !== null || pending,
                sub: p.affiliation,
                action: busyId === p.id ? '誘っています…' : pending ? '返事待ち' : '誘う',
                actionDone: pending,
              };
            }}
            onSelect={(p) => void invite(p)}
          />
        )}
      </div>
    </details>
  );
}
