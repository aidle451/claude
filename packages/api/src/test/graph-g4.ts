// Sprint 4 の API テスト用の小さなグラフ G4・G4g（docs/sprints/sprint-4.md「API テスト用の小さなグラフ（G4）」）
//
// G4 = Sprint 1 の G（ピア A〜F・X、t1〜t4、つながり、申請 X→A pending・E→A declined・A→D pending）に次を足したもの
// - インターフェース t5（skill、name `データ分析`）を足し、E に付ける（E は t5 だけ）
// - ピア Y（インターフェース・つながり・申請なし、subnet s1、name は X より後）
// - プロフィール: D の affiliation `ＢＯＳＡＩラボ`（全角の英字）、E の bio `毎月の防災訓練を手伝っています。`、
//   F の area `熊本市`・bio `達成率100%の防災`。ほかの人の affiliation・area・bio は空文字
// - ピアの name は `ピアA`〜`ピアY`（1文字の英字の name は NFKC・小文字にそろえると `bosaiラボ` に当たるので使わない）。
//   文字コード順は G と同じ A < B < … < X < Y。どの name もほかの name・プロフィール・インターフェースの name の部分文字列にならない
//
// G4g = G4 に Sprint 3 の G3 のピアグループ P（A,B／t1,t3）・Q（D,F,E／t4）・R（X／t2）・W（B,C,D,X／t1,t4）を
// G3 と同じ id・メンバー・インターフェースで入れ、name と purpose を次にしたもの
// - name: `グループP`・`グループQ`・`グループR`・`グループW`（文字コード順 P < Q < R < W。id の文字列順は R < Q < P < W）
// - purpose: P `防災を学ぶ`、Q `みんなで話す`、R `熊本で集まる`、W `防災訓練を広げる`
import type pg from 'pg';
import { type GName, type GraphG, type PeerSummaryRow, insertGraphG, insertInterfaces, insertPeer } from './graph-g';
import { type GroupName, insertGraphG3 } from './sprint3';

/** G4 のピアの name（G の name の前に「ピア」を付ける） */
export const G4_NAME: Record<GName | 'Y', string> = {
  A: 'ピアA',
  B: 'ピアB',
  C: 'ピアC',
  D: 'ピアD',
  E: 'ピアE',
  F: 'ピアF',
  X: 'ピアX',
  Y: 'ピアY',
};

/** Y の固定の id（a〜f を含む。G の id と重ならない） */
export const Y_ID = 'baaaaaaa-0000-4000-8000-0000000000bb';

export const D_AFFILIATION = 'ＢＯＳＡＩラボ';
export const E_BIO = '毎月の防災訓練を手伝っています。';
export const F_AREA = '熊本市';
export const F_BIO = '達成率100%の防災';
export const T5_NAME = 'データ分析';

export type GraphG4 = GraphG & {
  /** Y の PeerSummary */
  y: PeerSummaryRow;
  /** t5 の id */
  t5: string;
};

/** scb_test に G4 を入れる。呼ぶ前に業務テーブルを空にしておくこと */
export async function insertGraphG4(pool: pg.Pool): Promise<GraphG4> {
  const g = await insertGraphG(pool);
  const affiliation: Partial<Record<GName, string>> = { D: D_AFFILIATION };
  const area: Partial<Record<GName, string>> = { F: F_AREA };
  const bio: Partial<Record<GName, string>> = { E: E_BIO, F: F_BIO };
  const summary = {} as Record<GName, PeerSummaryRow>;
  for (const name of Object.keys(g.id) as GName[]) {
    await pool.query('UPDATE peers SET name = $2, affiliation = $3, area = $4, bio = $5 WHERE id = $1', [
      g.id[name],
      G4_NAME[name],
      affiliation[name] ?? '',
      area[name] ?? '',
      bio[name] ?? '',
    ]);
    summary[name] = { ...g.summary[name], name: G4_NAME[name], affiliation: affiliation[name] ?? '' };
  }
  const [t5] = await insertInterfaces(pool, [T5_NAME], 'skill');
  await pool.query('INSERT INTO peer_interfaces (peer_id, interface_id) VALUES ($1, $2)', [g.id.E, t5]);
  const yId = await insertPeer(pool, { id: Y_ID, name: G4_NAME.Y, subnet: 's1' });
  return {
    ...g,
    summary,
    y: { id: yId, name: G4_NAME.Y, affiliation: '', subnet: 's1' },
    t5: t5!,
  };
}

export const G4G_NAME: Record<GroupName, string> = {
  P: 'グループP',
  Q: 'グループQ',
  R: 'グループR',
  W: 'グループW',
};

export const G4G_PURPOSE: Record<GroupName, string> = {
  P: '防災を学ぶ',
  Q: 'みんなで話す',
  R: '熊本で集まる',
  W: '防災訓練を広げる',
};

/** G4 にピアグループ P・Q・R・W を入れて G4g にする。insertGraphG4 を済ませてから呼ぶ */
export async function insertGraphG4g(pool: pg.Pool, g: GraphG4): Promise<Record<GroupName, string>> {
  const grp = await insertGraphG3(pool, g);
  for (const name of Object.keys(grp) as GroupName[]) {
    await pool.query('UPDATE peer_groups SET name = $2, purpose = $3 WHERE id = $1', [
      grp[name],
      G4G_NAME[name],
      G4G_PURPOSE[name],
    ]);
  }
  return grp;
}
