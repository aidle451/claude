// ダミーデータの投入（data-model §4.4）
// 業務5テーブルを空にしてから入れ直すので、何度実行しても同じ状態になる
import type { Db } from './client';
import { connectionRequests, connections, peers, peerTags, tags } from './schema';
import { buildSeedData } from './seed-data';
import { truncateBusinessTables } from './truncate';

export type SeedSummary = {
  peers: number;
  tags: number;
  peerTags: number;
  connections: number;
  pendingRequests: number;
};

/** 名前から id を引く。シードの参照切れはデータの誤りなので、すぐ分かるよう例外にする */
function lookup(map: Map<string, string>, name: string, what: string): string {
  const id = map.get(name);
  if (id === undefined) {
    throw new Error(`シードデータの${what}「${name}」が見つかりません`);
  }
  return id;
}

export async function seed(db: Db): Promise<SeedSummary> {
  const data = buildSeedData();
  const peerIdByName = new Map(data.peers.map((p) => [p.name, p.id]));
  const tagIdByName = new Map(data.tags.map((t) => [t.name, t.id]));

  const peerTagRows = data.peers.flatMap((p) =>
    p.tags.map((t) => ({ peerId: p.id, tagId: lookup(tagIdByName, t, 'タグ') })),
  );
  // 無向のつながりは peer_a < peer_b に並べ替えて保存する（id は小文字の正規形なので文字列比較で DB と同じ順になる）
  const connectionRows = data.connections.map(([x, y]) => {
    const [peerA, peerB] = [lookup(peerIdByName, x, 'ピア'), lookup(peerIdByName, y, 'ピア')].sort();
    return { peerA: peerA!, peerB: peerB! };
  });
  const requestRows = data.pendingRequests.map((r) => ({
    fromPeerId: lookup(peerIdByName, r.from, 'ピア'),
    toPeerId: lookup(peerIdByName, r.to, 'ピア'),
    message: r.message,
    status: 'pending' as const,
  }));

  // 途中で失敗したときに半端なデータを残さないよう、空にするところから1つのトランザクションで行う
  await db.transaction(async (tx) => {
    await truncateBusinessTables(tx);
    await tx.insert(tags).values(data.tags);
    await tx.insert(peers).values(
      data.peers.map(({ id, name, affiliation, area, bio, subnet }) => ({ id, name, affiliation, area, bio, subnet })),
    );
    await tx.insert(peerTags).values(peerTagRows);
    await tx.insert(connections).values(connectionRows);
    await tx.insert(connectionRequests).values(requestRows);
  });

  return {
    peers: data.peers.length,
    tags: data.tags.length,
    peerTags: peerTagRows.length,
    connections: connectionRows.length,
    pendingRequests: requestRows.length,
  };
}
