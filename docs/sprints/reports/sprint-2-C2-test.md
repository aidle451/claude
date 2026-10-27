# Sprint 2 サイクル2 テスト設計（見直し）の報告

- 日付: 2026-10-27
- 担当: tester（モードA）
- 入力: `docs/sprints/sprint-2.md`（受入条件94件: 自動78・手動16、改善候補の「C2 テスト設計」「C2 動作確認」）、C2 設計 `sprint-2-C2-design.md`・`-design-fix.md`、C2 デザイン `sprint-2-C2-ui.md`・`-ui-fix.md`・`-ui-fix2.md`、置き方の計算 `sprint-2-C2-layout-calc.md`・`-layout-calc2.md`、UI 仕様 `docs/design/ui/`（peer-group.md §2.6〜§2.6.2・§3.2・§3.6・§4.5・§6、detail-pane.md §0.1・§8、graph.md §2.5・§4.2・§7、graph-style.md §4.6・§6.2・§9.2、notifications.md §2.2・§3.4）、総合レビュー C1 `sprint-2-C1-review.md`、コードレビュー C1 とその修正、動作確認 C1 とその修正
- 実装コードは変えていない（一時的に戻した確かめは元に戻し、`git status` で実装のファイルに差分が無いことを確かめた）。コミットはしていない
- 社内フックに止められたことは無かった。`.env` は読んでいない。認証情報らしき値・Cookie の値・誤検知される綴り（N・D・A の3文字が続く綴り、英字1文字の変数名とドットとプロパティ名 key の組）は書いていない（変更・追加したファイルを検索して0件を確かめた）

## 1. 結論
- 担当の7件はすべて行った。変更・新設の受入条件（PG-2-11・PG-2-22・PG-2-24 (4)・PG-3-06・PG-4-05 (7)）と、UI 仕様のサイクル2 の変更（置き方 (A)・(B)、凡例の補足、見出しの送り方、詳細の並び、案内の文言）にテストを書いた。実装前なので失敗するもの（api 19件・web 90件）は、すべて「まだ実装が無い」ことが理由（§5）
- テストの後片付け `reset` を DELETE に差し替えた（`packages/api/src/test/db.ts`。data-model §3・§3.2 のとおり。シードの TRUNCATE は変えていない）。api 全件を3回続けて実行し、DB のチェックポイントの同期ファイル数は最大 1199（C1 の測定は最大 30429）、時間は最大 0.67 秒（C1 は最大 26.2 秒）
- コードレビュー C1 提案1〜3 の回帰テスト3件を足し、**修正を1つずつ一時的に戻すと、対応するテストだけが失敗する**ことを確かめた（戻した後は元に戻して全件成功）
- 確認手順書 `docs/sprints/sprint-2-checklist.md` を改訂した（不備3件、C2-105 の書き直し、C2-224・C2-231・C2-331・C2-F1 の追加、C2-630 のサイクル2 対応）。計測の道具 `e2e/manual/measure-heading.mjs` を新しく書き、`e2e/manual/label-overlap.js` をサイクル2 の仕様に合わせた
- 自動78件はすべてテスト名に受入条件 ID がある（ファイルを読んで機械的に突き合わせた。§7）

## 2. 実行したコマンドと結果
| コマンド | 変更前（このテスト設計を始めた時） | 変更後 |
|---|---|---|
| `docker compose exec -T api npm test` | 31ファイル 462件 すべて成功 | 32ファイル 494件（成功 475・**失敗 19**）。3回続けて実行し3回とも同じ |
| `docker compose exec -T web npm test` | 37ファイル 575件 すべて成功 | 42ファイル 748件（成功 658・**失敗 90**） |
| `docker compose exec -T api npm test -w @scb/shared` | 2ファイル 7件 成功 | 同じ |
| `docker compose exec -T api npm run lint`（api・shared）／`docker compose exec -T web npm run lint` | 成功 | 成功 |
| `docker compose exec -T api npm run typecheck`（api・shared） | 成功 | 成功 |
| `docker compose exec -T web npm run typecheck` | 成功 | **失敗1**: `created-check.test.ts` が読む `findCreatedGroup` がまだ `peer-group/form.ts` に無い（実装前のため。開発で解消） |
| `format:check`（api・web） | 成功 | 成功 |

- 前回からの差分: 新たに失敗するのは、このテスト設計で足した・期待を変えたテストだけ（§5 の一覧）。サイクル1 から成功していたテストで、期待を変えずに失敗に転じたものは無い
- 期待を変えたサイクル1 のテスト（仕様の変更による。§6）: `read-body.test.ts` の1件（受入条件の冒頭の読み替え）、`group-elements.test.ts` の1件（390×388 で拡大しても名前を出さない）、`group-layout.test.ts` の比べ方（段の数え直しに）

## 3. 担当分の結果

### 3.1 変更・新設された受入条件のテスト（実装前なので失敗してよい）
| 受入条件 | 追加・変更したテスト | 今の結果 | 失敗の理由 |
|---|---|---|---|
| PG-2-11（新設） | `api/src/routes/body-utf8.test.ts`（新規 18件）: (1)〜(5) の正しくない並び・Shift_JIS（charset 付きも）→ 400 と行が増えない、前提の確認（印を a にすると 201）、(6) Cookie なし → 400、(7) DB 接続エラー → 400 で DB に問い合わせない、マイグレーション未完了 → 400、(8) 4097 バイト → 413（Cookie なしも）、(9) 正しい U+FFFD → 201 で残る、(10) BOM → 201、(11) 誘いの memo に 0xFF → 400・行が増えない／a なら 201、(12) 既読 → 400／a なら 200、(13) ログイン → 400 で Set-Cookie なし／a なら 200 で Set-Cookie あり、(14) 正しい UTF-8 に charset=shift_jis → 201 で名前のまま | 7件成功・11件失敗 | 本文の読み込みがまだ正しくない並びを置き換え文字にして受け付ける（`read-body.ts` の変換が厳密でない）。成功の7件は「受け付ける」側と 413 で、今の実装でも満たす |
| PG-2-11（単体） | `api/src/http/read-body.test.ts`: 0xFF → 400 の AppError（読み替え）、途中で切れた並び・本文の最後で切れた並び・サロゲートの形・長すぎる書き方・U+10FFFF 超え・単独の続きのバイト → 400、チャンクの最後が多バイト文字の途中で終わる → 400（読み終えた時の残りの確かめ）、U+FFFD はそのまま、上限超えは正しくない並びがあっても 413 | 8件失敗・2件成功 | 同上 |
| PG-3-06（追記） | `notifications.test.ts` に1件: text/plain → 400、Content-Type なし → 400（バイト列で送る）、400 で既読にならない、未知のプロパティ → 200、charset=utf-8 → 200 | 成功 | 実装はすでにこの扱い（設計 C2 の見込みどおり） |
| PG-4-05 (7)（追記） | `group-invitations.test.ts` の既存の1件に Content-Type なし → 400 と行が増えないことを足した | 成功 | 同上 |
| PG-2-04 (6)（確かめ） | `peer-groups-create.test.ts` に1件: Content-Type なし → 400・行が増えない（設計の修正 §5 の「既存のテストにあるか確かめる」→ 無かったので足した） | 成功 | 同上 |
| PG-2-22（書き直し） | `web/src/App.group-create-unreachable.test.tsx`（新規 19件）: peer-group.md §6 の (a)〜(i)。(a) 補足・ボタン・空の結果の文・network を自動で呼ばない・フォーカスは「作る」、(b) 中心が佐藤 花子でも自分の network を1回・確かめている間は aria-disabled で要求が増えない・「確かめています…」、(c) 作れていた／見つからない（グループ無し・memberCount 2・自分との線が無い・名前違い）、(d) 503・API_UNREACHABLE・500 → 「まだ確かめられません」で図はエラーにならず同じ図、(e) 押した後もエラー表示・入力・ボタンが残りフォーカスはボタン、(f) 中心が自分なら図を作り直す（読み込み中なし）・中心が佐藤 花子なら変えない・確かめている間に中心を変えたら変えない、(g) 400・503 では出さない、(i) 次の「作る」で消える。確かめている間に離れた時は読み上げず、開き直すと結果の文がある | 2件成功・17件失敗 | 「作れたか確かめる」の表示と処理がまだ無い。成功の2件は (g)（今の実装は 400・503 で補足を出さない） |
| PG-2-22（判定の純関数） | `web/src/peer-group/created-check.test.ts`（新規 8件）: `findCreatedGroup(network, sentName, myId)` | 8件失敗 | 関数がまだ無い（型チェックも1件失敗） |
| PG-2-24 (4)（追記） | `App.group-create-unreachable.test.tsx` の1件: 待つ間にお知らせへ移る → API_UNREACHABLE → 表示・フォーカスのまま、network を取り直さない、読み上げが「作れたかどうかを確かめられませんでした…」（503 の文ではない）、開き直すと入力・補足・ボタン | 失敗 | 今の実装は 503 と同じ「作れませんでした」の文 |

### 3.2 UI 仕様のサイクル2 の変更に合わせたテスト（受入条件の文は変わらないが、UI 仕様に委ねた部分）
| 受入条件（UI 仕様） | テスト | 今の結果・理由 |
|---|---|---|
| PG-6-24（graph-style.md §4.6.3・§4.6.4 の G1〜G9、§9.2） | `graph/group-layout.test.ts` を書き直した（154件）。§4.6.2・§4.6.3 の (A) 段1→段2a→段2b→段3→段4、(B) 段B1→段B2→段3→段4 をテストの中で数え直し、実装の位置と `labelRoom` を照らす。入力は §9.2 の5つ・4つ・6つ、キャンバスは 375×373 を足した7つ。G2（段1 は点と名前、ほかは点）、G7、G9（対象が1個以上あることも確かめる）、614×433・6つで中心の箱と重ならない、`labelRoom` が真偽で返る | 109件成功・45件失敗。数え直しの段の数（21通り）は developer の計算（calc2 §3.1）とすべて一致した（テストの道具が正しい前提の確かめ）。失敗は、実装がまだサイクル1 の置き方で `labelRoom` を返さないため |
| PG-6-20・PG-6-24（§2.1・§6.2・G8） | `graph/group-elements.test.ts`: data に `labelRoom`（PC は true、390×388 は false）、390×388 で拡大 1.13 でも label-hidden のまま（期待を変えた）、`labelRoom` を手で与えた時の `!vis.sub \|\| !labelRoom`、`labelRoom` が false でも選ぶと名前が出る | 4件失敗（`labelRoom` がまだ無い） |
| PG-6-22（graph.md §2.5・§7 の凡例の補足） | `graph/view-text.test.ts` に2件（`legendItems` のグループがいる時の並び `ring, size, group, group-note, edge, …, membership`、いない時・読み込み中・エラーには無い）、`App.graph-groups.test.tsx` に2件（補足の `li.graph-legend__item--group-note` が「四角: ピアグループ」のすぐ後、グループが無い図には無い） | 2件失敗・2件成功（補足がまだ無い。「無い」側は今も満たす） |
| PG-3-31 の自動の部分（detail-pane.md §0.1・§8） | `App.mobile-scroll.test.tsx`（新規 7件）: スマホの配置で「お知らせ」「ピアグループを作る」「閉じる」「やめる」→ `#detail-title` を `scrollIntoView({ block: 'start' })` の後に `focus({ preventScroll: true })`。PC では見出しの scrollIntoView を呼ばない | 6件失敗・PC の1件成功 |
| PG-4-25 の補足（peer-group.md §4.5） | 同じファイルの2件: 作った直後の `<summary>` を `scrollIntoView({ block: 'center' })` の後に `focus({ preventScroll: true })`（PC・スマホ） | 失敗 |
| PG-3-31・PG-4-25・PG-6-22 の CSS（detail-pane.md §0.1・peer-group.md §4.6・graph.md §2.5） | `screens/layout-css.test.ts`（新規 7件、node 環境で src の CSS を読む）: スマホの `.detail-pane` に `min-height: var(--detail-min-height-mobile)`、PC で `var(--space-0)`、`#detail-title` の `scroll-margin-top`、`.invite[open]` の `min-height`、補足の字下げと PC の `display: none`、トークン2つ | 6件失敗・トークンの1件成功（トークンは ui-designer が追加済み） |
| PG-4-20・PG-4-25（peer-group.md §3.2・§3.6 の並びと文言） | `App.group-detail.test.tsx` に1件（「仲間を誘う」が詳細の最後）、`App.group-create.test.tsx` に1件（案内の新しい文言、メンバーの後・「仲間を誘う」の直前） | 2件失敗（並びと文言がサイクル1 のまま） |
| PG-4-21（peer-group.md §4.2。開発 C1 の決定の記録） | `App.group-detail.test.tsx` に1件: 例「例: 山田」と aria-describedby | 成功（実装済み） |
| PG-4-23（notifications.md §2.2・§3.4。開発 C1 の決定の記録） | `App.notifications.test.tsx` に2件: 409 の後の取り直しが 503 → 一覧を残し、409 の message が残り、ボタンが押せる。誘いの項目には状態によらず role="alert" の入れ物 | 成功（実装済み） |

### 3.3 テストの後片付けの差し替え（`reset` を DELETE に）
- `packages/api/src/test/db.ts`: `reset` を、1つのトランザクションで `RESET_DELETE_ORDER`（data-model §3 の順: notifications → group_invitations → peer_group_members → peer_group_interfaces → peer_groups → connections → connection_requests → peer_interfaces → interfaces → peers）の条件なしの DELETE にした。`src/db/truncate.ts`（シードと共用の TRUNCATE）は変えていない（developer の担当。設計の決めのとおりシードは TRUNCATE のまま）
- `packages/api/src/test/db.test.ts` に5件足した（設計 §3.3 の提案を含む）
  1. 消す順の一覧が `BUSINESS_TABLES`（シードの対象）と同じ10テーブルで重複が無い
  2. 消す順が data-model §3 のとおり
  3. スキーマのすべての外部キー（information_schema から読む）について、参照する側が参照される側より先に消える（表を足した時の順の誤りを見つける）
  4. ほかの接続が peers を読んだまま（ACCESS SHARE のロック）でも、3秒以内に終わる（TRUNCATE の強いロックを取らない）
  5. 1つのトランザクション: peers の DELETE を一時的なトリガーで失敗させると、先に消すお知らせ・グループも残る（トリガーはテストの中で消す）
- 差し替える前の TRUNCATE で実行し、2〜5 が失敗することを確かめた（1 は一覧がまだ無いため失敗）。差し替えた後は19件すべて成功
- 測定（api 全件を3回続けて。DB のログ `checkpoint complete`）: 同期ファイル数の最大は 1113・1161・1199、時間の最大 0.67 秒。C1 の測定（`sprint-2-C1-check-fix.md` §3: 最大 30429 ファイル・26.2 秒）より大きく減った。残りはシードのテストの TRUNCATE（設計どおり残す）。`migrate.test.ts` の最初の `CHECKPOINT` は残してある。全体の時間は 119・87・101 秒（C1 は 87〜309 秒）

### 3.4 PG-2-24 のテスト名と API_UNREACHABLE
- `App.group-create-race.test.tsx` の総合レビュー C1 要修正3 で挙がった5件（「お知らせ」へ移る 201・佐藤 花子を選ぶ 201・送信中の「やめる」・失敗の後の「やめる」・お知らせへ移る 503）のテスト名の末尾に `PG-2-24 (1)〜(3)` を足した（中身は変えていない）。冒頭の注にも ID と、(4) の置き場所を書いた。残りの3件（何もしない時の前提、下書きを捨てる、開き直して送信中のまま）は PG-2-20・PG-2-22 のまま（PG-2-24 の文に当たる部分が無い）
- **API_UNREACHABLE の場合は足した**（受入条件 PG-2-24 (4) がサイクル2 で追加されたため。§3.1）。離れた後の 400 は足していない（受入条件に無く、実装は 503 と同じ分岐。開発 C1 の報告 §5）

### 3.5 コードレビュー C1 提案1〜3 の回帰テスト（`App.notifications-race.test.tsx`、新規3件）
| 提案 | テスト | 一時的に戻した箇所 | 戻した時 |
|---|---|---|---|
| 1. 409 の後の取り直しが別の項目の返事を上書きする | 誘い2件。ラボの「参加する」が 409 → 一覧の取り直しを止めたまま防災テックの会の「参加する」が 200 → 古い一覧（防災テックの会が返事待ち）が届いても「参加しました」のまま・ボタンが戻らない（PG-4-23） | `NoticesView.tsx` の、取り直しの応答に手元の返事の結果を重ねる行を無効にした | このテストだけ失敗 |
| 2. 件数が既読より先に読まれた GET /me の値で残る | 既読の要求を止めたまま「参加する」が 200 → 既読の応答が届くまで GET /me を送らない。既読の後に読んだ値（3）が件数に残る（既読の前なら 5 を返す偽の API）（PG-4-22） | 返事の後の GET /me を、進行中の既読の要求を待たずに送る形にした | このテストだけ失敗 |
| 3. 中心の切り替え中の静かな取り直しで読み上げが消える | 中心が佐藤 花子 → 「参加する」の応答を待つ間に「自分を中心に戻す」→ 承認の 200 で静かな取り直し → 取り直しの応答で「あなたを中心にした図を表示しました」が `.graph-message` に入る（PG-4-24） | `MainScreen.tsx` の、静かな取り直しが切り替えの読み上げを引き継ぐ所を `false` にした | このテストだけ失敗 |
- 3回とも、戻した後に `git checkout -- <そのファイル>` で元に戻し、`git status` で実装のファイルに差分が無いこと、3件が成功することを確かめた。ほかの担当と並行していない時間に行った

### 3.6 テストのローカル関数の同じ名前（判断と対応）
- **まとめた**（中身が同じで、ファイルの状態に依存しないもの）
  - web の `openMain`（7ファイルに同じ中身）→ `test/screen.ts` の `openMain` にまとめ、ローカルの定義を消した。中身の違う `App.graph-resize.test.tsx` の `openMain`（偽の API も入れ、人のノードを待つ）は `openMainAndDrawPeople` に改名した（同じ名前で中身が違う関数を残さない）
  - web の `centerOn`（App.graph.test.tsx）→ `test/screen.ts` へ移した（新しいテストでも使うため）
  - web の `badgeText`（App.notifications.test.tsx）→ `test/groups-screen.ts` へ移した（同上）
  - api の `expectClose`（4ファイルに同じ中身）→ `test/app-helpers.ts` へ移した
  - web の `seedLikePersons` の中身（group-layout.test.ts）は `test/group-layout-input.ts` の `personsByCounts` と同じだったので、それを呼ぶ形にした
- **まとめない**（ファイルごとに中身が違う・ファイルの DB や偽の API に依存する）: api の `app()`（各ファイルの testDb を閉じ込める）、`install()`（ファイルごとに偽の API の応答が違う）、`asA`・`cookieOf`・`rows`・`post`、web の `announceText`・`cancelButton`（2ファイルだけで、選び方が同じ。次に3つ目が要る時にまとめる）。共通の補助と同じ名前のローカルの定義は無い（`openMain`・`expectClose`・`centerOn`・`badgeText` を `git grep` で確かめ、定義は共通の補助の1か所だけ）
- 新しい共通の補助: api の `callBytes`（本文をバイト列のまま送る。文字列の本文は Request が text/plain を自動で付けるので、Content-Type なしの確かめにも使う）・`utf8With`（印の所に任意のバイトを差し込む）。web の `stubMatchMedia` を `max-width: 1023px` の問い合わせにも答えるようにした（PC なら false、スマホなら true。detail-pane.md §8 の例の問い合わせ）

### 3.7 確認手順書の改訂（`docs/sprints/sprint-2-checklist.md`）
| 項目 | 内容 |
|---|---|
| 不備1（C2-A1 手順5） | 共通のルール8 を足した: 日本語は JSON の `\uXXXX` の ASCII で書き、コンテナの node で UTF-8 のファイルにして `--data-binary @ファイル` で送る（`mkjson`）。手順5 を書き換え、`-d` に日本語を書くとサイクル2 では 400 になることを参考に書いた |
| 不備2（C2-R2b） | 期待を「データベースに接続できません」**または**「APIに接続できません」、6秒以内に。StrictMode の2回の要求で打ち切りに当たる仕組み（ADR 0005 (1)）を注に |
| 不備3（C1-402） | 連鎖して失敗してよいテストを Sprint 2 の値（ずれ検知1・seed 15・5ファイル各1、目安 21件・7ファイル）に。件数ではなく「ほかの失敗が足した列を含む peers への insert の失敗であること」を合否にした |
| PG-2-24 の実ブラウザ（C2-224、新規） | 道具なしで `docker compose pause db; sleep 4; docker compose unpause db`（打ち切りの手前）と `sleep 10`（打ち切りの後ろ）の間に「作る」→「お知らせ」を押す。(1)(2)(4) を通し、(4) は開き直して「作れたか確かめる」まで。(3) の 503 は速すぎて離れる前に届くので画面のテストだけで確かめると書いた |
| PG-1-05（C2-105、書き直し） | 「ほかの担当がテスト・確認・変更をしていない時間に、この確認だけを行う。オーケストレーターが始めと終わりを伝える」を明記。前提の確かめ（作業ツリーが空・ブランチ・確かめ専用のボリュームの残り）、開発 DB の件数を前後で数える手順0・10、起動時のマイグレーションのログ、お知らせの件数 0、途中で止まった時の戻し方を足した |
| 打ち切りの後の作成（C2-231 = PG-2-31、新規） | `docker compose pause db` → 作る（約5秒で補足とボタン）→ DB を止めたまま確かめる（「まだ確かめられません」、図はエラーにならない）→ `unpause` → 確かめる（「作れていました」、図に出る）→ psql で行数1。名前は SQL の `U&'\XXXX…'` で ASCII だけで書く |
| スマホの見出し（C2-331 = PG-3-31、新規） | 新しく書いた `e2e/manual/measure-heading.mjs` で、`GET /notifications` を 1.5秒遅らせ、押した直後・届いた後・作るを押した直後の見出しの上端（0〜40）、一覧の1件目・名前の入力欄が画面に入るか、作った直後の「仲間を誘う」の上端（300〜450）を測る。PC でも測って比べる。R1 の最後に置いた（鈴木 一郎 としてグループを作るため） |
| 時間のテストの揺れ（C2-F1、新規） | web の全件を10回（うち3回は api の全件と同時）くり返し、`--reporter=verbose` で時間のテスト2件の結果を残す。揺れても上限は緩めず報告する |
| C2-630 | サイクル2 の置き方に合わせて期待を更新（スマホは `labelRoomFalse` が全部・`overlaps` 0、1024×768 は `overlappedGroups` 0・`labelRoomFalse` が「防災テックの会」）。手順2b（スマホの凡例の補足・キャンバスの大きさが変わらない）・4b（グループ6つ）・7（スマホで選んだ名前が中心・1次に重ならず収まる。§9.2 の手動の確認 (2)）を足し、R1 の実行順に入れた |
| 道具 | `e2e/manual/label-overlap.js`: グループの `classMismatches` の期待を `!vis.sub \|\| !labelRoom` に、`labelRoomFalse`・`selectedLabels`（選んだグループの名前と中心・1次の円・名前の重なり、キャンバスに収まるか）を足した（C1 の実装では `labelRoom` を true とみなす）。`e2e/manual/measure-heading.mjs` は新規（構文の確かめだけ。実行は動作確認で） |
| 対応表 | 手動16件（C2-231・C2-331 を追加）、補足に C2-224・PG-2-11・PG-2-24、C2-F1 を足した。R3 の手順12 に C2-224・C2-231 を足した |

### 3.8 サイクル1 のテストの見直し（確かめた観点と結論）
| 観点 | 結論 |
|---|---|
| 受入条件の ID とテスト名の突き合わせ（総合レビュー C1 提案11-4） | 表から自動78件を抜き出し、テストのファイルを読んで ID を数えた。78件すべてある（PG-2-24 は今回 ID を足した） |
| 仕様の変更で古くなった期待 | `read-body.test.ts` の置き換え文字の1件（読み替え）、`group-elements.test.ts` の 390×388 で拡大すると名前が出る1件（G8 で出さないに変わった）、`group-layout.test.ts` の「空きがあれば一番近い空き、無ければ重なり最少」の比べ方（段の数え直しに）を直した |
| 受入条件にあってテストが無かった場合 | PG-3-06 の text/plain・Content-Type なし・未知のプロパティ・charset、PG-4-05 (7) の Content-Type なし、PG-2-04 (6) の Content-Type なしが無かった → 足した。サイクル1 の api のテストで「Content-Type なし」を確かめているつもりの書き方（文字列の本文で Content-Type を消す）は無かった（文字列の本文は text/plain が自動で付くため、その書き方では確かめられない。今回 `callBytes` を足した） |
| 実装の写しになっていないか | 置き方のテストは、実装の速くする工夫（周ごとの探索・索引）に頼らず、全候補を距離の順に並べて段ごとに選ぶ素直な数え直しにした。段の数は developer の別の計算と一致した |
| UI 仕様の DOM の順を前提にしたテスト（ui の報告 §6-4） | 「仲間を誘う」の位置を前提にしたテストは無かった。新しい並びのテストを足した |
| 開発で決めた4点（UI 仕様に記録された） | 例「例: 山田」・409 の後の取り直しの失敗・role="alert" の置き方にテストを足した（実装済みで成功）。「何も選んでいない時の文の判定」は既存のテスト（App.graph-groups）で足りる |
| 社内フックの綴り | `view-text.test.ts` に英字1文字の変数名とドットと key の組が6か所あった → 分割代入（`({ key }) => key`）に書き換えた。実装の `components/PeerPicker.tsx:36` にも同じ形が1か所ある（実装のため変えていない。§8） |
| 時間で合否を決めるテスト | group-layout の時間のテストは、今回の単独の実行で 2400×1300 の所要時間（暖まりを含む4回分）が 96ms と出た（上限 150ms は3回の真ん中で判定）。C1 の 12ms という報告よりかなり大きい環境の時があり、C2-F1 で確かめる |

## 4. 受入条件 ↔ テストの対応（サイクル2 で変更・新設・UI 仕様が変わったもの）
| 受入条件 | 種別 | テスト（ファイル） |
|---|---|---|
| PG-2-04 (6) | 自動 | `peer-groups-create.test.ts`（Content-Type なしを追加） |
| PG-2-11 | 自動 | `body-utf8.test.ts`（18件）、`read-body.test.ts`（10件） |
| PG-2-22 | 自動 | `App.group-create.test.tsx`（既存: 400・503・API_UNREACHABLE の message と送り直し、二重送信）、`App.group-create-unreachable.test.tsx`（(a)〜(i)）、`created-check.test.ts`、`App.group-create-race.test.tsx`（開き直しても POST は1回） |
| PG-2-24 | 自動 | `App.group-create-race.test.tsx`（(1)〜(3)。名前に ID を追加）、`App.group-create-unreachable.test.tsx`（(4)） |
| PG-3-06 | 自動 | `notifications.test.ts`（追記分1件を追加） |
| PG-4-05 | 自動 | `group-invitations.test.ts`（(7) に Content-Type なしを追加） |
| PG-4-22・PG-4-23・PG-4-24 | 自動 | `App.notifications-race.test.tsx`（コードレビュー C1 提案1〜3 の回帰）、`App.notifications.test.tsx`（409 の後の取り直しの失敗・role="alert"） |
| PG-4-20・PG-4-25 | 自動 | `App.group-detail.test.tsx`・`App.group-create.test.tsx`（並び・案内の文言）、`App.mobile-scroll.test.tsx`（`<summary>` の送り方）、`layout-css.test.ts`（`.invite[open]`） |
| PG-6-20・PG-6-24 | 自動 | `group-layout.test.ts`（G1〜G9・段の数）、`group-elements.test.ts`（`labelRoom`・G8） |
| PG-6-22 | 自動 | `view-text.test.ts`・`App.graph-groups.test.tsx`（凡例の補足）、`layout-css.test.ts`（字下げ・PC で隠す） |
| PG-2-31 | 手動 | 手順書 C2-231 |
| PG-3-31 | 手動 | 手順書 C2-331（`measure-heading.mjs`）。自動の補足は `App.mobile-scroll.test.tsx`・`layout-css.test.ts` |
| PG-6-30 | 手動 | 手順書 C2-630（手順2b・4b・7 を追加） |
| PG-1-05 | 手動 | 手順書 C2-105（書き直し。C2 動作確認で実施） |
- そのほかの自動の受入条件は、サイクル1 のテスト設計の報告（`sprint-2-C1-test.md`）の対応表のまま（変更なし）。未カバーは無い

## 5. 失敗しているテストの一覧と理由（実装前）
| ファイル | 失敗 | 理由（実装で何が要るか） |
|---|---|---|
| api `routes/body-utf8.test.ts` | 11 | 本文の文字への変換を UTF-8 の厳密な変換にし、誤りを 400 `VALIDATION_ERROR` に包む（設計 C2 §3.1 の申し送り） |
| api `http/read-body.test.ts` | 8 | 同上（本文の最後の残りの確かめ＝変換の終わりの処理も含む） |
| web `App.group-create-unreachable.test.tsx` | 17 | peer-group.md §2.6.2 の補足・「作れたか確かめる」・結果の文・図の扱い、§2.6.1 の読み上げの文 |
| web `peer-group/created-check.test.ts` | 8 | `findCreatedGroup` を `peer-group/form.ts` から書き出す |
| web `graph/group-layout.test.ts` | 45 | §4.6.3 の (A)・(B) の段、戻り値の `labelRoom` |
| web `graph/group-elements.test.ts` | 4 | data の `labelRoom`、`applyLabelVisibility` の `!vis.sub \|\| !labelRoom` |
| web `graph/view-text.test.ts` | 1 | `legendItems` の `group-note` |
| web `App.graph-groups.test.tsx` | 1 | 凡例の補足の `li` |
| web `App.mobile-scroll.test.tsx` | 6 | 見出しへ移す関数（スマホで scrollIntoView の後に preventScroll のフォーカス）、作った直後の `<summary>` の送り方 |
| web `screens/layout-css.test.ts` | 6 | `screens.css`・`groups.css` の規則（§3.2 の表） |
| web `App.group-detail.test.tsx` | 1 | 「仲間を誘う」を詳細の最後に |
| web `App.group-create.test.tsx` | 1 | 案内の文言と位置 |

## 6. Sprint 1・サイクル1 のテストの読み替え（期待を変えたもの）
| テスト | 読み替え | 根拠 |
|---|---|---|
| `read-body.test.ts`「S1-1-18: 不正な UTF-8 の並びは置換文字にする（例外にしない）」 | 「不正な UTF-8 の並び（0xFF）は 400 VALIDATION_ERROR の AppError」に。先頭の BOM・BOM も上限に数える・チャンクの境目の多バイト文字のテストはそのまま | 受入条件の冒頭の「サイクル2 で足した読み替え」、ADR 0005「Sprint 2 サイクル2 追記」 |
| `group-elements.test.ts`「390×388・拡大率 1.13 → 持たない」 | 「1.13 に拡大しても持ったまま」に | graph-style.md §6.2・§9.2（(B) では `labelRoom` がいつも false。G8） |
| `group-layout.test.ts` の比べ方 | 段の数え直しに。PC 869×465・870×458 の結果はサイクル1 と同じ（計算済み） | graph-style.md §9.2「今のテストの比べ方を段に合わせて直す」 |

## 7. developer への申し送り（テストが仮に決めた形）
- `findCreatedGroup(network, sentName, myId)` を `packages/web/src/peer-group/form.ts` から書き出す。戻り値は真偽で比べるので、true／見つけたグループのどちらでもよい。`sentName` は前後の空白を除いた名前を渡す
- 結果の文は `.form-check-result`（`role="status"`、ボタンの後）。ボタンは送信のエラー表示（`role="alert"`）の中、`type="button"`。確かめている間は `aria-disabled="true"`（`disabled` は付けない）。「作る」のフォーカスは失敗の後も「作る」に残す（テストは押す前に「作る」へフォーカスを置いて確かめる）
- 「作れたか確かめる」の要求は `GET /peers/<自分の id>/network?depth=3`（今の `fetchNetwork` と同じパス）
- `groupPositions` の戻り値に `labelRoom: boolean` を足す。`toGroupElements` の data にもそのまま入れる
- 見出しへ移す関数: スマホの判定は `matchMedia('(max-width: 1023px)')` でも `!matchMedia('(min-width: 1024px)')` でもテストは通る（テストの差し替えが両方に答える）。jsdom には `scrollIntoView` が無いので、有る時だけ呼ぶ（テストは置いた関数で記録する）
- CSS は `packages/web/src` のどの CSS に書いてもよい（テストは全部の CSS を読む）。スマホの規則は `@media` の外（既定）か `max-width: 1023px` の中、PC は `min-width: 1024px` の中に書く
- テストの後片付け（`reset`）は tester が `src/test/db.ts` で DELETE に差し替えた。`src/db/truncate.ts` は変えなくてよい
- 実装の `packages/web/src/components/PeerPicker.tsx:36` に、英字1文字の変数名とドットとプロパティ名 key の組（キー入力のイベントの書き方）がある。社内フックの対策（CLAUDE.md）に当たるので、変数名を長くする（例 `event`）ことを提案する（tester は実装を変えない）

## 8. 仕様への疑問・提案
1. PG-2-24 (3)（離れた後の 503）は、実ブラウザでは DB を止めると 503 がすぐ返り、表示を離れる前に届くので、道具なしでは再現できない。手順書では画面のテストだけで確かめると書いた（受入条件は自動なので問題は無い）
2. 置き方の時間のテスト（2400×1300・150ms）の余裕が、測る環境によって C1 の報告（約12倍）より小さい（今回の単独の実行で4回分 96ms）。サイクル2 の置き方では段2a・段B1 の判定が増えるので、開発の後の C2-F1 で揺れを確かめたい
3. graph-style.md §9.2 の「確かめる対象が0個の時は、その旨をテスト名か注に書く」は、計算で0個にならないと分かったので、テストでは「1個以上であること」を確かめる形にした（ui-fix2 §5 のとおり）

## 9. 変更したファイル
- 追加: `packages/api/src/routes/body-utf8.test.ts`、`packages/web/src/App.group-create-unreachable.test.tsx`、`packages/web/src/App.notifications-race.test.tsx`、`packages/web/src/App.mobile-scroll.test.tsx`、`packages/web/src/peer-group/created-check.test.ts`、`packages/web/src/screens/layout-css.test.ts`、`e2e/manual/measure-heading.mjs`
- 変更（テスト・テスト用の補助）: `packages/api/src/test/db.ts`（reset を DELETE に）、`packages/api/src/test/db.test.ts`、`packages/api/src/test/app-helpers.ts`（`callBytes`・`utf8With`・`expectClose`）、`packages/api/src/http/read-body.test.ts`、`packages/api/src/routes/group-invitations.test.ts`・`notifications.test.ts`・`peer-groups-create.test.ts`・`network-groups.test.ts`・`peer-detail.test.ts`・`peer-groups-detail.test.ts`、`packages/web/src/test/screen.ts`（`openMain`・`centerOn`）・`groups-screen.ts`（`badgeText`）・`fake-api.ts`（`stubMatchMedia`）、`packages/web/src/App.detail.test.tsx`・`App.graph-groups.test.tsx`・`App.graph-resize.test.tsx`・`App.graph.test.tsx`・`App.group-create-race.test.tsx`・`App.group-create.test.tsx`・`App.group-detail.test.tsx`・`App.notifications.test.tsx`、`packages/web/src/graph/group-elements.test.ts`・`group-layout.test.ts`・`view-text.test.ts`
- 変更（手順書・道具）: `docs/sprints/sprint-2-checklist.md`、`e2e/manual/label-overlap.js`
- 作業用（リポジトリの外）: 手順書を書き換える小さなスクリプトを作業用ディレクトリに置いた（新しく書いたもの。確認には使っていない）
