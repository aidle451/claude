// 人を選ぶ一覧の部品（login.md §2.1・§2.3・§3、peer-group.md §4.2）。
// ログイン画面と「仲間を誘う」で同じ部品を使い、違い（入力欄の id・件数の前置き・行の右の文字・押した時の動き）は外から渡す。
// ログイン画面では入力欄と一覧の間にエラーや状態表示が入るので、入力欄と一覧を別の部品にしている
import type { PeerSummary } from '@scb/shared';
import { groupBySubnet } from '../login/filter';

type FilterProps = {
  /** 入力欄の id（同じ画面に2つ出ないが、ログイン画面と誘うで分ける） */
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  /** 全体の人数と、読み上げる件数（入力が止まってから更新したもの） */
  total: number;
  announcedCount: number;
  /** 件数の前置き（例「誘える人 」）。ログイン画面は無し */
  countPrefix?: string;
  /** 件数の行を出すか（一覧の読み込み中は出さず、その場所に状態表示を出す。peer-group.md §7.4） */
  showCount?: boolean;
};

export function PeerFilterField({
  inputId,
  value,
  onChange,
  total,
  announcedCount,
  countPrefix = '',
  showCount = true,
}: FilterProps) {
  const exampleId = `${inputId}-example`;
  return (
    <div className="login-filter">
      <label htmlFor={inputId} className="login-filter__label">
        名前・所属で絞り込む
      </label>
      <input
        id={inputId}
        className="login-filter__input"
        type="search"
        autoComplete="off"
        aria-describedby={exampleId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(event) => {
          // 入力のたびに絞るので、Enter で何かを送信しない
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
      <p id={exampleId} className="login-filter__example">
        例: 山田
      </p>
      {showCount && (
        <p className="login-count" role="status">
          {countPrefix}
          {total}人中 {announcedCount}人を表示
        </p>
      )}
    </div>
  );
}

/** 一覧の1行の見た目（右の文字・送信中の文言などは呼び出し側が決める） */
export type PeerOptionView = {
  /** 送信中など、押されても何もしない時（disabled ではなく aria-disabled。フォーカスを残すため。login.md §3.2） */
  busy: boolean;
  /** 名前の右の補足（所属。送信中の文言に替えることもある） */
  sub: string;
  /** 行の右の文字（例「誘う」）。無ければ出さない */
  action?: string;
  /** 行の右の文字を控えめにするか（「誘いました」） */
  actionDone?: boolean;
};

type GroupsProps<T extends PeerSummary> = {
  /** 絞り込んだ後の人（応答の順のまま。サブネットごとにまとめて出す） */
  peers: readonly T[];
  view: (peer: T) => PeerOptionView;
  onSelect: (peer: T) => void;
};

export function PeerOptionGroups<T extends PeerSummary>({ peers, view, onSelect }: GroupsProps<T>) {
  return (
    <>
      {groupBySubnet(peers).map((g) => (
        <section key={g.subnet} className="peer-group" aria-label={g.subnet}>
          <h3 className="peer-group__title">
            {g.subnet}（{g.peers.length}人）
          </h3>
          <ul className="peer-list">
            {g.peers.map((p) => (
              <li key={p.id}>
                <PeerOption peer={p} {...view(p)} onSelect={() => onSelect(p)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

type OptionProps = PeerOptionView & { peer: PeerSummary; onSelect: () => void };

function PeerOption({ peer, busy, sub, action, actionDone = false, onSelect }: OptionProps) {
  const subText = sub.trim();
  return (
    <button
      type="button"
      className="peer-option"
      aria-disabled={busy ? 'true' : undefined}
      onClick={() => {
        // 送信中の2回目の操作は、aria-disabled の行を押しても何もしないことで止める
        if (!busy) onSelect();
      }}
    >
      <span className="peer-option__name">{peer.name}</span>
      {subText !== '' && (
        <>
          {' '}
          <span className="peer-option__sub">{subText}</span>
        </>
      )}
      {action !== undefined && (
        <>
          {' '}
          <span className={actionDone ? 'peer-option__action peer-option__action--done' : 'peer-option__action'}>
            {action}
          </span>
        </>
      )}
    </button>
  );
}
