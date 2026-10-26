# Sprint 1 サイクル2 デザインレビュー

- 担当: reviewer
- 日付: 2026-10-26
- 対象: コミット 905c52a（`docs/design/ui/` の8ファイル、`packages/web/src/styles/tokens.css`、`docs/sprints/sprint-1.md` の S1-1-22 の追記）、担当の報告 `docs/sprints/reports/sprint-1-C2-ui.md`
- 前提として読んだもの: 総合レビュー C1（`sprint-1-C1-review.md`）、`sprint-1.md` の「改善候補」、C2 設計・設計の修正の報告、既存の実装（`AppHeader.tsx`・`App.tsx`・`view-text.ts`・`GraphPane.tsx`・`MainScreen.tsx`・`DetailPane.tsx`・`StatusView.tsx`・`App.css`・`screens.css`）とテスト（`App.login.test.tsx`・`App.detail.test.tsx`・`tokens.test.ts`・`style.test.ts`）
- 再現確認: web コンテナで `tokens.test.ts`・`style.test.ts` を実行（20件成功）。jsdom でボタンを `disabled` にした時にフォーカスが外れるかを node で確かめた（下の要修正1）
- `.env` は読んでいない。社内フックによる停止は無かった

## 結論
重大 0／要修正 2／提案 4。総評: **要修正**（どちらも小さく、UI 仕様のテストの書き方と申し送りの追記で済む。仕様の中身・見た目の判断に誤りは無い）

---

## 指摘（重大度順）

### [要修正] docs/design/ui/app-shell.md:101、docs/sprints/sprint-1.md:116（S1-1-22 の追記） — 「送信中もフォーカスがボタンに残る（`document.activeElement`）」は jsdom では `disabled` に戻しても成功し、C2-3 の退行を守れない
- 状況: C2-3 で `disabled` → `aria-disabled` に変えた理由は「`disabled` にするとブラウザがフォーカスを外す」こと。その退行を防ぐテストとして、app-shell.md §5 は「送信中にもう一度押しても `DELETE /session` が1回だけ、送信中もフォーカスがボタンに残る（`document.activeElement`）」を挙げ、S1-1-22（自動）にも同じ文が足された
- 失敗シナリオ:
  - web コンテナの jsdom で `button.focus()` の後に `button.disabled = true` にしても、`document.activeElement` はそのボタンのまま（実際に確かめた。出力 `after disabled button`）。jsdom は無効になった要素からフォーカスを外す処理を持たない
  - また React は `disabled` のボタンに `fireEvent.click` しても `onClick` を呼ばないので、「もう一度押しても `DELETE /session` が1回」も `disabled` のままで成功する
  - つまり、将来だれかが `AppHeader.tsx` を `disabled={session.loggingOut}` に戻しても、書かれたとおりのテストはすべて成功し、実ブラウザではフォーカスが文書の先頭へ飛ぶ不具合が戻る
- 修正の方向性:
  - app-shell.md §5 のテストの観点を、jsdom で区別できる形に直す: 送信中のボタンが **`aria-disabled="true"` を持ち、`disabled` 属性を持たない**（`button.disabled === false`）こと、その状態で押しても（`fireEvent.click`、Enter）`DELETE /session` が1回だけのこと。`document.activeElement` の確認は残してよいが「jsdom では `disabled` でも成功するので、これだけでは守れない」と書く
  - S1-1-22 の追記（オーケストレーター・architect の範囲）も「送信中のボタンは使用不可を `aria-disabled` で示し、`disabled` 属性を付けない」の形にするか、UI 仕様を正にする旨にとどめる。実ブラウザでのフォーカスの確認は Sprint 4 の E2E か手動の確認手順に回す

### [要修正] packages/web/src/App.login.test.tsx:205（申し送り `sprint-1-C2-ui.md` §5） — C2-3 の変更後、既存のアサーション `disabled === false` が常に成功する弱いものになるのに、tester への申し送りに無い
- 状況: ログアウト失敗後に「もう一度ログアウトできる」ことを `await waitFor(() => expect((again as HTMLButtonElement).disabled).toBe(false))` で確かめている。C2-3 の後は `disabled` を一度も付けないので、この式は送信中でも失敗後でも常に成功する
- 失敗シナリオ: 実装で失敗時に `aria-disabled` を外し忘れ（例: `loggingOut` を `false` に戻さない）、ボタンが「ログアウト中…・使用不可」のまま残っても、この行は成功する。続く `getByRole('button', { name: 'ログアウト' })` は文言で落ちる可能性があるが、文言だけ戻して `aria-disabled="true"` が残る作りは検出できない（S1-1-22「もう一度ログアウトの操作ができる」の確認が抜ける）
- 修正の方向性: 報告 §5 の tester への申し送りに「`App.login.test.tsx:205` の `disabled` の確認を `getAttribute('aria-disabled')` が `'true'` でないことに替える（ログイン画面の `App.login.test.tsx:146` と同じ形）」を足す。errors.md §4 の「`aria-disabled` を外し」とも対応が取れる

### [提案] docs/design/ui/README.md:139〜144・tokens.css:22 — 生の値の例外の書き方が今の CSS と少しずれ、古いコメントも申し送りから漏れている
- 状況と失敗シナリオ:
  - 例外は「`@media` の 1024px」だが、`screens.css:546` は `@media (max-width: 1023px) and (orientation: landscape)`。字面どおりに読む reviewer・developer は 1023px を違反と判断できる
  - 「トークンどうしの計算… 生の数値を足さない」に対し、`screens.css:228` の `calc(-1 * var(--space-4))`、`:548` の `calc(100% - 2 * var(--graph-scroll-gutter))` は係数（-1・2）と `100%` を含む。「足さない」が係数も禁じるのか読み取れない
  - developer への申し送り §5-4 は `screens.css:3`・`App.css:59` のコメントを消すとしているが、`App.css:2`・`screens.css:2` の「生の値は @media の 1024px だけ」も古くなる（`App.css:176` の「報告に記載」も README の例外を指す形に替えるとよい）
- 修正の方向性: 例外に「`@media` の境目 1024px と、その1つ手前の 1023px」「`calc()` の係数（-1・2 など）と `100%`」を明記し、申し送りに `App.css:2`・`screens.css:2` を足す

### [提案] docs/design/ui/graph.md:157 — 「あなた（山田 太郎）は今の図には入っていません」は画面の操作では届かないことを書いておく
- 状況: 自分を選べるのは図・一覧（今の図の人）だけで、共通の知人の一覧に自分は出ない。自分を選んだまま中心を変える経路は「自分を中心に戻す」「自分のつながりを見る」で、どちらも自分が図に入る。自分以外の中心で選ばれている時は、その図に自分が入っている（`MainScreen.tsx` の `changeCenter`・`select`）
- 失敗シナリオ: tester が S1-3-25 系の画面のテストとして「自分を選んだまま、自分が入らない図にする」手順を組もうとして作れず、差し戻しになる。または届かない文言のために画面のテストを無理に作る
- 修正の方向性: §2.4 に「画面の操作では、中心を変える間にデータが変わった時くらいしか起きない。`selectionLine` の純関数のテストで確かめる」と一言添える（文言そのものは残してよい）

### [提案] docs/design/ui/errors.md:108 と申し送り §5-3 — 「`aria-disabled` を外す」と `aria-disabled={loggingOut}` の食い違い
- 状況: errors.md §4 は失敗時に「`aria-disabled` を外し」とし、申し送りは `aria-disabled={loggingOut}`（React では `false` の時に `aria-disabled="false"` が残る）
- 失敗シナリオ: tester が仕様どおり「属性が無い」（`hasAttribute('aria-disabled') === false`）で書くと、申し送りどおりの実装で落ちる。読み上げの意味は同じなので、どちらかにそろえるだけでよい
- 修正の方向性: 「`aria-disabled` が `true` でない（`false` または無し）」と書く。ログイン画面（`login.md` §3.2、`App.login.test.tsx:146` の `not.toBe('true')`）と同じ書き方にそろえる

### [提案] docs/design/ui/detail-pane.md:50 — 部品の表の「表示の読み上げ」に自分の場合が無い
- 状況: §6 の表（141行）には「自分の詳細の時は『あなた（山田 太郎）の詳細を表示しました』」が足されたが、§2.1 の部品の表（50行）は「佐藤 花子さんの詳細を表示しました」だけ
- 失敗シナリオ: §2.1 だけを見て実装・テストを書くと、自分の時に「山田 太郎さんの詳細を表示しました」のままになる（今の `DetailPane.tsx:36` がこれ）
- 修正の方向性: 50行に「自分なら §6 の文言」と添える

---

## 前サイクル（総合レビュー C1・改善候補の「C2 デザイン」分）の反映確認
| 指摘・改善候補 | 結果 | 確認内容 |
|---|---|---|
| UI 仕様の旧い名前・値（README:74、graph-style:4・227、README の状態の行） | 済 | README の「ノード名」は `node.label-hidden`・`node[z]`・`node.is-selected`（2000）。graph-style §5 は 2000（§7 の 11、`style.ts:104` と一致）。冒頭の受入条件に T1-5-05〜08。`hop >= 2`・`z-index: 30／40`・`min-zoomed`・`subLabelMinZoomed`・`labelMinZoomed` の残りは、廃止の説明・使わないことの文脈と、純関数の中の説明コメント（graph-style:277）だけ |
| 楕円の決定を決定表に | 済 | README 決定表 #9（ユーザー決定 案B、呼び方・凡例は変えない、Sprint 2・4 への効き方）、#10（名前の出し分けのクラス化）、#11（重なり順） |
| `data-state="idle"` を UI 仕様に | 済 | errors.md §2 に値と見た目の規則、connection-status.md §3 に「カードでは使わない」、graph.md・detail-pane.md・login.md の状態表に反映。`App.css:258`・`screens.css:76`・`StatusView.tsx` と一致。色は値付きのセレクタだけで付いている（`App.css:87〜100`） |
| tokens.css の不足5件 | 済（文言は提案1） | `--border-width` を追加。`visually-hidden`・キーワード・`calc()` は例外に、「×」は `--font-size-xl` のまま |
| 自分を選んだ時の文言 | 済（提案2・4） | C2-2「あなた（山田 太郎）を選んでいます」。`selectionLine` に `selfId` の引数（graph.md §7。今の引数の並び `phase, nodes, selected, layout` の後ろに足す形で実装と矛盾しない）。名前は `select(id, name)` で生の名前が渡るので「あなた（あなた（…））」にはならない |
| PC で一覧を開くと図が小さい | 済 | C2-4 で Sprint 1 は現状のまま、Sprint 2 で左ペインへの移動を検討。869×318 の行の数値（拡大率 0.812、名前 9.7px、輪 174／241／309・68／94／120、2次・3次は 1.128 以上）を検算し一致 |
| ui-ellipse 未決1・2・4・6 の送り先 | 済 | README「Sprint 2 以降に送ること」。未決1は人の確認待ちが明記されている |
| 画素比と拡大率の境目の自動テストの範囲 | 済 | graph-style §9.1。`hideLabelsOnViewport` などを今の実装が指定していないことを `grep` で確認（0件） |
| graph.md §2.3.1・graph-style §6.1 の「1次と2次の組も重なる」 | 済 | 両方に 33 組の根拠と T1-5-06 の改訂を記載 |
| ログアウトの `disabled`（コードレビュー C1 提案） | 不十分 | 仕様の判断（C2-3）は妥当。テストの書き方が jsdom で退行を検出できない（要修正1・2） |

## 確認した観点
| 観点 | 結果 |
|---|---|
| 改善候補の「C2 デザイン」分の網羅 | 9件すべて対応（上の表） |
| 受入条件との整合 | S1-1-22 の追記は要修正1。S1-1-29 は login.md §2.3 の追記（空白だけは全員、括弧は入力のまま、人数はすぐ変える）と実装 `LoginScreen.tsx:182` が一致。S1-3-20 は「表記は UI 仕様」で自分の読み上げ文の変更と矛盾しない。S1-2-42 の6秒と「5秒で打ち切り」は `client.ts:12` の `FETCH_TIMEOUT_MS = 5000` と一致 |
| 既存のテストとの矛盾 | 「〜さんを選んでいます」「山田 太郎さんの詳細を表示しました」を自分で確かめている既存テストは無く、文言の変更で落ちるテストは無い。`App.login.test.tsx:205` は要修正2 |
| 実装の変更4件の追いやすさ | 申し送り §5 に場所（`view-text.ts`・`DetailPane.tsx:36`・`AppHeader.tsx:24`・CSS 10か所ほど）と変え方がある。`thin` は `App.css` 4か所・`screens.css` 9か所を確認。漏れは提案1・3 |
| アクセシビリティ（文言） | 「あなた（名前）」の順は図の名前（`selfLabel`）・キャンバスの読み上げ名（`canvasLabel`）と一致。見出し・一覧は名前が先のまま、という使い分けの理由が書かれている |
| アクセシビリティ（`aria-disabled`） | フォーカスはボタンに残り、Tab の順も変わらない。Enter・Space は `onClick` に来て `logout.sending` の判定（`App.tsx:121`）で止まる。ホバーなし・フォーカス枠ありの見た目、文字 7.3:1。読み上げ「ログアウト中…、使用不可」。ログイン画面の人のボタンと同じ方式 |
| トークンの追加と T1-5-01 | `--border-width` は `GRAPH_TOKEN_SOURCE` の対象外。照合のパーサーはコメントを先に除くので、2行にまたがる新しいコメントの影響なし。`tokens.test.ts`・`style.test.ts` 20件成功 |
| 旧い値の残り | 上の表。`disabled` の記述は app-shell・errors・README で `aria-disabled` にそろっている |
| 状態の網羅 | `idle` は一覧・グラフ・詳細の「成功・空・何も選んでいない」に入った。起動・カードでは使わない。自分の選択中の行は §2.4 の表の全状態に置き換えの注で効く。届かない状態は提案2 |
| スマホと PC の差 | 自分の選択中の行（右／下）、一覧を開いた時（スマホはキャンバスの大きさが変わらない）、ログアウト（Sprint 1 はどちらもヘッダー）、送り先（Sprint 2・4）が書き分けられている |
| 色のコントラスト | 新しい色の追加なし。送信中の文字は既存の値（7.3:1） |
| YAGNI | Sprint 2 以降の判断（間引き・左ペインへの移動）は送り先だけで、設計を先取りしていない |

## 総評
**要修正**。デザインの判断（C2-1〜C2-5、送り先）と改善候補の反映に誤りは無く、数値も検算で一致した。直すべきは、C2-3（`aria-disabled`）の退行を守るテストの書き方が jsdom では効かない点（要修正1）と、既存テストの弱くなるアサーションが申し送りに無い点（要修正2）。どちらも app-shell.md §5 と報告 §5 の数行の修正で済み、テスト設計に進む前に直せば次へ進めてよい。
