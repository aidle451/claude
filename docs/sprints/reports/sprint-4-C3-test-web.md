# Sprint 4 サイクル3 テストの足し（web）

- 担当: tester
- ブランチ: sprint/4（HEAD c656840）。コミットはしていない
- 対象: 総合レビュー C2 の P-2（コードレビュー C2 提案1 の (1)(2)）と P-9
- 本番のコードは変えていない。作業ツリーの `screens/` などのコメントの直しは別の developer のもので、触っていない

## 1. 前の担当の途中の作業の確かめ

前の担当が残したテスト2ファイルを読み、中身が P-2・P-9 を満たしているかを確かめた。**足りない所は無く、追加・書き換えはしていない**（読んで確かめ、流して全部成功を確かめただけ）。

### 1.1 `packages/web/src/App.search-refresh-c2.test.tsx`（変更。P-2）
describe「返事の応答の前に欄が外れても探し直し・図・件数を取り直す（S2-1-25 (3)。総合レビュー C2 P-2）」に5件。

| # | 口 | 操作 | 応答 | 返した後に増える呼び出し |
|---|---|---|---|---|
| 1 | (1) ピアの詳細（`PeerConnectSection.respond`） | 承認する | 200 accepted | GET /search 1・図 1・GET /me 1 |
| 2 | (1) 同上 | 辞退する | 200 declined | GET /search 1・図 0・GET /me 1 |
| 3 | (1) 同上 | 申請を取り消す | 200 cancelled | GET /search 1・図 0・GET /me 0 |
| 4 | (2) グループの詳細の「接続の申請」（`RequestList`、本人として） | 承認する | 200 accepted | GET /search 1・図 1・GET /me 1 |
| 5 | (2) 同上 | 申請を取り消す | 200 cancelled | GET /search 1・図 0・GET /me 0 |

- どれも、応答を止めた状態で一覧の別の候補（高橋 涼）を選んで欄を外し、その時点では探すの呼び出しが増えていないことを確かめてから応答を返す
- 探し直しの条件が最後に成功した条件（`防災`）であること、図・件数の呼び出しが待った後にも余分に増えないこと（100ms 待って同じ数）も確かめている
- 実装（`PeerConnectSection.tsx` 180〜183 行、`RequestList.tsx` 121〜124 行）は、探し直し・図・件数の取り直しを `isMounted()` の確かめの前で呼んでいる。誰かがこれらを確かめの後ろへ戻すと、欄が外れているので呼ばれず、上の5件は「GET /search 1回」の待ちで落ちる。総合レビューの失敗シナリオ（C1 の R1 と同じ形の戻り）を捕まえられる形になっている
- 本番のコードを一時的に書き換えて落ちることを確かめる作業（変異の確かめ）は、本番のコードを変えない指示のため行っていない。上は読んでの判断

### 1.2 `packages/web/src/search/refresh-on-error.test.ts`（新規。P-9）
`shouldRefreshSearchAfterError` の表のテスト 23件。

| 入力 | 期待 | 件数 |
|---|---|---|
| 409（REQUEST_NOT_PENDING・ALREADY_CONNECTED・REQUEST_ALREADY_PENDING・PENDING_REQUEST_WITH_GROUP・CONNECT_OWN_GROUP・INVITATION_NOT_PENDING） | true | 6 |
| 404（REQUEST_NOT_FOUND・PEER_NOT_FOUND） | true | 2 |
| 400・401・403・413・500・503 | false | 6 |
| 通信の失敗（状態 0）・本文が JSON でない 502（どちらも `API_UNREACHABLE`） | false | 2 |
| `ApiClientError` でない例外（Error・TypeError・status 409/404 を持つ普通のオブジェクト・文字列・undefined・null） | false | 7 |

- P-9 の指定（409・404 → true、400・401・403・413・500・503・`ApiClientError` でない例外 → false）をすべて含む。加えて、通信の失敗と、`status` を持つだけの普通のオブジェクトが true にならないことも見ている

## 2. 実行コマンドと結果

| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npx vitest run src/App.search-refresh-c2.test.tsx src/search/refresh-on-error.test.ts` | 2ファイル 84件 成功／失敗 0 |
| `docker compose exec -T web npm test` | 80ファイル 1589件 成功／失敗 0 |
| `docker compose exec -T web npm run typecheck` | エラーなし |
| `docker compose exec -T web npm run lint` | 警告・エラーなし |
| `docker compose exec -T web npm run format:check` | すべて整形済み |

- 前回（C2）からの差分: 新たに失敗したテスト 0。足したテストは 28件（P-2 の5件、P-9 の23件）
- api・shared は今回テストを変えていないので流していない

## 3. 受入条件 ↔ テストの対応

| 受入条件 | テスト | 状態 |
|---|---|---|
| S2-1-25 (3) 応答の前に欄が外れても探し直す（返事の側。ピアの詳細の承認・辞退・取り消し） | `App.search-refresh-c2.test.tsx` P-2 の 1〜3 | 成功 |
| S2-1-25 (3) 同上（グループの詳細の接続の申請での本人としての承認・取り消し） | 同 4〜5 | 成功 |
| S2-1-25 (8)・(4)(c) 409・404 だけ探し直す判定 | `refresh-on-error.test.ts` 23件 | 成功 |

未カバー: グループの詳細の「接続の申請」での本人としての「辞退する」は、欄が外れる形の件が無い。コードレビュー C2 提案1 の (2) は承認・取り消しを例に挙げていて、辞退は承認と同じ行（`RequestList.tsx` 121〜124 行）を通るため、足さなくても戻りは捕まえられると判断した（P-2 の範囲は満たしている）。

## 4. 気づき
- なし（仕様の誤りと思われる点は見つからなかった）
