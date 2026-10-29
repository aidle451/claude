# Sprint 3 サイクル1 web のテストの直し（tester）

- 依頼: 開発（web）の報告 `sprint-3-C1-dev-web.md` §4 の 1〜4（失敗5件・型の誤り1件）を、受入条件と UI 仕様に照らして確かめ、テスト側の誤りなら直す
- 触ったもの: テストのファイル4つだけ（`packages/web/src/` の実装は触っていない）
- 社内フックに止められたことは無かった

## 1. 結果

| コマンド | 直す前 | 直した後 |
|---|---|---|
| `docker compose exec -T web npm test` | 1089件中 1084成功・5失敗 | **1089件すべて成功**（全件の実行を5回。4回は全件成功、1回だけ下の §3 の1件が揺れで失敗） |
| `docker compose exec -T web npm run typecheck` | 誤り1件 | **誤り0件** |
| `docker compose exec -T web npm run lint` | — | 成功（警告0） |
| `docker compose exec -T web npm run format:check` | — | 成功 |

結論: 4項目とも**テスト側の誤り**と判断した。実装を developer に戻すものは無い。

## 2. 項目ごとの判断と直し

### 2.1 時間を進めても要求が増えない（`App.errors.test.tsx` T1-5-04 (5) の2件）
- 判断: **テスト側の誤り**。T1-5-04 (5) は「どの失敗の後も、自動で API を呼び直さない」（sprint-1.md）。一方 FB2-4-20（sprint-3.md）は、ログイン中は操作しなくても30秒ごとに `GET /me` を呼ぶことを求める。2件とも失敗の後もログイン中のまま（ログアウトの失敗・詳細の失敗）なので、60秒で `GET /me` が2回増えるのは仕様どおり。これは失敗した API の呼び直しではない
- 直し: `GET /me` を除いた要求の数（`callsExceptPolling`）で比べる形にした。加えて1件目は、失敗した `DELETE /session` と `GET /peers/self/network` がそれぞれ1回のままであることを直接確かめる行を足した（弱めず、意図を明確にした）。ログイン画面・起動エラーの残り2件はログイン前で取り直しが動かないので、そのまま全要求を数えている
- 申し送り（architect へ）: sprint-3.md の「Sprint 0〜2 の受入条件の読み替え」の表に、T1-5-04 (5)「60秒進めても要求の回数が増えない」は「ログイン中は `GET /me` の30秒ごとの取り直し（FB2-4-20）を除いて数える」の1行を足してほしい

### 2.2 注目の線のエラーの後の脈打ち（`App.graph-s3.test.tsx` UR3-1-23 の1件）
- 判断: **テスト側の誤り**。エラーにしたかったのは「中心の切り替え」だが、エラーに差し替えたのは佐藤 花子の network で、選んで中心にしているのは鈴木 一郎だった。鈴木 一郎の network は偽の API に無く 404「指定されたAPIは存在しません」になるため、「データベースに接続できません」を待つ所で落ちていた
- 直し: 差し替えるパスを `PATH.network('suzuki')` に合わせた（選ぶ人・確かめる中身は変えない）

### 2.3 既読に失敗した時（`App.notifications-s3.test.tsx` FB2-6-21 の2件）
- 判断: **テスト側の誤り**。notifications.md §3.3 の表は「一覧を読んだ時の件数 = `GET /notifications` の `unreadCount`」。テストのデータは `GET /me` の件数が 3、一覧の未読が2件（`noticeList` が `unreadCount: 2` を作る）で食い違っており、一覧を開いた時点で表示が 2 になるのは仕様どおり
- 直し: `install` の件数を 2 にして一覧の未読とそろえ、一覧を開いた後も 2 であることを待ってから既読を失敗させ、失敗の後も 2 のままかを見る形にした。既読が成功していれば応答の 42 になるので、「件数の表示が変わらない」の確かめは弱まっていない

### 2.4 型の誤り（`peer-group/created-check.test.ts`）
- 判断: **テスト側の誤り**。openapi 0.4.0 で `NetworkGroup.degree` が必須になった（sprint-3.md の読み替え「groups の要素 4項目 → 5項目（degree）」）
- 直し: テストのデータの `group()` に `degree: 0` を足した。あわせて読み先を `./form` から `./created-check` に替え、冒頭の注釈を直した（コードレビュー C2 提案2・T3-2-02 の残り）。これで developer は `form.ts` の書き出し（`export { findCreatedGroup } from './created-check'`）を消せる

## 3. ついでに直したもの・残る揺れ

1. **揺れの予防（開発の報告 §4 の 5）**: `App.graph-s3.test.tsx` の「…一覧／図で中心の人（自分）を選ぶ…」の2件で、最初に「注目の線が1本以上付く」のを待ってから中心の線と比べるようにした（図の要素が入る前に、どちらも空で一致して `firstFocus` が空になるのを防ぐ）
2. **同じ key の警告（開発の報告 §4 の 6）**: `App.notifications-s3.test.tsx` の「一覧を表示しても POST /notifications/read を呼ばない」で、`createdNotice(1, …)` と `satoRequestNotice()` の id が重なっていたので、前者を `createdNotice(4, …)` にした（確かめる中身は同じ）
3. **残る揺れ（未対応・観察のみ）**: 全件の実行5回のうち1回だけ、`App.connect-group.test.tsx` の「PG-7: 「賛成する」→ approve が1回。200（まだ返事待ち）…（PG-7-33）」が失敗した。このファイルだけの実行では3回とも成功、全件の残り4回も成功。失敗した回の詳しい出力は取れておらず、どの確かめで落ちたかは未確定。負荷の高い全件の実行での待ち時間切れ（`waitFor` の既定1秒）と推測する。サイクル2 で再現を取り、原因が分かってから直す（今は手を入れていない）

## 4. 受入条件 ↔ 直したテスト

| 受入条件 | テスト（ファイル） | 直した内容 |
|---|---|---|
| T1-5-04 (5)（FB2-4-20 との兼ね合い） | `App.errors.test.tsx` の2件 | `GET /me` の取り直しを除いて数える。失敗した API の回数を直接確かめる行を追加 |
| UR3-1-23 | `App.graph-s3.test.tsx` の1件 | エラーに差し替えるパスを、選んで中心にする人に合わせた |
| UR3-1-24 | `App.graph-s3.test.tsx` の2件 | 揺れの予防（最初の注目の線を待つ） |
| FB2-6-21 | `App.notifications-s3.test.tsx` の2件 | 件数のデータをそろえ、一覧を開いた後の値を基準に比べる |
| FB2-6-20 | `App.notifications-s3.test.tsx` の1件 | お知らせの id の重なりを解消 |
| PG-2-22（読み替え PG-7 の degree） | `peer-group/created-check.test.ts` | `degree: 0` を追加、読み先を `./created-check` に |

## 5. 変更したファイル
- `packages/web/src/App.errors.test.tsx`
- `packages/web/src/App.graph-s3.test.tsx`
- `packages/web/src/App.notifications-s3.test.tsx`
- `packages/web/src/peer-group/created-check.test.ts`
