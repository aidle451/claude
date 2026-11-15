// スマホの「自分」のタブ（mobile.md §8）。ログイン中の人・自分の詳細を見る・ピアグループを作る・ログアウト。
// 作るの表示の間は、作るのパネルの下に隠れるので inert と data-active="false" を付ける（呼び出し側が tabPanel で渡す。§3.3）
import { ME_TITLE_ID } from './focus-targets';
import { type TabPanel, tabPanelAttrs } from './mobile-nav';

type Props = {
  name: string;
  loggingOut: boolean;
  onShowSelf: () => void;
  onCreate: () => void;
  onLogout: () => void;
  tabPanel: TabPanel;
};

export function MePane({ name, loggingOut, onShowSelf, onCreate, onLogout, tabPanel }: Props) {
  return (
    <section className="me-pane" id="me-panel" aria-labelledby={ME_TITLE_ID} {...tabPanelAttrs(tabPanel)}>
      <h2 id={ME_TITLE_ID} className="me-pane__title" tabIndex={-1}>
        自分
      </h2>
      <p className="me-pane__who">
        <span className="me-pane__label">ログイン中</span> <span className="me-pane__name">{name}</span>
      </p>
      <div className="me-pane__actions">
        <button type="button" className="button-sub me-pane__button" onClick={onShowSelf}>
          自分の詳細を見る
        </button>
        <button type="button" className="button-sub me-pane__button me-pane__create" onClick={onCreate}>
          ピアグループを作る
        </button>
        {/* disabled にするとフォーカスが外れるため aria-disabled にする（app-shell.md §5）。2回目は呼び出し側で止める */}
        <button
          type="button"
          className="button-sub me-pane__button me-pane__logout"
          aria-disabled={loggingOut}
          onClick={onLogout}
        >
          {loggingOut ? 'ログアウト中…' : 'ログアウト'}
        </button>
      </div>
    </section>
  );
}
