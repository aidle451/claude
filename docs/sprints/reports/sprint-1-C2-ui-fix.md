# Sprint 1 サイクル2 デザインレビューの指摘の反映

- 担当: ui-designer
- 日付: 2026-10-26
- 入力: `docs/sprints/reports/sprint-1-C2-ui-review.md`（重大0／要修正2／提案4）、前回の報告 `sprint-1-C2-ui.md`
- `.env` と依存のロックファイルは開いていない。社内フックによる停止は無かった
- `sprint-1.md` は直していない（受入条件の文案は §4）

## 1. 結論
要修正2件・提案4件、計6件すべて反映した。仕様の中身（`aria-disabled` にする判断・文言・見た目）は変えておらず、確かめ方・書き方・申し送りの修正だけ。

## 2. 変更したファイル
| ファイル | 変更 |
|---|---|
| `docs/design/ui/app-shell.md` | 状態の行。§5 のログアウトの部品の表（失敗後は `aria-disabled` が `true` でない）。「確かめ方」の項を新設（jsdom で区別できる4点、実ブラウザでの確認の送り先） |
| `docs/design/ui/errors.md` | §4 の「`aria-disabled` を外し」→「`true` でなくし（`false` または属性なし）」 |
| `docs/design/ui/README.md` | 生の値の例外に 1023px、`calc()` の単位の無い係数と `100%` を明記 |
| `packages/web/src/styles/tokens.css` | 冒頭のコメントの例外を README に合わせた（値の変更なし。照合の対象の変数は触っていない） |
| `docs/design/ui/graph.md` | §2.4 に「あなた（…）は今の図には入っていません」が画面の操作ではほぼ届かないこと、純関数のテストで確かめること |
| `docs/design/ui/detail-pane.md` | §2.1 の部品の表「表示の読み上げ」に自分の場合の文言 |

## 3. 指摘への回答
| # | 重大度 | 指摘 | 回答 |
|---|---|---|---|
| 1 | 要修正 | 送信中のフォーカスを `document.activeElement` で確かめても、jsdom では `disabled` に戻されても成功する | **反映**。`app-shell.md` §5 に「確かめ方」を新設。(1) 送信中のボタンは `aria-disabled` が `'true'` で **`disabled` 属性を持たない**（`button.disabled === false`・`hasAttribute('disabled') === false`）。これが `disabled` への退行を検出する要。(2) その状態でもう一度押しても `DELETE /session` は1回だけ（`disabled` が無いので `onClick` が呼ばれ、アプリの判定で止まっていることを確かめられる。Enter で確かめるなら `userEvent`。`fireEvent.keyDown` はクリックにならない）。(3) 失敗後は `aria-disabled` が `'true'` でない・文言が「ログアウト」。(4) `document.activeElement` は付けてよいが、それだけでは守れないと明記。実ブラウザのフォーカスは Sprint 4 の E2E か動作確認の手順へ |
| 2 | 要修正 | `App.login.test.tsx:205` の `disabled === false` が常に成功するのに申し送りに無い | **反映**。§5 の tester への申し送りに追加。`app-shell.md` §5 の確かめ方 (3) にも「`button.disabled === false` では確かめない」と書いた |
| 3 | 提案 | 生の値の例外（1023px、`calc()` の係数・`100%`）、古いコメントが申し送りから漏れ | **反映**。README の例外と tokens.css の冒頭のコメントを直した。developer への申し送りに `App.css:2`・`screens.css:2`・`App.css:176` を足した（§5） |
| 4 | 提案 | 「あなた（…）は今の図には入っていません」は画面の操作で届かない | **反映**。`graph.md` §2.4 に、届かない理由と「`selectionLine` の純関数のテストで確かめ、画面のテストで無理に作らない」を追記。文言は残した |
| 5 | 提案 | errors.md「`aria-disabled` を外す」と申し送り `aria-disabled={loggingOut}` の食い違い | **反映**。errors.md §4・app-shell.md §5 を「`true` でない（`false` または属性なし）」に。ログイン画面（`login.md` §3.2、`App.login.test.tsx:146` の `not.toBe('true')`）と同じ書き方。実装は `aria-disabled={loggingOut}` のままでよい |
| 6 | 提案 | detail-pane.md §2.1 の表に自分の読み上げ文が無い | **反映**。§2.1 の表に「自分の詳細なら『あなた（山田 太郎）の詳細を表示しました』」を追記 |

## 4. 受入条件の文案（オーケストレーター・architect の判断）
S1-1-22 の C2 デザインでの追記（今の文「送信中にもう一度ログアウトの操作をしても `DELETE /session` は1回だけで、送信中もフォーカスはログアウトのボタンに残る」）は、jsdom の自動テストでは後半を確かめられない。次の文への置き換えを提案する。

- **S1-1-22 の追記部分の文案（自動）**: 「送信中のログアウトのボタンは、使用不可を `aria-disabled` で示し `disabled` 属性を付けない。送信中にもう一度ログアウトの操作をしても `DELETE /session` は1回だけ（確かめ方は UI 仕様 `app-shell.md` §5）」
- 実ブラウザでフォーカスがボタンに残ることは、自動の受入条件に入れず、動作確認の手順（または Sprint 4 の E2E）で確かめる

## 5. developer・tester への申し送り（前回の報告 §5 への追加・差し替え）

### developer（C2 開発）
- 前回の 3（ログアウトのボタン）: `aria-disabled={loggingOut}` のままでよい（失敗後に `aria-disabled="false"` が残っても仕様どおり）。`disabled` は付けない
- 前回の 4 に追加: `App.css:2`・`screens.css:2` の「生の値は @media の 1024px だけ」のコメントを、README「アクセシビリティの原則」の例外を指す形に直す。`App.css:176` の「報告に記載」も README の例外を指す形に替える
- 前回の 2 の補足: 読み上げ文の正は `detail-pane.md` §2.1 と §6（両方にそろえた）

### tester（C2 テスト設計）
- 前回の 1 のうちログアウトの部分を差し替え: `app-shell.md` §5「確かめ方」の (1)〜(3) で書く。要は「送信中に `aria-disabled` が `'true'` で `disabled` 属性が無い」。`document.activeElement` だけ・押下回数だけでは `disabled` への退行を検出できない
- **既存のテストの直し**: `App.login.test.tsx:205` の `expect((again as HTMLButtonElement).disabled).toBe(false)` を、`expect(again.getAttribute('aria-disabled')).not.toBe('true')` に替える（同じファイルの 146 行と同じ形）。C2-3 の後は `disabled` を一度も付けないので、今の式は常に成功し、失敗後に使用不可のまま残る不具合を見逃す
- 自分が今の図に入っていない時の文言は、`selectionLine` の純関数のテストで確かめる（`graph.md` §2.4）。画面のテストでこの状態を作らなくてよい
- 詳細の読み上げ文（自分）は `detail-pane.md` §2.1・§6

## 6. PC とスマホの両方への反映の確認
| 変更 | PC | スマホ |
|---|---|---|
| ログアウトの確かめ方・失敗後の属性 | ヘッダー | Sprint 1 はスマホもヘッダー。同じ（`app-shell.md` §5 の表は「同じ」のまま） |
| 生の値の例外 | 1024px の `min-width` | 1023px の `max-width`（横向きの指定）も例外として明記 |
| 自分が図に入っていない時の文言 | 「（詳細は右に出ています）」 | 「（詳細は下に出ています）」。届かないことの注は両方に効く |
| 自分の詳細の読み上げ文 | 共通の部品 | 共通の部品（詳細シート） |

## 7. 未決事項
1. S1-1-22 の追記部分の置き換え（§4）の採否
2. 前回の報告 §9 の 1・2（ピンチ時の名前の重なりの人の確認、Sprint 2 で一覧を左ペインへ移すか）は変わらず
