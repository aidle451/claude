# Sprint 5 サイクル2 開発（developer）

- 元: 総合レビュー C1 `sprint-5-C1-review.md` §6 の #5・#6・#7・#10
- 進め方: TDD。振る舞い・CSS を変える所は先にテストを直す・足し、失敗（6件）を確かめてから実装した

## 1. 項目ごとの回答

| # | 内容 | 回答 | 内容 |
|---|---|---|---|
| 5 | ホバーを `@media (hover: hover)` に包む＋ CSS の照らし合わせ | 反映 | `mobile.md` §13 の範囲の10個を、場所と順を変えずに `@media (hover: hover) { … }` で包んだ（`App.css` 3か所・`screens.css` 4か所・`search.css` 1か所・`connect.css` 1か所。下のタブはサイクル1 の `(max-width: 1023px) and (hover: hover)` のまま）。打ち消す組（`.peer-option[aria-disabled='true']:hover`、未読の `.notice__toggle:hover`）は元の規則より後ろのまま。中身は変えていないので、マウスのある PC の見た目は同じ |
| 6 | `.graph-stage` の `--graph-height-mobile` の1行を消す | 反映 | `screens.css` の既定の `.graph-stage` から `height: var(--graph-height-mobile);` を消した。縦向きは `mobile.css`、横向き・PC はそれぞれの `@media` が高さを決めるので効き方は変わらない。トークン本体は `tokens.css` に残してある（ui-designer が消す） |
| 7 | 「閉じる（詳細）」の名前の空白・`tabText` を名前で・隠した文を消す | 反映 | (1) テストの手助け `tabText` を読み上げの名前（`dom-accessibility-api` の `computeAccessibleName`。testing-library の `getByRole` の name と同じ計算）で見る形にし、`test/screen.ts` に `accessibleName` を足した (2) 文字（`textContent`）で名前を見ていたテスト3か所（シートの「閉じる（詳細）」、ヘッダーの「お知らせ」の 3件・120件）を名前で見る形にし、「ボタンの中に `.visually-hidden` が無い」ことの確かめを足した（下のタブの「お知らせ」にも） (3) 実装: 「閉じる（詳細）」は `aria-label="閉じる（詳細）"`・見える文字「閉じる」にし、隠した文を消した。ヘッダーと下のタブの「お知らせ」は `aria-label`（`noticeLabel`）だけにし、隠した文「（未読 n件）」を消した。名前の元はどれも1つ |
| 10 | MainScreen の切り出しの判断 | 切り出さない（理由は §2） | |

## 2. #10 MainScreen を切り出さない理由
- サイクル2 の直し（#5〜#7）は CSS・`DetailPane`・`AppHeader`・`BottomTabs` だけで、`MainScreen.tsx` に及ばない（総合レビュー C1 の提案5 の判断の目安「サイクル2 で変える所が MainScreen に及ぶか」に当たらない）
- コードレビュー C1 の提案3 の前半（タブの見出しの決め方が2か所）は、サイクル1 の直しで `tabHeadingId` の1か所にまとまっている（`useMobileNav.ts` の `tabHeadingTarget`）。残っているのは「きっかけごとの動き」（`showSelectionSheet`〜`openSheet`、`MainScreen.tsx` 135〜301 行）
- この部分は `select`・`backToSelection`（詳細の読み込み・`PaneView`・読み上げ）と、スマホのタブ・シート・フォーカスを1つの関数の中で順に呼んでいる。`mobile.md` §14 の `applyMobileNav(state, event)` の純関数にするには、詳細の読み込みと読み上げの副作用を「何をするかの印」に分けて返す作りに変える必要があり、PC の動きにも触れる。状態の移り変わりのテスト（`App.mobile-*.test.tsx`）は多いが、会の直前のサイクル2 で作りを変える危険に見合う利点（今は 562 行で、各関数は短く1つの表 §9 と1対1）が小さい
- 切り出す時期の目安: スマホのきっかけを足す・変える次の機会（Sprint 6 以降）か、`MainScreen.tsx` が 600 行を超えた時。その時は §9 の表のきっかけごとに「タブ・シート・フォーカスの行き先」だけを返す純関数を `mobile-nav.ts` に置き、詳細の読み込みは今の関数に残す形から始める

## 3. 変更したファイル
- `packages/web/src/App.css`（ホバー3か所）
- `packages/web/src/screens/screens.css`（ホバー4か所、`.graph-stage` の1行を削除）
- `packages/web/src/screens/search.css`（ホバー1か所）
- `packages/web/src/screens/connect.css`（ホバー1か所。2つの規則を同じ `@media` に）
- `packages/web/src/screens/DetailPane.tsx`（「閉じる（詳細）」を `aria-label` に）
- `packages/web/src/components/AppHeader.tsx`（隠した文を削除、説明の注を直した）
- `packages/web/src/screens/BottomTabs.tsx`（隠した文を削除）
- `packages/web/package.json`・`package-lock.json`（開発用の依存 `dom-accessibility-api` `^0.5.16` を足した。すでに testing-library の依存として同じ版が入っていたもので、新しく取得はしていない。`npm install` は「up to date」。依存の印 `node_modules/.deps-stamp` も今の内容に合わせたので、次の `up` で入れ直しは起きない）
- `packages/web/src/test/dom-accessibility-api.d.ts`（新規。0.5 は `exports` に型の条件が無く `moduleResolution: Bundler` で型を見つけられないため、使う1関数だけ型を書いた）
- テスト（この回は回帰のテストを developer が書いてよい、の指示による）
  - `packages/web/src/test/screen.ts`（`accessibleName` を足した）
  - `packages/web/src/test/mobile-screen.ts`（`tabText` を名前で見る形に）
  - `packages/web/src/screens/layout-css-s5-hover.test.ts`（新規 16件: `:hover` を含む規則はすべて `(hover: hover)` の中・数が 11 以上、13 の宣言の値が今のまま、打ち消す組の順、`--graph-height-mobile` を参照する規則が無い）
  - `packages/web/src/App.mobile-sheet.test.tsx`（「閉じる（詳細）」を名前で・隠した文が無い）
  - `packages/web/src/App.notifications.test.tsx`（ヘッダーの「お知らせ」を名前で・隠した文が無い）
  - `packages/web/src/App.mobile-tabs.test.tsx`（下のタブの「お知らせ」に隠した文が無い）

## 4. 実行した確かめ（すべて Docker 経由）
| コマンド | 結果 |
|---|---|
| 先に失敗を確かめた（4ファイル） | 6件失敗（ホバー・トークン・名前の元3種）→ 実装後 87件すべて成功 |
| web `npm test` | 96ファイル・1917件 成功 |
| api `npm test` | 47ファイル・704件 成功 |
| shared `npm test` | 3ファイル・10件 成功 |
| 型チェック web・api・shared・`typecheck:e2e` | すべて 0（成功） |
| Lint web・api・shared | すべて成功 |
| 整形の確かめ web・api・shared・ルート | すべて成功 |
| E2E `docker compose run --rm e2e` | pc・sp とも成功（2 passed、プロジェクト違いの2件は設計どおり skip） |

- 注: E2E はシードを入れ直すので、開発 DB はシードの直後の状態

## 5. 仕様・テストへの疑義、残課題
- ui-designer へ: `app-shell.md` §5.1 などに「隠した文で件数を読ませる」書き方が残っていれば、「名前（`aria-label`）で読ませる。隠した文は置かない」に直してほしい（実装はそうなった）。`tokens.css` の `--graph-height-mobile` は参照が無くなったので消してよい（照らし合わせのテストは値の参照だけを見るので、消しても落ちない）
- tester へ: 実際の Chromium での名前（「閉じる（詳細）」が空白なし、「お知らせ（未読 n件）」）は、サイクル2 の動作確認（S4-1-33）で見てほしい。jsdom の名前の計算は CSS を当てないので、L1 の空白は jsdom では再現しない（今回のテストは「隠した文が無い」ことで原因の側を押さえた）。ホバーのある PC で行・ボタンの灰色が今どおり出ること、タッチのまね（375×812）で押した後に残らないことも見てほしい
- E2E でシートの「閉じる」を名前で探す形にするか（今は `.sheet__close`）は tester の判断
