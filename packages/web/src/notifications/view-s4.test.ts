// お知らせの「見る」の名前をデータから持つことのテスト。受入条件 T4-1-02（B2。notifications.md §9.3）
// noticeView の viewButtons は { kind, id, name, label }[]（name は端の名前そのもの。文言から取り出さない）
import { describe, expect, it } from 'vitest';
import {
  GROUP_ID,
  ID,
  REQUEST_ID,
  groupRequest,
  groupRequestNotice,
  peerEnd,
  requestNotice,
  summary,
} from '../test/fixtures';
import { noticeView } from './view';

type ViewButton = { kind: 'peer' | 'group'; id: string; name: string; label: string };
const NOW = new Date('2026-10-29T00:00:00.000Z');

function buttons(n: unknown): ViewButton[] {
  return (noticeView as unknown as (n: unknown, now: Date, myId: string) => { viewButtons: ViewButton[] })(
    n,
    NOW,
    ID.self,
  ).viewButtons;
}

describe('viewButtons の name（notifications.md §9.3。T4-1-02）', () => {
  it('T4-1: きっかけの人の名前が「さん」「」」「。」を含んでも、name はその名前そのもの・id は actor の id（T4-1-02）', () => {
    const odd = { ...summary('sato'), name: '佐藤さんの詳細を見る。」さん' };
    const n = {
      ...requestNotice(
        1,
        'connection_request_accepted',
        'sato',
        { id: REQUEST_ID.toSato, status: 'accepted', message: '' },
        false,
      ),
      actor: odd,
    };
    expect(buttons(n)).toEqual([{ kind: 'peer', id: ID.sato, name: odd.name, label: `${odd.name}さんの詳細を見る` }]);
  });

  it('T4-1: 端のグループの名前が「」を見る」を含んでも、name はその名前そのもの（T4-1-02）', () => {
    const name = '「防災」を見る。さん';
    const r = groupRequest({
      from: peerEnd('self'),
      to: { kind: 'group', group: { id: GROUP_ID.lab, name, memberCount: 1 } },
      requestedBy: 'self',
      status: 'accepted',
    });
    expect(buttons(groupRequestNotice(2, 'group_request_accepted', 'suzuki', r, false))).toEqual([
      { kind: 'group', id: GROUP_ID.lab, name, label: `「${name}」を見る` },
    ]);
  });
});
