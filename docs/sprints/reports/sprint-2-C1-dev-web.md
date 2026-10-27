# Sprint 2 サイクル1 開発（web）の報告

- 日付: 2026-10-27
- 担当: developer（web 側。api・db・shared は別の developer）
- 入力: `docs/sprints/sprint-2.md`（受入条件90件）、`docs/design/ui/`（peer-group.md・notifications.md・graph.md・graph-style.md・detail-pane.md・app-shell.md・errors.md・README）、`tokens.css`、デザインの報告（C1 ui・ui-fix・ui-date）、テスト設計の報告（C1 test・test-fix）

## 1. 結論
- web のテスト 561件中 **560件成功・1件失敗**（読み込みで止まるファイル 0）。失敗の1件はテストの誤りと判断した（§4.1。実装は仕様どおり）
- `lint`・`typecheck`・`format:check` はすべて成功。本番用の組み立て（vite build）も通る
- テスト・仕様は変えていない。コミットはしていない

## 2. 実行したコマンドと結果
| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test` | 35ファイル・561件: 成功 560・失敗 1（§4.1） |
| `docker compose exec -T web npm run lint` | 成功（警告0） |
| `docker compose exec -T web npm run typecheck` | 成功 |
| `docker compose exec -T web npm run format:check` | 成功 |
| `docker compose exec -T web npx vite build`（出力はコンテナの一時の場所） | 成功（チャンクの大きさの警告は Sprint 1 から同じ） |
| 実際の API への確認（curl。読むだけ。ログインは Cookie のみ） | `POST /session` の本文に `unreadNotificationCount`、`GET /interfaces`・`GET /notifications`・network の `groups`・`memberships` が画面の想定の形で返ることを確かめた（シードの 山田 太郎 の図にグループ4つ・所属の線14本、未読1件） |

- 画面を実際のブラウザで見る確認（見た目・スマホの配置）はしていない。動作確認の工程で tester が行う前提（§5）

## 3. 実装したもの

### 3.1 PG-1 名前の変更
- 詳細の見出し「インターフェース」と補足「つながるもとになる、思い・技術・活動です」、似ている度の補足、空の時の文言を改めた
- `TAG_CATEGORIES` → `INTERFACE_CATEGORIES`、CSS のクラス `.tag*` → `.interface-chip`・`.interface-list`・`.interface-groups*`、色のトークン `--color-interface-*`
- `git grep -i -E 'tag|タグ' packages/web/src` で当たるのは `test/legacy-names.ts` と DOM の `tagName`（テストの中）だけ

### 3.2 PG-2 作る・PG-4 誘う（作る → すぐ誘う）
- ヘッダーに「お知らせ」（鈴の印・件数のバッジ・隠した「（未読 N件）」。0件は出さない、100件以上は「99+」）と「ピアグループを作る」を足した
- 作る（`screens/GroupCreateView.tsx`）: 名前・目的・インターフェース（`GET /interfaces` の一覧を種別ごとの入れ子の fieldset とピルのチェックボックスで選ぶ）。10個で残りを `disabled`、送る前の確かめと最初に通らなかった欄へのフォーカス、一覧の読み込み中・空・エラーの時の文言と移り先（§2.5 の表）、送信中は `aria-disabled`、400・503・届かない時のその場のエラー、下書きは MainScreen に置き、ほかの表示に替えても残す
- 201 の本文でグループの詳細を出し（`GET` しない）、作ったところの案内、「仲間を誘う」を開いて `<summary>` にフォーカス、図の静かな取り直し、作ったグループを選択中にする
- 仲間を誘う（`screens/InvitePanel.tsx`）: 誘える人 = `GET /peers` − メンバー。絞り込み・件数・サブネットの見出し・0人の文言は**ログイン画面と同じ部品**（`components/PeerPicker.tsx` の `PeerFilterField`・`PeerOptionGroups` と `hooks/usePeerFilter.ts`）。ログイン画面もこの部品に置き換えた（見た目・文言・Sprint 1 のテストは変わらない）。送信中・成功（「誘いました」）・409/403/404（補足なし）・503/届かない（補足あり）

### 3.3 PG-3 お知らせ・PG-4 返事
- `screens/NoticesView.tsx`: 一覧（新しい順のまま）、種類・日時（日本時間）・本文・人数・印（未読・返事待ち）、知らない種類は汎用の文言、0件の文言、閉じる
- 表示した直後に、未読のうち返事待ちの誘い以外を100件ずつ順に既読にする（前の応答を待つ）。件数は最後の応答の `unreadCount`。失敗は中立の一文だけ
- 返事: 送信中は `aria-disabled`、成功で状態の文にフォーカス、`GET /me` で件数を取り直す、承認なら図を静かに取り直す。409 `INVITATION_NOT_PENDING` は message を残して一覧を静かに取り直し、ボタンが消えたら状態の文へフォーカス
- 件数は App の状態に1つ持ち、MainScreen が「後から始めた要求の応答だけ」を反映する（一覧・既読の最後・`GET /me` で同じ世代）。開くたびにお知らせの表示を作り直し、閉じた後の応答・既読の残りは捨てる

### 3.4 PG-5 ピアグループの詳細
- `screens/GroupDetailView.tsx`: 見出し「ピアグループの詳細」、種類の印（角の丸い四角＋「ピアグループ」。ピアの詳細には円＋「ピア」）、名前・図に入っていない注記・あなたとの関係（メンバーか・似ている度）・目的（改行を保つ）・インターフェース（ピアと同じ部品 `components/InterfaceGroups.tsx`）・メンバー（作った人・あなたの印）・作った人・作った日
- メンバー・共通の知人・「◯◯を見る」を押した時は見出しへフォーカス（detail-pane.md §0。Sprint 1 の共通の知人にも同じ規則を当てた）
- 詳細の要求はピアとグループで同じ世代。今出しているものを選び直しても取り直さない。作る・お知らせの表示から戻る・選び直す時は取り直す

### 3.5 PG-6 図
- `graph/group-elements.ts`（`toGroupElements`）・`graph/group-layout.ts`（`groupPositions`・`labelWidth`。graph-style.md §4.6.2 の手順そのまま）
- スタイル 7a `node[?isGroup]`（角の丸い四角・薄い灰・濃い灰の枠2）と 8a `edge[?isMembership]`（点線 [6, 4]、つながりの線より下）、トークン8項目（tokens.css の写しと照合テストの対象）
- グループの名前は2次・3次と同じ出し分け（`applyLabelVisibility` でグループのノードも扱う。`isLabelHidden` には例外を足していない）
- 凡例「四角: ピアグループ」「点線: メンバー」（グループがいる時だけ。並びは §2.5）、キャンバスの読み上げ名、一覧の `<summary>` とピアグループの段（行は「名前 ピアグループ・メンバー N人」、`data-kind="group"`）、選択中の行「ピアグループ「◯◯」を選んでいます」
- 静かな取り直しの間（`refreshing`）は今の図・凡例・一覧を出したまま、選択中の行と詳細の注記で「今の図には入っていません」を判定しない
- 詳細のペインが作る・お知らせの時は、選択中の行の「（詳細は右に出ています）」を付けない（graph.md §2.4）

### 3.6 PG-6-24 の重なりの数（graph-style.md §9.2 の依頼。ui-designer への申し送り）
§9.2 の決まった入力で、実装の位置が人の点・最初に出る名前・先に置いたグループと重なる数（間 4）:

| キャンバス | グループの名前 | まちの実証実験ラボ | 子どもの居場所づくり | 新しい会 | 試合の日をもっと楽しく | 防災テックの会 |
|---|---|---|---|---|---|---|
| 869×465 | 出る | 0 | 0 | 0 | 0 | 0 |
| 870×458 | 出る | 0 | 0 | 0 | 0 | 0 |
| 614×433（PC 1024×768） | 出る | 0 | 0 | 0 | 0 | **1** |
| 869×318（一覧を開いた時） | 出ない | 0 | 0 | 0 | 0 | 0 |
| 390×388 | 出ない | 0 | 0 | 0 | 0 | 0 |
| 320×318 | 出ない | 0 | 0 | 0 | 0 | 0 |

デザインレビューの計算（614×433 の5つ目だけ重なり1つ）と一致した。

### 3.7 T2-2（web の分）
- 「APIに接続できません」の定義を `api/client.ts` の `UNREACHABLE_MESSAGE` の1か所にし、`connection-status.ts` はそれを読む（`git grep` でテスト以外の定義は1か所）
- `isConnectionError` は api 側（`packages/api`）のもので、web には無い。web の担当分は無し

### 3.8 型
- 型はすべて `@scb/shared`（openapi から生成した型の別名）から読む。作業の途中で一時的に web の中に別名のファイルを置いたが、api 側の developer が共通の型の入口に別名とエラーコードを足したので、そちらに寄せて消した（手書きの重複定義は無い）

## 4. 仕様・テストへの疑義

### 4.1 テストの誤り（tester に修正の依頼）
- `packages/web/src/App.notifications.test.tsx`「PG-4: 辞退 → decline を1回呼び、…件数を取り直す（PG-4-22）」が失敗する（`expected '1' to be '7'`）
- 原因: このテストは最後に「取り直した件数 7 がバッジに出る」を確かめるが、承認のテストと違い、押す前に `api.on(PATH.me, json(200, { ...ME, unreadNotificationCount: 7 }))` で `GET /me` の応答を差し替えていない。`install(1, …)` のままなので `GET /me` は 1 を返し、実装は受入条件 PG-4-22 のとおりその 1 を出している
- 根拠: 同じテストの中で `GET /me` が1回呼ばれたこと（`meCalls + 1`）は通っており、バッジは `GET /me` の応答の値 1 になっている。承認のテスト（同じ形で 7 に差し替えている）は成功する
- 直し方の案: 「辞退する」を押す前に、承認のテストと同じ差し替えを1行足す

### 4.2 仕様で決め切れていなかった所（実装で決めた。ui-designer に確認を依頼したい）
1. 「仲間を誘う」の絞り込みの入力欄に、ログイン画面と同じ例「例: 山田」（`#invite-filter-example`）も出した（peer-group.md §4.2 の「違いは次だけ」に例の有無が無いため、同じにした）。CSS のクラスもログイン画面と同じもの（`login-filter`・`login-count`・`login-empty`）を使っている
2. 「何も選んでいない」の文の切り替え（グループがいる時の文）は、静かな取り直しの間も今の図で判定する
3. 一覧の取り直し（409 の後）が失敗した時は、今の一覧を残す（読み込み中を出さない取り直しなので、エラーに替えない）
4. 返事の結果の項目の `role="alert"` は、誘いのお知らせには状態によらず置いた（409 の後に返事済みになっても message を残すため）

## 5. 残課題
- 実際のブラウザでの見た目（PC 1280×800・1024×768、スマホ 390×844、ピルのチェックボックス、件数のバッジ、お知らせの未読の見た目、凡例の小さな図）は未確認。動作確認（tester）で見てほしい
- 画面のテストは偽の API で通している。実 API での作る・誘う・承認の通しは動作確認で行う（データを書き換えるので、この工程では行っていない）
- グループの置き場所の 1024×768 の重なり1つ（§3.6）は、デザインの決定どおりサイクル2 で判断

## 6. 変更したファイル（すべて `packages/web/src/`）
**変更**
- `App.tsx`（未読の件数・ヘッダーの口・groups.css の読み込み）、`App.css`（件数のバッジ）
- `api/client.ts`（文言の定数を公開）、`connection-status.ts`（その定数を読む）
- `components/AppHeader.tsx`（お知らせ・ピアグループを作る）
- `detail/labels.ts`（`INTERFACE_CATEGORIES`）、`load-state.ts`（`isGroupNotFound`）
- `graph/elements.ts`（コメント）、`graph/labels.ts`（グループの名前の出し分け）、`graph/style.ts`（7a・8a）、`graph/tokens.ts`（8項目）、`graph/view-text.ts`（`refreshing`・グループの選択中の行・凡例・読み上げ名・`peopleSummary`）
- `screens/DetailPane.tsx`（見出し・状態表示・読み上げの入れ物に分けた）、`screens/MainScreen.tsx`（ペインの表示の切り替え・作る・お知らせ・静かな取り直し）、`screens/GraphPane.tsx`・`screens/GraphCanvas.tsx`・`screens/PeopleList.tsx`（グループ）、`screens/LoginScreen.tsx`（共通の部品に置き換え）、`screens/screens.css`（クラス名の改名）

**新規**
- `api/groups.ts`、`api/notifications.ts`
- `components/InterfaceGroups.tsx`（インターフェースの一覧・種類の印）、`components/PeerPicker.tsx`
- `format/date.ts`、`peer-group/form.ts`、`notifications/view.ts`
- `graph/group-elements.ts`、`graph/group-layout.ts`
- `hooks/usePeerFilter.ts`
- `screens/PeerDetailView.tsx`、`screens/GroupDetailView.tsx`、`screens/InvitePanel.tsx`、`screens/GroupCreateView.tsx`、`screens/NoticesView.tsx`、`screens/pane.ts`、`screens/api-guard.ts`、`screens/groups.css`
