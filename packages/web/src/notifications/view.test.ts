// お知らせの表示用の形の純関数のテスト（Sprint 2 の2種類）。受入条件 PG-3-21・PG-3-24・PG-4-22 の前提
// Sprint 3 サイクル1 のテスト設計で読み替えた（sprint-3.md「Sprint 0〜2 の受入条件の読み替え」）:
//   - お知らせの形を openapi 0.4.0 に（actionRequired を足し、group_created は invitation を持たない）。「返事待ち」の印と返事の操作は actionRequired で決まる
//   - PG-3-22 の置き換え（FB2-6-20）で idsToMarkRead とそのテストを消した（一覧を出してもまとめて既読にしない。開いた1件だけ。view-s3.test.ts の shouldMarkReadOnOpen）
//   - PG-3-24 の知らない種類の例を connection_request（Sprint 3 で知っている種類になる）から group_left（11種以外）に替えた
//   - Sprint 3 の11種・3つ目の引数 myId は view-s3.test.ts
// 仕様: docs/design/ui/notifications.md §2.2（印・種類・本文・人数・返事・状態・見る）・§3.1（既読にするもの）・§7
// 関数の名前は画面仕様の例（noticeView・idsToMarkRead）のとおり。置き場所 src/notifications/view.ts と戻り値の形はテストで仮に決めた:
//   noticeView(n, now) → { badges: string[]; kindLabel: string; time: string; text: string; sub: string | null;
//                          actions: boolean; status: string | null; groupButton: string | null }
//     actions は「参加する」「辞退する」を出すか。status は返事をした後の状態の文。groupButton は「「◯◯」を見る」の文言
//   idsToMarkRead(notifications) → string[][]（既読にする id を、応答の順のまま100件ずつに分けたもの。0件なら []）
import { describe, expect, it } from 'vitest';
import { LEGACY_WORD } from '../test/legacy-names';
import { noticeView } from './view';

const NOW = new Date('2026-10-27T03:00:00.000Z');

type Status = 'pending' | 'accepted' | 'declined';

const NAKAMURA = { id: 'aaaaaaaa-0000-4000-8000-000000000011', name: '中村 健太', affiliation: '', subnet: 'IT' };
const HARADA = { id: 'aaaaaaaa-0000-4000-8000-000000000012', name: '原田 颯太', affiliation: '', subnet: 'IT' };

function created(id: string, read: boolean) {
  return {
    id,
    kind: 'group_created',
    createdAt: '2026-10-26T09:30:00.000Z',
    read,
    actionRequired: false,
    group: { id: 'bbbbbbbb-0000-4000-8000-000000000021', name: '試合の日をもっと楽しく', memberCount: 2 },
    actor: NAKAMURA,
  };
}

function invitation(id: string, status: Status, read: boolean) {
  return {
    id,
    kind: 'group_invitation',
    createdAt: '2026-10-26T23:00:00.000Z',
    read,
    actionRequired: status === 'pending',
    group: { id: 'bbbbbbbb-0000-4000-8000-000000000022', name: 'まちの実証実験ラボ', memberCount: 3 },
    actor: HARADA,
    invitation: { id: 'eeeeeeee-0000-4000-8000-000000000031', status },
  };
}

type View = ReturnType<typeof noticeView>;

function view(n: unknown): View {
  return noticeView(n as Parameters<typeof noticeView>[0], NOW);
}

describe('noticeView（notifications.md §2.2・§7）', () => {
  it('PG-3: 新しいピアグループ（未読）→ 印「未読」・種類「新しいピアグループ」・日時・本文・人数・「見る」、返事なし（PG-3-21）', () => {
    const v = view(created('n1', false));
    expect(v.badges).toEqual(['未読']);
    expect(v.kindLabel).toBe('新しいピアグループ');
    expect(v.time).toBe('10月26日 18:30');
    expect(v.text).toBe('中村 健太さんが、ピアグループ「試合の日をもっと楽しく」を作りました。');
    expect(v.sub).toBe('メンバー 2人');
    expect(v.actions).toBe(false);
    expect(v.status).toBeNull();
    expect(v.groupButton).toBe('「試合の日をもっと楽しく」を見る');
  });

  it('PG-3: 新しいピアグループ（既読）→ 印なし（PG-3-21）', () => {
    expect(view(created('n1', true)).badges).toEqual([]);
  });

  it('PG-4: 返事待ちの誘い（未読）→ 印「未読」「返事待ち」・種類「誘い」・本文、返事の操作あり、状態の文なし（PG-3-21・PG-4-22）', () => {
    const v = view(invitation('n2', 'pending', false));
    expect(v.badges).toEqual(['未読', '返事待ち']);
    expect(v.kindLabel).toBe('誘い');
    expect(v.time).toBe('10月27日 8:00');
    expect(v.text).toBe('原田 颯太さんが、あなたをピアグループ「まちの実証実験ラボ」に誘っています。');
    expect(v.sub).toBe('メンバー 3人');
    expect(v.actions).toBe(true);
    expect(v.status).toBeNull();
    expect(v.groupButton).toBe('「まちの実証実験ラボ」を見る');
  });

  it('PG-4: 返事待ちの誘いが既読でも、印「返事待ち」と返事の操作は出る（PG-4-22）', () => {
    const v = view(invitation('n2', 'pending', true));
    expect(v.badges).toEqual(['返事待ち']);
    expect(v.actions).toBe(true);
  });

  it('PG-4: 承認済みの誘い → 返事の操作なし、状態「「まちの実証実験ラボ」に参加しました」、本文は同じ（PG-4-22）', () => {
    const v = view(invitation('n2', 'accepted', true));
    expect(v.badges).toEqual([]);
    expect(v.actions).toBe(false);
    expect(v.status).toBe('「まちの実証実験ラボ」に参加しました');
    expect(v.text).toBe('原田 颯太さんが、あなたをピアグループ「まちの実証実験ラボ」に誘っています。');
  });

  it('PG-4: 辞退済みの誘い → 返事の操作なし、状態「「まちの実証実験ラボ」への誘いを辞退しました」（PG-4-22）', () => {
    const v = view(invitation('n2', 'declined', true));
    expect(v.actions).toBe(false);
    expect(v.status).toBe('「まちの実証実験ラボ」への誘いを辞退しました');
  });

  it('PG-3: 知らない種類（group_left。Sprint 3 の11種以外）→ 種類「お知らせ」・本文「この種類のお知らせは、今の画面では表示できません。」、人数・「見る」・返事なし（PG-3-24）', () => {
    const v = view({ ...created('n3', false), kind: 'group_left' });
    expect(v.kindLabel).toBe('お知らせ');
    expect(v.text).toBe('この種類のお知らせは、今の画面では表示できません。');
    expect(v.sub).toBeNull();
    expect(v.groupButton).toBeNull();
    expect(v.actions).toBe(false);
    expect(v.badges).toEqual(['未読']);
    expect(v.time).toBe('10月26日 18:30');
  });

  it('PG-3: 知らない種類で group・actor・invitation が無い形でも例外にならない（PG-3-24）', () => {
    const v = view({ id: 'n4', kind: 'something_new', createdAt: '2026-10-26T09:30:00.000Z', read: true });
    expect(v.kindLabel).toBe('お知らせ');
    expect(v.text).toBe('この種類のお知らせは、今の画面では表示できません。');
    expect(v.badges).toEqual([]);
  });

  it('PG-3: 本文・状態・「見る」の文言に旧名・「ホップ」を含まない（PG-1-07）', () => {
    for (const n of [created('a', false), invitation('b', 'pending', false), invitation('c', 'accepted', true)]) {
      const v = view(n);
      for (const s of [v.text, v.status ?? '', v.groupButton ?? '', v.kindLabel, ...v.badges]) {
        expect(s).not.toContain(LEGACY_WORD);
        expect(s).not.toContain('ホップ');
      }
    }
  });
});
