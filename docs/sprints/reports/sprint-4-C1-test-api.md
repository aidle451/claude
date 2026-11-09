# Sprint 4 サイクル1 テスト設計（api・shared）の報告

- 担当: tester（モードA。api・shared・DB の分）。web は別の tester
- 仕様: `spec/openapi.yaml` 0.5.0、ADR 0011、`docs/design/network.md` §12・§11.4、`docs/design/data-model.md` §2.17・§4.3
- 前のセッションが途中で止まったため再開した。作業ツリーに残っていた途中の成果（下の表の search.test.ts・search-seed.test.ts・graph-g4.ts・openapi.d.ts）は中身を確かめ、そのまま仕上げた
- コミットはしていない

## 1. 作った・変えたファイル
| ファイル | 内容 |
|---|---|
| `packages/api/src/test/graph-g4.ts`（新規・フィクスチャ） | G4・G4g を作る。G を入れた後に name を `ピアA`〜`ピアY` に、プロフィールを受入条件どおりに変え、t5 `データ分析`（E）と Y（s1）を足す。G4g は G3 を入れて name を `グループP/Q/R/W`、purpose を P `防災を学ぶ`・Q `みんなで話す`・R `熊本で集まる`・W `防災訓練を広げる` にする |
| `packages/api/src/routes/search.test.ts`（新規） | S2-1-01〜S2-1-14・S2-1-16〜S2-1-19（35件） |
| `packages/api/src/routes/search-seed.test.ts`（新規） | S2-1-15（シードの scb_test。5件） |
| `packages/api/src/routes/group-request-votes-decided.test.ts`（新規） | FB3-3-01（2件） |
| `packages/api/src/routes/auth-required.test.ts`（追記） | ログインが必要なルートの一覧に `GET /search` を足した（S2-1-13 の補強。4件増える。既存の期待は変えていない） |
| `packages/shared/src/search-types.test.ts`（新規） | index から `SearchResult`・`SearchPeerCandidate`・`SearchGroupCandidate`・`PendingGroupRequestToMe` を使え、openapi のスキーマと同じ型であること（2件。型の検査） |
| `packages/shared/src/openapi.d.ts`（再生成） | `docker compose exec api npm run gen:types`（0.5.0。S0-2-02 の一致のテストが通る） |
| `docs/sprints/sprint-4-checklist.md`（新規） | 「1. API・DB の手順」だけ（A1〜A6）。「2. 画面の手順」は web 側が後ろに足す |

### G4 の名前の決め方（受入条件「tester が決める」所）
- ピアの name `ピアA`…`ピアY`: 1文字の英字は NFKC・小文字で `bosaiラボ` に当たるので避けた。文字コード順は A < … < X < Y。どれもほかの name・プロフィール・インターフェースの name の部分文字列にならず、禁止の語を含まない
- t1〜t4 の name は G のまま `t1`〜`t4`（ほかの文字列に含まれない）
- グループの name `グループP`〜`グループW`（順は P < Q < R < W。id の順は G3 のまま R < Q < P < W）

## 2. 実行コマンドと結果（2026-10-31）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T api npm test` | 44 ファイル中 3 失敗・41 成功。684 件中 **43 失敗・641 成功**。失敗はすべて新しいテスト（下の 3.） |
| `docker compose exec -T api npm test -w @scb/shared` | 3 ファイル・10 件すべて成功（型のテストは実行時には通る。型の誤りは typecheck で出る） |
| `docker compose exec -T api npm run typecheck` | 成功（誤り0） |
| `docker compose exec -T api npm run typecheck -w @scb/shared` | **失敗（実装が無いため。下の 4.）** |
| `docker compose exec -T api npm run lint` / `-w @scb/shared` | どちらも成功 |
| `docker compose exec -T api npm run format:check` / `-w @scb/shared` | どちらも成功 |

- 既存のテスト（Sprint 0〜3）はすべて成功（劣化なし）
- web は担当外のため実行していない

## 3. 失敗したテストと要因の推定
- 要因はすべて「`GET /api/v1/search` のルートが無く 404 が返る」（実装待ち）。フィクスチャ（G4・G4g・シード）の投入と、前置きの API 操作（申請・賛否・誘い）はどれも通っていることを、失敗の文（`expected 404 to be 200` 等。探す呼び出しの所で止まる）で確かめた
| ファイル | 失敗 | 成功 | 備考 |
|---|---|---|---|
| `routes/search.test.ts` | 34 | 1 | 成功の1件は S2-1-13 の `POST /search` → 404（ルートが無くても 404 になる。実装後も 404 のままを確かめる） |
| `routes/search-seed.test.ts` | 5 | 0 | S2-1-15 (1)〜(5)。(2) の前提（山田 太郎と佐藤 花子の共通のインターフェースが1つ以上）は満たしている |
| `routes/auth-required.test.ts` | 4 | （既存は全件成功） | 足した `GET /search` の4件（200・期限・署名・削除したピア） |
| `routes/group-request-votes-decided.test.ts` | 0 | 2 | FB3-3-01 は API の形を変えない受入条件なので、今の実装で通る（期待どおり） |

- S2-1-15 (4) は、実装後の実行で「鈴木 一郎が山田 太郎の1次か」を `[S2-1-15] 鈴木 一郎は山田 太郎の1次: はい/いいえ` の行で出力する（受入条件の「テストの出力に残し、報告に書く」）。今は 404 で止まるため未記録。モードB の報告で書く

## 4. 実装が無いことによる型の誤り（shared の typecheck）
| 場所 | 誤り | 直し方（developer） |
|---|---|---|
| `packages/shared/src/search-types.test.ts` 5〜8行 | index に `PendingGroupRequestToMe`・`SearchGroupCandidate`・`SearchPeerCandidate`・`SearchResult` が無い（TS2724・TS2305） | `packages/shared/src/index.ts` に `Schemas['…']` の別名を4つ足す（既存の別名と同じ書き方・同じ名前） |
| 同 27行 | `keyof SearchResult` の比べが合わない（TS2344） | 上の別名が無いことの連鎖。別名を足せば消える |

## 5. 受入条件 ↔ テストの対応表（api・shared・DB の分）
| 受入条件 | テスト（ファイル: テスト名の要点） | 状態 |
|---|---|---|
| S2-1-01 | search.test.ts: A で条件なし → 4項目・[D, X, E, F, Y]・7項目・relationToMe と同じ | 失敗（実装待ち） |
| S2-1-02 | search.test.ts: F で条件なし [D, B, C, A, X, Y]／同じ name の2人は id の順 | 失敗（実装待ち） |
| S2-1-03 | search.test.ts: 見る項目 | 失敗（実装待ち） |
| S2-1-04 | search.test.ts: 比べ方（NFKC・大文字小文字・半角カナ）／語の区切り／空・空白だけ・`+` | 失敗（実装待ち） |
| S2-1-05 | search.test.ts: `%`・`_`・`\` | 失敗（実装待ち） |
| S2-1-06 | search.test.ts: インターフェース（大文字の id を含む） | 失敗（実装待ち） |
| S2-1-07 | search.test.ts: サブネット s1・s2・zz | 失敗（実装待ち） |
| S2-1-08 | search.test.ts: 「かつ」 | 失敗（実装待ち） |
| S2-1-09 | search.test.ts: 55人を足して 50人・60（1人は D とつないでホップ数 3 を混ぜた） | 失敗（実装待ち） |
| S2-1-10 | search.test.ts: G4g の A で [R, W, Q]・7項目・詳細と同じ・id の取り違えなし | 失敗（実装待ち） |
| S2-1-11 | search.test.ts: 承認・取り消し・申請の後／W と A の接続の成立の後 | 失敗（実装待ち） |
| S2-1-12 | search.test.ts: 400 の20通り／200 の4通り | 失敗（実装待ち） |
| S2-1-13 | search.test.ts: 401（`interfaceId=abc` でも）・503・POST の 404。auth-required.test.ts: GET /search の Cookie の確認 | 401・503 と auth-required は失敗（実装待ち）。404 は成功 |
| S2-1-14 | search.test.ts: 知らないクエリ・状態の写しが変わらない | 失敗（実装待ち） |
| S2-1-15 | search-seed.test.ts: (1)〜(5) | 失敗（実装待ち） |
| S2-1-16 | search.test.ts: キーワード／インターフェース／サブネット／メンバーが変わった時／F で s2 | 失敗（実装待ち） |
| S2-1-17 | search.test.ts: F で [W, P, R]／グループ S を足す | 失敗（実装待ち） |
| S2-1-18 | search.test.ts: (1)〜(7) | 失敗（実装待ち） |
| S2-1-19 | search.test.ts: 55個を足して 50個・58 | 失敗（実装待ち） |
| FB3-3-01 | group-request-votes-decided.test.ts: 成立の後に人数が増えても approvals・rejections は同じ／from の段階で不成立 | 成功（形を変えない受入条件） |
| T4-1-01（api・shared の分） | 全件の test・typecheck・lint・format:check（2. の表） | 実装の後のモードB で確かめる |
| S2-1-01・S2-1-10（型） | shared の search-types.test.ts | typecheck で失敗（実装待ち） |
| S2-1-30・FB3-3-30 ほか手動 | `docs/sprints/sprint-4-checklist.md` の 1. A1〜A6（画面の確かめの前の API・DB の補助）。画面の手順は web 側 | 手順書 |

- 未カバー: なし（api・shared・DB の自動の受入条件はすべてテストにした）。画面の受入条件（S2-1-20〜S2-1-26、S2-2、S2-4、FB2-7、FB3-1、FB3-2、FB3-3-20、T4-1-02、T4-2、T4-3）は web 側
- 探す計算の純関数（network.md §12.5）の単体テストは書いていない。関数の名前と引数の形が設計で決まっていないため（API の結合テストで同じ決まりを全部確かめている）。developer が純関数を作った後、サイクル2 で必要なら足す

## 6. Sprint 0〜3 のテストの読み替え（api・shared の分）
| 読み替えの表の行 | api・shared での扱い |
|---|---|
| 仕様の版を見るテスト（0.4.0 → 0.5.0） | 版を見るテストは無い（テストのファイルの先頭の説明に「0.4.0」と書いた所があるだけで、期待値ではないので変えていない） |
| T1-4-01（ずれ検知） | 変えていない。今も成功 |
| S0-2-02（生成済みの型の一致） | 型を 0.5.0 から生成し直した（期待値は変えていない。成功） |
| auth-required.test.ts | 読み替えではなく追記（ルートの一覧に `GET /search`。既存の4ルートの期待は同じ） |
- ほかの読み替え（画面・名前の間引き・置き方・お知らせの画面）は web 側

## 7. 気づいたこと（仕様への意見ではなく、テストの書き方の注記）
- S2-1-12 の「前後に空白のある50文字」は、後ろの空白を全角空白（U+3000）にした（`String.prototype.trim` が全角空白も除くことを同時に見る）。Lint の `no-irregular-whitespace` に当たらないよう、全角空白はテンプレート文字列に直に書かず `String.fromCodePoint(0x3000)` で作った
- S2-1-12 は受入条件の 400 の列に加えて「生の値は53文字（前後に半角空白1つずつ）だが前後の空白を除くと51文字 → 400」も入れた（`q` の説明の「除いた後で判定」の裏側）
- S2-1-18 (2) の A の反対は `POST /group-connection-requests/{id}/reject`（相手がピアの時は本人の反対で不成立。Sprint 3 の書き方どおり）
