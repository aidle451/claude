// 詳細ペイン（detail-pane.md）。「あなたにとって」この人はどういう人かを、ログイン中の自分を基準に出す
import type { PeerDetail, PeerSummary } from '@scb/shared';
import { StatusView } from '../components/StatusView';
import { TAG_CATEGORIES, hopLabel, isUnset, networkButtonLabel, similarityPercent } from '../detail/labels';
import { type LoadState, RETRY_HINT, RETRY_LABEL, isPeerNotFound } from '../load-state';
import { DETAIL_TITLE_ID } from './focus-targets';

const MISSING_PEER_HINT = 'この人は見つかりませんでした。ほかの人を選んでください。';

type Props = {
  /** 何も選んでいなければ null */
  detail: LoadState<PeerDetail> | null;
  selfId: string;
  centerId: string;
  /** 詳細の人が今の図にいるか。図の読み込みが成功していない時は null（判定しない） */
  inGraph: boolean | null;
  onSelect: (id: string, name: string) => void;
  onViewNetwork: (id: string, name: string) => void;
  onRetry: () => void;
};

export function DetailPane({ detail, selfId, centerId, inGraph, onSelect, onViewNetwork, onRetry }: Props) {
  const notFound = detail !== null && isPeerNotFound(detail);
  return (
    <aside className="detail-pane" id="detail" aria-labelledby={DETAIL_TITLE_ID}>
      <h2 id={DETAIL_TITLE_ID} className="detail-pane__title" tabIndex={-1}>
        詳細
      </h2>
      {/* 読み上げ領域は2つ。同時に文字が入るのはどちらか一方だけ（§6） */}
      <StatusView
        state={detail?.kind === 'error' ? detail.state : detail?.kind === 'loading' ? 'checking' : 'idle'}
        message={detail?.kind === 'error' ? detail.message : '詳細を読み込み中…'}
        hint={detail?.kind === 'error' ? (notFound ? MISSING_PEER_HINT : RETRY_HINT) : undefined}
      />
      <p className="visually-hidden" role="status">
        {detail?.kind === 'ok' ? detailShownMessage(detail.data, selfId) : ''}
      </p>
      {detail?.kind === 'error' && !notFound && (
        <button type="button" className="button-retry" onClick={onRetry}>
          {RETRY_LABEL}
        </button>
      )}
      {detail === null && (
        <p className="detail-pane__empty">
          図の円か、「図の人を一覧で選ぶ」から人を選ぶと、ここに詳しい情報が出ます。
        </p>
      )}
      {detail?.kind === 'ok' && (
        <DetailBody
          peer={detail.data}
          selfId={selfId}
          centerId={centerId}
          inGraph={inGraph}
          onSelect={onSelect}
          onViewNetwork={onViewNetwork}
        />
      )}
    </aside>
  );
}

/** 自分かどうか（「これはあなたです。」・読み上げ文で同じ判定を使う。detail-pane.md §2.1） */
function isSelfPeer(peer: PeerDetail, selfId: string): boolean {
  return peer.id === selfId || peer.relationToMe.hop === 0;
}

/** 詳細を出した時の読み上げ文（detail-pane.md §6）。自分には「さん」を付けない */
function detailShownMessage(peer: PeerDetail, selfId: string): string {
  return isSelfPeer(peer, selfId) ? `あなた（${peer.name}）の詳細を表示しました` : `${peer.name}さんの詳細を表示しました`;
}

type BodyProps = Omit<Props, 'detail' | 'onRetry'> & { peer: PeerDetail };

function DetailBody({ peer, selfId, centerId, inGraph, onSelect, onViewNetwork }: BodyProps) {
  const isSelf = isSelfPeer(peer, selfId);
  const buttonLabel = networkButtonLabel(peer.id, centerId, selfId);
  return (
    <div className="detail">
      <h3 className="detail__name">
        {peer.name}
        {isSelf && (
          <>
            {' '}
            <span className="self-badge">あなた</span>
          </>
        )}
      </h3>
      {inGraph === false && <p className="detail__note">（今の図には入っていません）</p>}
      {buttonLabel !== null && (
        <div className="detail__actions">
          <button type="button" className="button-main" onClick={() => onViewNetwork(peer.id, peer.name)}>
            {buttonLabel}
          </button>
        </div>
      )}

      {isSelf ? (
        <p className="relation-self">これはあなたです。</p>
      ) : (
        <Relation peer={peer} onSelect={onSelect} />
      )}

      <section className="detail__section">
        <h4 className="detail__heading">プロフィール</h4>
        <dl className="profile">
          <Item label="所属" value={peer.affiliation} />
          <Item label="サブネット" value={peer.subnet} />
          <Item label="地域" value={peer.area} />
          <div className="profile__item">
            <dt>つながり</dt>
            <dd>直接 {peer.degree}人</dd>
          </div>
          <Item label="自己紹介" value={peer.bio} multiline />
        </dl>
      </section>

      <section className="detail__section">
        <h4 className="detail__heading">タグ</h4>
        {peer.tags.length === 0 ? (
          <p className="value-unset">タグは未登録です</p>
        ) : (
          <dl className="tag-groups">
            {TAG_CATEGORIES.map(({ category, label }) => {
              const tags = peer.tags.filter((t) => t.category === category);
              return (
                <div key={category} className="tag-groups__item">
                  <dt>{label}</dt>
                  <dd>
                    {tags.length === 0 ? (
                      <span className="value-none">（なし）</span>
                    ) : (
                      <ul className="tag-list">
                        {tags.map((t) => (
                          <li key={t.name} className="tag" data-category={category}>
                            {t.name}
                          </li>
                        ))}
                      </ul>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </section>
    </div>
  );
}

function Item({ label, value, multiline = false }: { label: string; value: string; multiline?: boolean }) {
  return (
    <div className="profile__item">
      <dt>{label}</dt>
      <dd className={multiline ? 'profile__value--multiline' : undefined}>
        {isUnset(value) ? <span className="value-unset">未登録</span> : value}
      </dd>
    </div>
  );
}

function Relation({ peer, onSelect }: { peer: PeerDetail; onSelect: (id: string, name: string) => void }) {
  const rel = peer.relationToMe;
  const hop = hopLabel(rel.hop);
  const mutual: PeerSummary[] = rel.mutualConnections;
  return (
    <section className="relation" aria-labelledby="relation-title">
      <h4 id="relation-title" className="detail__heading">
        あなたとの関係
      </h4>
      <dl className="relation__list">
        <div className="relation__item">
          <dt>つながりの近さ</dt>
          <dd>
            <span className="relation__main">{hop.main}</span>
            <span className="relation__sub">{hop.sub}</span>
          </dd>
        </div>
        <div className="relation__item">
          <dt>似ている度</dt>
          <dd>
            <span className="relation__main">{similarityPercent(rel.similarity)}</span>
            <span className="meter" aria-hidden="true">
              <span className="meter__fill" style={{ width: similarityPercent(rel.similarity) }} />
            </span>
            {rel.similarity === 0 && <span className="relation__sub">同じタグはありません</span>}
            <span className="relation__sub">あなたとタグが重なっている割合です</span>
          </dd>
        </div>
        <div className="relation__item">
          <dt>{mutual.length === 0 ? '共通の知人' : `共通の知人（${mutual.length}人）`}</dt>
          <dd>
            {mutual.length === 0 ? (
              'いません'
            ) : (
              <ul className="chip-list">
                {mutual.map((m) => (
                  <li key={m.id}>
                    <button type="button" className="person-chip" onClick={() => onSelect(m.id, m.name)}>
                      {m.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
