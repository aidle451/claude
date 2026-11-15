// スマホの下のタブ（mobile.md §3。M1）。つながり・探す・一覧・お知らせ・自分の4つ。
// 役は「ボタンの並び＋今のタブに aria-current="page"」（role="tab" の矢印キーの約束は作らない。§3.2）
import type { ReactNode } from 'react';
import { badgeText, noticeLabel } from '../components/AppHeader';
import type { MobileTab } from './mobile-nav';

type Props = {
  current: MobileTab;
  /** 未読のお知らせの件数（バッジ。0件は出さない） */
  unread: number;
  onSelect: (tab: MobileTab) => void;
};

const TABS: { tab: MobileTab; label: string; icon: ReactNode }[] = [
  { tab: 'graph', label: 'つながり', icon: <GraphIcon /> },
  { tab: 'search', label: '探す・一覧', icon: <SearchIcon /> },
  { tab: 'notices', label: 'お知らせ', icon: <BellIcon /> },
  { tab: 'me', label: '自分', icon: <PersonIcon /> },
];

export function BottomTabs({ current, unread, onSelect }: Props) {
  return (
    <nav className="bottom-tabs" aria-label="画面の切り替え">
      {TABS.map(({ tab, label, icon }) => (
        <button
          key={tab}
          type="button"
          className="bottom-tabs__tab"
          aria-current={tab === current ? 'page' : undefined}
          // 読み上げの名前を「お知らせ（未読 3件）」の形に決める（ヘッダーと同じ理由。noticeLabel）
          aria-label={tab === 'notices' ? noticeLabel(unread) : undefined}
          onClick={() => onSelect(tab)}
        >
          {icon}
          <span className="bottom-tabs__label">{label}</span>
          {/* 件数の決まりはヘッダーと同じ（0件は出さない、100件以上は「99+」、読み上げは名前で実際の件数、aria-live にしない） */}
          {tab === 'notices' && unread > 0 && (
            <span className="count-badge count-badge--tab" aria-hidden="true">
              {badgeText(unread)}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

/** 印の共通の形（線の SVG。飾りなので読み上げない。文字を必ず出す） */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="bottom-tabs__icon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/** つながり＝線で結んだ3つの円 */
function GraphIcon() {
  return (
    <Icon>
      <circle cx="6" cy="17" r="3" />
      <circle cx="18" cy="17" r="3" />
      <circle cx="12" cy="6" r="3" />
      <path d="M8.5 15.5 10.5 8.5M15.5 15.5 13.5 8.5M9 17h6" />
    </Icon>
  );
}

/** 探す・一覧＝虫めがね */
function SearchIcon() {
  return (
    <Icon>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </Icon>
  );
}

/** お知らせ＝鈴（ヘッダーと同じ形） */
function BellIcon() {
  return (
    <Icon>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
    </Icon>
  );
}

/** 自分＝人の形 */
function PersonIcon() {
  return (
    <Icon>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </Icon>
  );
}
