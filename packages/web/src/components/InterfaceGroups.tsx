// インターフェースの一覧（detail-pane.md §3.3）。ピアの詳細とピアグループの詳細で同じ部品を使う。
// 種別（思い・技術・活動）は常にこの順で出し、無い種別は「（なし）」と書く（色だけでなく文字で別が分かるように）
import type { Interface } from '@scb/shared';
import { INTERFACE_CATEGORIES } from '../detail/labels';

export function InterfaceGroups({ interfaces }: { interfaces: readonly Interface[] }) {
  if (interfaces.length === 0) return <p className="value-unset">インターフェースは未登録です</p>;
  return (
    <dl className="interface-groups">
      {INTERFACE_CATEGORIES.map(({ category, label }) => {
        const items = interfaces.filter((i) => i.category === category);
        return (
          <div key={category} className="interface-groups__item">
            <dt>{label}</dt>
            <dd>
              {items.length === 0 ? (
                <span className="value-none">（なし）</span>
              ) : (
                <ul className="interface-list">
                  {items.map((i) => (
                    <li key={i.name} className="interface-chip" data-category={category}>
                      {i.name}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** 種類の印（ピアは円、ピアグループは角の丸い四角）と文字。ピアとピアグループの詳細を見分ける（detail-pane.md §2.1） */
export function KindBadge({ kind }: { kind: 'peer' | 'group' }) {
  return (
    <p className="kind-badge" data-kind={kind}>
      <span className={`shape-icon shape-icon--${kind}`} aria-hidden="true" />
      {kind === 'peer' ? 'ピア' : 'ピアグループ'}
    </p>
  );
}
