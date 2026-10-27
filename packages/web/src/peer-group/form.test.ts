// ピアグループを作る画面の、文字数・送る値・送る前の確かめの純関数のテスト。受入条件 PG-2-21（PG-2-20・PG-2-22 の前提）
// 仕様: docs/design/ui/peer-group.md §2.4・§2.5・§6
// 関数の名前と置き場所は画面仕様の例（countChars・normalizePurpose・validateGroupForm）に合わせて、テストで仮に決めた（報告に記載）:
//   countChars(s: string): number                       前後の空白を除いた後のコードポイントの数
//   normalizePurpose(s: string): string                 \r\n と単独の \r を \n にそろえ、前後の空白を除く
//   validateGroupForm(draft, catalog): GroupFormCheck   catalog は インターフェースの一覧の状態 'loading' | 'ok' | 'empty' | 'error'
//     GroupFormCheck = { errors: { name: string | null; purpose: string | null; interfaces: string | null };
//                        focus: 'name' | 'purpose' | 'interface-first' | 'interface-error' | 'interface-reload' | null }
import { describe, expect, it } from 'vitest';
import { countChars, normalizePurpose, validateGroupForm } from './form';

type Catalog = 'loading' | 'ok' | 'empty' | 'error';
type Draft = { name: string; purpose: string; interfaceIds: string[] };

const OK_DRAFT: Draft = { name: '防災テックの会', purpose: '目的です', interfaceIds: ['i1'] };

const MSG = {
  nameEmpty: '名前を入れてください',
  nameLong: (n: number) => `名前は40文字までです（今 ${n}文字）`,
  purposeEmpty: '目的・志を入れてください',
  purposeLong: (n: number) => `目的・志は200文字までです（今 ${n}文字）`,
  interfacesNone: 'インターフェースを1つ以上選んでください',
  loading: 'インターフェースを読み込み中です。読み込みが終わってから選んでください',
  empty: '選べるインターフェースが無いため、作れません。開発担当の方に確認してください',
  error: 'インターフェースを読み込めなかったため、選べません。「もう一度読み込む」を押してください',
};

function check(draft: Partial<Draft>, catalog: Catalog = 'ok') {
  return validateGroupForm({ ...OK_DRAFT, ...draft }, catalog);
}

describe('countChars（peer-group.md §2.4）', () => {
  const cases: [string, number][] = [
    ['', 0],
    ['   ', 0],
    ['\u3000\u3000', 0],
    ['\n\t', 0],
    [' 防災 ', 2],
    ['😀', 1],
    [`😀${'漢'.repeat(39)}`, 40],
    ['👨\u200D👩\u200D👧', 5],
  ];
  for (const [s, n] of cases) {
    it(`PG-2: ${JSON.stringify(s)} は ${n}文字（前後の空白を除いたコードポイントの数。UTF-16 の長さではない）（PG-2-21）`, () => {
      expect(countChars(s)).toBe(n);
    });
  }
});

describe('normalizePurpose（peer-group.md §2.4）', () => {
  it('PG-2: \\r\\n と単独の \\r を \\n にそろえ、前後の空白を除く（中の改行は残す）（PG-2-21・PG-2-22）', () => {
    expect(normalizePurpose(' 一行目\r\n二行目\r三行目 ')).toBe('一行目\n二行目\n三行目');
    expect(normalizePurpose('\n\u3000目的\n')).toBe('目的');
    expect(normalizePurpose('一行目\n\n二行目')).toBe('一行目\n\n二行目');
  });
});

describe('validateGroupForm（PG-2-21。peer-group.md §2.5）', () => {
  it('PG-2: 正しい入力ならエラーが無く focus は null（PG-2-21）', () => {
    expect(check({})).toEqual({ errors: { name: null, purpose: null, interfaces: null }, focus: null });
  });

  for (const name of ['', '   ', '\u3000\u3000']) {
    it(`PG-2: 名前が ${JSON.stringify(name)} → 「${MSG.nameEmpty}」で、最初の誤りの欄は名前（PG-2-21）`, () => {
      const r = check({ name });
      expect(r.errors.name).toBe(MSG.nameEmpty);
      expect(r.focus).toBe('name');
    });
  }

  it('PG-2: 名前が41文字 → 「名前は40文字までです（今 41文字）」、40文字（絵文字1つを含む）は通る（PG-2-21）', () => {
    expect(check({ name: 'あ'.repeat(41) }).errors.name).toBe(MSG.nameLong(41));
    expect(check({ name: `😀${'あ'.repeat(39)}` }).errors.name).toBeNull();
    // UTF-16 で数えると 41 になる名前（絵文字1つ＋39文字）でも通る
    expect(`😀${'あ'.repeat(39)}`.length).toBe(41);
  });

  for (const purpose of ['', '   ', '\n\n', ' \n \n ']) {
    it(`PG-2: 目的が ${JSON.stringify(purpose)} → 「${MSG.purposeEmpty}」で、名前が通れば最初の誤りの欄は目的（PG-2-21）`, () => {
      const r = check({ purpose });
      expect(r.errors.purpose).toBe(MSG.purposeEmpty);
      expect(r.focus).toBe('purpose');
    });
  }

  it('PG-2: 目的が201文字 → 「目的・志は200文字までです（今 201文字）」、200文字は通る（PG-2-21）', () => {
    expect(check({ purpose: 'あ'.repeat(201) }).errors.purpose).toBe(MSG.purposeLong(201));
    expect(check({ purpose: 'あ'.repeat(200) }).errors.purpose).toBeNull();
  });

  it('PG-2: インターフェース0件 → 「インターフェースを1つ以上選んでください」で、最初の誤りの欄はインターフェースの最初のチェックボックス（PG-2-21）', () => {
    const r = check({ interfaceIds: [] });
    expect(r.errors.interfaces).toBe(MSG.interfacesNone);
    expect(r.focus).toBe('interface-first');
  });

  it('PG-2: インターフェース10件ちょうどは通る（PG-2-21）', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `i${i}`);
    expect(check({ interfaceIds: ids }).errors.interfaces).toBeNull();
  });

  it('PG-2: 複数の欄に誤りがあれば全部のエラーを返し、フォーカスは 名前 → 目的 → インターフェース の順で最初のもの（PG-2-21）', () => {
    const all = check({ name: '', purpose: '', interfaceIds: [] });
    expect(all.errors).toEqual({ name: MSG.nameEmpty, purpose: MSG.purposeEmpty, interfaces: MSG.interfacesNone });
    expect(all.focus).toBe('name');
    const two = check({ purpose: '', interfaceIds: [] });
    expect(two.errors.name).toBeNull();
    expect(two.focus).toBe('purpose');
  });

  // 一覧が出ていない時（§2.5 の表）: 3つの状態 × 名前・目的が通る／通らない
  const states: [Catalog, string, string][] = [
    ['loading', MSG.loading, 'interface-error'],
    ['empty', MSG.empty, 'interface-error'],
    ['error', MSG.error, 'interface-reload'],
  ];
  for (const [catalog, message, focus] of states) {
    it(`PG-2: 一覧が ${catalog} の時、名前・目的が通る → インターフェースのエラーは「${message}」、フォーカスは ${focus}（PG-2-21）`, () => {
      const r = check({ interfaceIds: [] }, catalog);
      expect(r.errors).toEqual({ name: null, purpose: null, interfaces: message });
      expect(r.focus).toBe(focus);
    });

    it(`PG-2: 一覧が ${catalog} の時、名前・目的も通らない → それぞれのエラーも出し、フォーカスは名前（PG-2-21）`, () => {
      const r = check({ name: '', purpose: '', interfaceIds: [] }, catalog);
      expect(r.errors).toEqual({ name: MSG.nameEmpty, purpose: MSG.purposeEmpty, interfaces: message });
      expect(r.focus).toBe('name');
    });
  }
});
