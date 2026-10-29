// ピアグループを作るの送信と「作れたか確かめる」の状態（peer-group.md §2.6・§2.6.1・§2.6.2・§2.9）。
// 下書き・送信中の印・届いた失敗・確かめの結果は、作るの表示の部品の外（この hook を使うメイン画面）に持つ。
// 作るの表示を離れて開き直しても残すため（§2.6.1 (2)）
import type { CreatePeerGroupRequest, Network, PeerGroupDetail } from '@scb/shared';
import { useEffect, useRef, useState } from 'react';
import { isUnauthorized } from '../api/client';
import { createPeerGroup } from '../api/groups';
import { fetchNetwork } from '../api/peers';
import { useRequestTracker } from '../hooks/useRequestTracker';
import { type CreatedCheck, findCreatedGroup } from '../peer-group/created-check';
import type { GroupDraft } from '../peer-group/form';
import { type SubmitError, isNameTaken, nameTakenErrorOf, submitErrorOf } from '../peer-group/submit-result';
import type { ApiGuard } from './api-guard';

const EMPTY_DRAFT: GroupDraft = { name: '', purpose: '', interfaceIds: [] };

type Options = {
  guard: ApiGuard;
  selfId: string;
  /** 作れた（201）。下書きはこの hook が捨ててから呼ぶ */
  onCreated: (group: PeerGroupDetail) => void;
  /** 作れなかった（401 を除く）。エラー表示はこの hook が持ってから呼ぶ。name は送った名前 */
  onFailed: (err: unknown, name: string) => void;
  /**
   * 「作れたか確かめる」を取り始める時に呼ぶ。戻り値の関数に届いた network を渡すと、
   * 条件が合う時だけ図を作り直す（graph.md §4.2 の注。条件は図の側が持つ）
   */
  beginSelfNetwork: () => (data: Network) => void;
};

export type GroupCreate = {
  draft: GroupDraft;
  setDraft: (draft: GroupDraft) => void;
  submitting: boolean;
  submitError: SubmitError | null;
  createdCheck: CreatedCheck;
  /** 送る。送信中の2回目は何もしない（POST は1回。PG-2-22） */
  submit: (body: CreatePeerGroupRequest) => Promise<void>;
  /** 送信のエラー表示と「作れたか確かめる」の結果を消す（次に「作る」を押した時。送る前の確かめで止まった時も） */
  dismissError: () => void;
  /** 「作れたか確かめる」。確かめている間の2回目は何もしない（要求は1回） */
  checkCreated: () => void;
  /** 「やめる」。下書きを捨てるので、その下書きの送信のエラー表示と確かめも捨てる */
  discard: () => void;
};

export function useGroupCreate({ guard, selfId, onCreated, onFailed, beginSelfNetwork }: Options): GroupCreate {
  const [draft, setDraft] = useState<GroupDraft>(EMPTY_DRAFT);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<SubmitError | null>(null);
  // state は次の描画まで反映されないため、二重送信の判定は ref で行う（PG-2-22）
  const submittingRef = useRef(false);
  const [createdCheck, setCreatedCheck] = useState<CreatedCheck>('idle');
  // 確かめている間の2回目の押下を、次の描画を待たずに止める（要求は1回）
  const checkingRef = useRef(false);
  // 直前の送信が「作れたかどうか分からない」失敗だった時の、送った名前（名前の重複の出し分け。peer-group.md §7.5）
  const lastUnknownNameRef = useRef<string | null>(null);
  // 作るの送信。画面を離れた（ログアウトした）後に届いた応答を捨てるためだけに使う（§2.6.1 の補足）
  const createRequests = useRequestTracker();
  // 「作れたか確かめる」。次に「作る」を押した後・画面を離れた後に届いた応答を捨てる
  const checkRequests = useRequestTracker();

  useEffect(
    () => () => {
      createRequests.cancel();
      checkRequests.cancel();
    },
    [createRequests, checkRequests],
  );

  function dismissError() {
    setSubmitError(null);
    checkRequests.cancel();
    checkingRef.current = false;
    setCreatedCheck('idle');
  }

  function finish() {
    submittingRef.current = false;
    setSubmitting(false);
  }

  async function submit(body: CreatePeerGroupRequest) {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    // 表示の部品も送る前に消しているが、送信の側でも必ず消す（条件を付けない。送る前の確かめで止まった時の守りと二重にするため）
    dismissError();
    const isCurrent = createRequests.start();
    let group: PeerGroupDetail;
    try {
      group = await guard(createPeerGroup(body));
    } catch (err) {
      // ログアウトした後の応答は捨てる。401 はアプリ全体がログイン画面へ戻す
      if (!isCurrent()) return;
      finish();
      if (!isUnauthorized(err)) {
        const failed = isNameTaken(err)
          ? nameTakenErrorOf(err, body.name, lastUnknownNameRef.current === body.name)
          : submitErrorOf(err, body.name);
        lastUnknownNameRef.current = failed.unknownResult && !failed.nameTaken ? body.name : null;
        setSubmitError(failed);
        onFailed(err, body.name);
      }
      return;
    }
    if (!isCurrent()) return;
    finish();
    lastUnknownNameRef.current = null;
    // 届いた時の表示によらず下書きを捨てる（§2.9）
    setDraft(EMPTY_DRAFT);
    onCreated(group);
  }

  /**
   * 図の中心によらず自分を中心にした network を1回呼び、送った名前で判定する（§2.6.2）。
   * 作った人は必ずメンバーで、自分は必ず範囲内なので、作れていれば必ず groups に入る
   */
  function checkCreated() {
    if (submitError === null || checkingRef.current) return;
    const sentName = submitError.sentName;
    checkingRef.current = true;
    const isCurrent = checkRequests.start();
    const adoptGraph = beginSelfNetwork();
    setCreatedCheck('checking');
    guard(fetchNetwork(selfId)).then(
      (data: Network) => {
        if (!isCurrent()) return;
        checkingRef.current = false;
        setCreatedCheck(findCreatedGroup(data, sentName, selfId) ? 'found' : 'not-found');
        adoptGraph(data);
      },
      (err: unknown) => {
        if (!isCurrent()) return;
        checkingRef.current = false;
        // 失敗の時は図を変えない（図をエラーにしない）。401 はアプリ全体がログイン画面へ戻す
        if (!isUnauthorized(err)) setCreatedCheck('failed');
      },
    );
  }

  function discard() {
    setDraft(EMPTY_DRAFT);
    dismissError();
  }

  return { draft, setDraft, submitting, submitError, createdCheck, submit, dismissError, checkCreated, discard };
}
