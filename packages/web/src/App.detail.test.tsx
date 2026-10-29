// 詳細ペインのテスト。受入条件 S1-3-20〜S1-3-24、S1-3-26（S1-3-25 は App.keyboard.test.tsx）
// 画面仕様: docs/design/ui/detail-pane.md。詳細の応答は test/fixtures.ts の DETAIL を差し替えて作る
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERR, UNREACHABLE_MESSAGE, deferred, json, stubMatchMedia } from './test/fake-api';
import { DETAIL, NAME, PATH, installLoggedIn } from './test/fixtures';
import { latestCy, personNodes, resetCreated } from './test/cy-registry';
import {
  detailPane,
  detailStatus,
  findDetailName,
  graphStatus,
  openMain,
  selectFromList,
  text,
  waitForCenter,
} from './test/screen';

vi.mock('./graph/createCy', async () => {
  const m = await import('./test/cy-registry');
  return { createCy: await m.loadFakeCreateCy() };
});

beforeEach(() => {
  stubMatchMedia(true);
  resetCreated();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** <dl> の項目名（dt）に対応する値（dd）の文字 */
function ddOf(label: string | RegExp): string {
  const dts = [...detailPane().querySelectorAll('dt')];
  const dt = dts.find((d) => (typeof label === 'string' ? text(d) === label : label.test(text(d))));
  if (!dt) throw new Error(`項目「${String(label)}」がありません（${dts.map((d) => text(d)).join('、')}）`);
  return text(dt.nextElementSibling);
}

function hasDt(label: string | RegExp): boolean {
  return [...detailPane().querySelectorAll('dt')].some((d) =>
    typeof label === 'string' ? text(d) === label : label.test(text(d)),
  );
}

describe('詳細の表示（S1-3-20）', () => {
  it('S1-3: ノードを選ぶと GET /peers/<id> を呼び、名前・所属・サブネット・地域・自己紹介・インターフェース（種別が文字で分かる）・似ている度・何次か・共通の知人を出す（S1-3-20）', async () => {
    const api = installLoggedIn();
    await openMain();
    await selectFromList('sato');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1));
    await findDetailName('sato');
    const d = DETAIL.sato;
    expect(ddOf('所属')).toBe(d.affiliation);
    expect(ddOf('サブネット')).toBe(d.subnet);
    expect(ddOf('地域')).toBe(d.area);
    expect(ddOf('自己紹介')).toBe(d.bio);
    // Sprint 3 の読み替え（S1-3-20。detail-pane.md §9.4）: dt「つながりの多さ」と dd の数（補足「人とのつながりと、…」が続く）
    expect(ddOf('つながりの多さ')).toMatch(new RegExp(`^${d.degree}(\\s|$)`));
    // インターフェースは種別（思い・技術・活動）の項目名の下に出る
    expect(ddOf('思い')).toContain('地域を元気にしたい');
    expect(ddOf('技術')).toContain('データ分析');
    expect(ddOf('活動')).toContain('（なし）');
    // あなたとの関係
    expect(within(detailPane()).getByText('あなたから2次')).toBeTruthy();
    expect(ddOf('似ている度')).toContain('67%');
    expect(ddOf(/^共通の知人（2人）$/)).toContain(NAME.suzuki);
    expect(ddOf(/^共通の知人（2人）$/)).toContain(NAME.tanaka);
    // 共通の知人は押せる（graph.md §4 と同じ選び方）
    expect(within(detailPane()).getByRole('button', { name: NAME.suzuki })).toBeTruthy();
  });

  it('S1-3: 詳細の取得が成功したら「佐藤 花子さんの詳細を表示しました」を読み上げ用の role="status" に入れる（detail-pane.md §6）（S1-3-20）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    const live = [...detailPane().querySelectorAll('[role="status"]')].map((el) => text(el));
    expect(live).toContain(`${NAME.sato}さんの詳細を表示しました`);
  });
});

describe('自分の詳細の読み上げ（detail-pane.md §2.1・§6。サイクル2）', () => {
  it('S1-3: 自分の詳細の取得が成功したら「あなた（山田 太郎）の詳細を表示しました」を読み上げ用の role="status" に入れる（「さん」を付けない）（S1-3-21）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('self');
    await findDetailName('self');
    const live = [...detailPane().querySelectorAll('[role="status"]')].map((el) => text(el));
    expect(live).toContain(`あなた（${NAME.self}）の詳細を表示しました`);
    expect(live.some((t) => t.includes(`${NAME.self}さん`))).toBe(false);
  });

  it('S1-3: 中心が自分以外の時に自分を選んでも「あなた（山田 太郎）の詳細を表示しました」（S1-3-21）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    fireEvent.click(await within(detailPane()).findByRole('button', { name: 'この人のつながりを見る' }));
    await waitForCenter('sato');
    await selectFromList('self');
    await findDetailName('self');
    await waitFor(() => {
      const live = [...detailPane().querySelectorAll('[role="status"]')].map((el) => text(el));
      expect(live).toContain(`あなた（${NAME.self}）の詳細を表示しました`);
    });
  });
});

describe('何次か・自分の詳細（S1-3-21）', () => {
  const cases: [number | null, string][] = [
    [1, 'あなたから1次'],
    [2, 'あなたから2次'],
    [3, 'あなたから3次'],
    [null, 'あなたから3次より遠い'],
  ];
  for (const [hop, label] of cases) {
    it(`S1-3: relationToMe.hop が ${String(hop)} なら「${label}」（自分が基準と分かる表記）（S1-3-21）`, async () => {
      const api = installLoggedIn();
      api.on(
        PATH.detail('suzuki'),
        json(200, { ...DETAIL.suzuki, relationToMe: { ...DETAIL.suzuki.relationToMe, hop } }),
      );
      await openMain();
      await selectFromList('suzuki');
      await findDetailName('suzuki');
      expect(within(detailPane()).getByText(label)).toBeTruthy();
    });
  }

  it('S1-3: hop が 0（自分）なら「これはあなたです。」で、似ている度・共通の知人は出さない（「100%」「いません」を出さない）（S1-3-21）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('self');
    await findDetailName('self');
    expect(within(detailPane()).getByText('これはあなたです。')).toBeTruthy();
    expect(hasDt('似ている度')).toBe(false);
    expect(hasDt(/^共通の知人/)).toBe(false);
    expect(within(detailPane()).queryByText('100%')).toBeNull();
    expect(within(detailPane()).queryByText('いません')).toBeNull();
    expect(within(detailPane()).queryByText(/あなたから/)).toBeNull();
  });
});

describe('空の値（S1-3-22）', () => {
  it('S1-3: 自分以外で共通の知人が空なら「いません」（空欄にしない）（S1-3-22）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('takahashi');
    await findDetailName('takahashi');
    expect(ddOf('共通の知人')).toBe('いません');
  });

  it('S1-3: interfaces が空配列なら「インターフェースは未登録です」、所属・地域・自己紹介が空文字なら「未登録」（項目名だけで空欄にしない。Sprint 2 で文言を読み替え）（S1-3-22・PG-1-07）', async () => {
    installLoggedIn();
    await openMain();
    await selectFromList('tanaka');
    await findDetailName('tanaka');
    expect(ddOf('所属')).toBe('未登録');
    expect(ddOf('地域')).toBe('未登録');
    expect(ddOf('自己紹介')).toBe('未登録');
    expect(within(detailPane()).getByText('インターフェースは未登録です')).toBeTruthy();
  });

  it('S1-3: 空白だけの値も未登録とみなす（detail-pane.md §3.2）（S1-3-22）', async () => {
    const api = installLoggedIn();
    api.on(PATH.detail('suzuki'), json(200, { ...DETAIL.suzuki, area: '   ', bio: '\n' }));
    await openMain();
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    expect(ddOf('地域')).toBe('未登録');
    expect(ddOf('自己紹介')).toBe('未登録');
  });
});

describe('何も選んでいない（S1-3-23）', () => {
  it('S1-3: 何も選んでいない時は、人を選ぶよう促す案内を出す（S1-3-23）', async () => {
    installLoggedIn();
    await openMain();
    expect(
      within(detailPane()).getByText('図の円か、「図の人を一覧で選ぶ」から人を選ぶと、ここに詳しい情報が出ます。'),
    ).toBeTruthy();
  });
});

describe('詳細のエラー（S1-3-24）', () => {
  for (const [label, reply, message, hint, retry] of [
    [
      '404 PEER_NOT_FOUND',
      () => ERR.peerNotFound(),
      '指定された人が見つかりません',
      'この人は見つかりませんでした。ほかの人を選んでください。',
      false,
    ],
    [
      '503 DB_UNAVAILABLE',
      () => ERR.dbUnavailable(),
      'データベースに接続できません',
      'しばらくしてから、「もう一度読み込む」を押してください',
      true,
    ],
    [
      'API_UNREACHABLE',
      () => 'unreachable' as const,
      UNREACHABLE_MESSAGE,
      'しばらくしてから、「もう一度読み込む」を押してください',
      true,
    ],
  ] as const) {
    it(`S1-3: 詳細の取得が ${label} なら詳細ペインに message を出し、読み込み中のまま止まらず、グラフはそのまま使える（S1-3-24）`, async () => {
      const api = installLoggedIn();
      api.on(PATH.detail('sato'), reply);
      await openMain();
      await selectFromList('sato');
      await waitFor(() => expect(text(detailStatus())).toContain(message));
      expect(text(detailStatus())).toContain(hint);
      expect(text(detailStatus())).not.toContain('詳細を読み込み中…');
      expect(within(detailPane()).queryByRole('button', { name: 'もう一度読み込む' }) !== null).toBe(retry);
      // グラフはそのまま（エラーを出さず、別の人を選べる）
      expect(text(graphStatus())).toBe('');
      expect(personNodes(latestCy()).length).toBeGreaterThan(0);
      await selectFromList('suzuki');
      await findDetailName('suzuki');
      expect(api.callsOf(PATH.detail('suzuki'))).toHaveLength(1);
    });
  }
});

describe('別の人を続けて選ぶ（S1-3-26）', () => {
  it('S1-3: 別の人を選ぶと詳細が置き換わり、先に要求した人の応答が後から届いても、表示は最後に選んだ人のまま（S1-3-26）', async () => {
    const api = installLoggedIn();
    const late = deferred();
    api.on(PATH.detail('sato'), () => late.promise);
    await openMain();
    await selectFromList('sato');
    await waitFor(() => expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1));
    await selectFromList('suzuki');
    await findDetailName('suzuki');
    await act(async () => {
      late.resolve(json(200, DETAIL.sato));
      await late.promise;
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(within(detailPane()).queryByRole('heading', { level: 3, name: new RegExp(NAME.sato) })).toBeNull();
    expect(await findDetailName('suzuki')).toBeTruthy();
  });

  it('S1-3: 同じ人をもう一度選んでも詳細を取り直さない（graph.md §4）（S1-3-26）', async () => {
    const api = installLoggedIn();
    await openMain();
    await selectFromList('sato');
    await findDetailName('sato');
    await selectFromList('sato');
    await new Promise((r) => setTimeout(r, 30));
    expect(api.callsOf(PATH.detail('sato'))).toHaveLength(1);
  });
});
