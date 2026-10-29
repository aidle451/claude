# Sprint 3 サイクル2 テスト（tester）

- 根拠: `sprint-3-C1-overall-review.md` §2 の要修正1・2・3・5、§4 の #6・#7・#8
- ブランチ `sprint/3`。コミットはしていない。実装のファイル（`GraphCanvas.tsx`・`graph/style.ts`・`PeerConnectSection.tsx`・`GroupAsForm.tsx`）は触っていない
- 社内フックには止められていない

## 結論
- #6・#7・#8 とも済み。developer の直し（GraphCanvas の大きさの比べ・style の 750ms）が先に入っていたため、git stash は使わず、**直す前のコード（HEAD の写し）を一時ファイルに出してテストから差し替える方法**で、新しいテストが失敗することを確かめた（一時ファイルは確かめの後に消した）
- 直した後のコードで、api・web・shared のテスト全件・型チェック・Lint・整形の確かめが成功

## 1. 実行コマンドと結果（直した後のコード）
| コマンド | 結果 |
|---|---|
| `docker compose exec -T web npm test` | 60ファイル・**1106件成功**／失敗0（C1 の終わりは 1089件。新しく 17件: 脈打ちと大きさの知らせ 5、lookup 11、style 1） |
| `docker compose exec -T api npm test` | 41ファイル・**638件成功**／失敗0（件数は変わらず。名前を変えただけ） |
| `docker compose exec -T api npm test -w @scb/shared` | 2ファイル・**8件成功** |
| typecheck（web・api・shared） | すべて成功（途中で新しいテストの `pstyle` の型の誤り2件を出したので、型の形を書いて読む形に直した） |
| lint（web・api・shared） | すべて成功（警告0） |
| format:check（web・api・shared） | すべて成功 |
| 安定性 | 新しいテスト2ファイル（20件）を3回続けて実行し、3回とも全件成功 |

- 前回からの差分: 新たに失敗したテスト 0、回復したテスト 0（C1 の終わりも全件成功）。書き換えた既存のテスト1件（style-s3 の transition-duration）は、比べ方を「0 より大きい」からちょうどの値に強めた
- 注意: 整形は `npm run format`（web・api の全体）で行った。developer が直し中の実装のファイルも整形の対象に入るが、整形の確かめ（format:check）は成功しており、中身は変えていない

## 2. #6 脈打ちと ResizeObserver、transition-duration のちょうどの値（要修正1・2）
### 足した・直したテスト
- 新しいファイル `packages/web/src/App.graph-pulse-resize.test.tsx`（5件）
  - 偽の ResizeObserver: `observe` の直後（次の時計の番）に、その時の大きさで1回知らせる（本物と同じ）。`contentRect` なども付ける
  - キャンバス（`.graph-canvas`）だけ `clientWidth`・`clientHeight` を差し替える（PC 869×465、スマホ 390×388）。ほかの要素は jsdom のまま
  - 作り直しの回数は、`createCy` の差し替えの中で「自分に着く線が Cytoscape.js に足された回数」を数える
  1. `UR3-1: PC: 見始めた直後の大きさの変わらない知らせでは作り直さず、最初の表示から 0.75秒で注目の線に is-pulse が付き、3回脈打って止まる（UR3-1-23・UR3-1-30 (1)）`
  2. 同じ内容のスマホ（matchMedia をスマホにして、キャンバス 390×388）
  3. `最初の表示の後、拡大・移動してから大きさの変わらない知らせが来ても、作り直さず拡大・位置を保つ`（UR3-1-30 (1) の「200ms 後に拡大・位置が戻らない」）
  4. `脈打つ途中で大きさが変わった知らせが来ると、200ms 後に作り直し、前の動きは止まって始め直さない`（graph-style.md §11.4。大きさが変わった時は今までどおり作り直す側の確かめ）
  5. `画面の注目の線が読んだ transition-duration は、ちょうど 750ms（UR3-1-22）`
- `packages/web/src/graph/style-s3.test.ts`
  - 142行目のテストを、規則の `transition-duration` をミリ秒に直して**ちょうど 750**（動きを減らす設定ではちょうど 0）と比べる形に変えた。単位の無い数・`ms` はミリ秒、`s` は秒として読む（Cytoscape.js と同じ。事前に実物で、0.75 → 0.75ms、750 → 750ms、'750ms' → 750ms、'0.75s' → 0.75s と読むことを確かめた）
  - 1件足した: 描画なしの Cytoscape.js が読んだ値（`pstyle` の値と単位）をミリ秒に直し、750／0 とちょうどで比べる

### 直す前のコードで失敗することの確かめ
`git show HEAD:` で直す前の `GraphCanvas.tsx`・`graph/style.ts` を一時ファイルに出し、テストの写しから `vi.mock` で差し替えて実行した（実装のファイルは触らない。確かめの後に一時ファイルとテストの写しは消した）。

| テスト | 直す前 | 直した後 |
|---|---|---|
| 1 PC 最初の表示で3回脈打つ | 失敗（脈打たない・作り直し 2回） | 成功 |
| 2 スマホ 同上 | 失敗 | 成功 |
| 3 大きさの変わらない知らせで拡大・位置を保つ | 失敗（`expected 3 to be 1`。作り直している） | 成功 |
| 4 大きさが変わった知らせで作り直し、脈打ちは止まる | 失敗（`expected false to be true`。直す前は最初の脈打ちがそもそも始まらないので、前提の「脈打つ途中」に届かない） | 成功 |
| 5 画面の transition-duration が 750ms | 失敗（`expected 0.75 to be 750`） | 成功 |
| style-s3 規則の値がちょうど 750／0 | 失敗（`expected 0.75 to be 750`） | 成功 |
| style-s3 描画なしで読んだ値が 750／0 | 失敗（`reducedMotion false: expected 0.75 to be 750`） | 成功 |

- 補足: テスト1・2は、失敗の時に分かりやすいよう、脈打った回数（3）を先に、作り直しの回数（1）を後に比べる順にした

## 3. #7 lookup.test.ts の決めごと4つ（要修正3・テスト設計レビューの提案15）
- `packages/web/src/dev-proxy/lookup.test.ts` の7行目の「ここでは確かめない」の注釈を消し、決めごとを後半で確かめる旨の注釈に替えた
- 偽の時計と `resolve4` の差し替えで11件足した（describe「lookupWithoutThreadPool の一時的な失敗の扱い（開発の報告の決めごと。T3-3-01）」）

| 決めごと（dev-web §4 の1） | テスト |
|---|---|
| 500ms で打ち切る（ETIMEOUT） | 打ち切りの時間が 500。`resolve4` が答えない → 499ms では呼ばれず、500ms で ETIMEOUT の失敗で1回だけ呼ばれ、従来の名前解決に回さない。その後 10秒進めても2回目は無い |
| ENODATA（と resolve4 自体の ETIMEOUT）はすぐ失敗 | `ENODATA`・`ETIMEOUT` のそれぞれで、時計を進めなくてもすぐその失敗を返し、`dns.lookup` を呼ばない（2件） |
| ESERVFAIL などの失敗・住所0件は従来の名前解決へ | `ESERVFAIL`・`ECONNREFUSED`・`EREFUSED` のそれぞれで、`dns.lookup` に同じ名前と同じ options（同じもの）で1回回し、その答えを1回だけ返す（3件）。住所0件でも同じ（1件） |
| 打ち切った後に答えが届いても2回呼ばない | 打ち切りの後に住所が届く・ESERVFAIL が届く、のどちらでも callback は1回（ETIMEOUT のまま）で、従来の名前解決にも回さない（2件）。打ち切る前に答えが届いた時は、500ms を過ぎても2回目を呼ばない（1件） |

### わざと壊した写しで失敗することの確かめ（総合レビュー §4 #7 の確かめ方）
`lookup.ts` の写しを一時ファイルに作って書き換え、テストの写しの読み先をそこに替えて実行した（確かめの後に消した）。

| 壊し方 | 失敗したテスト |
|---|---|
| `FAIL_FAST_CODES` から `ETIMEOUT` を抜く | `resolve4 が ETIMEOUT → … すぐ ETIMEOUT の失敗を返す` |
| `FAIL_FAST_CODES` から `ENODATA` を抜く | `resolve4 が ENODATA → … すぐ ENODATA の失敗を返す` |
| `finish` の `if (settled) return;` を外す | 打ち切りの後に住所が届く・ESERVFAIL が届く、の2件 |
| 打ち切りの時間を 5000 にする | 打ち切りの時間 500、答えない時に 500ms で呼ぶ、の2件 |

## 4. #8 テスト補助の名前の重複（要修正5・T3-2-02）
- web の `seedLikeNetwork`: 共通の補助 `packages/web/src/test/seed-like-network.ts` にまとめた。`seedLikeNetwork(degreeOf: (hop, index) => number)` の1つの形にし、人数（1・7・21・19）と中心の id（`SEED_LIKE_CENTER` = `p0-00`）も書き出した
  - `graph/label-overlap.test.ts`: `seedLikeNetwork(() => degree)`（全員同じ多さ。ローカルの関数と `SEED_COUNTS` を消した）
  - `graph/style.test.ts`: `seedLikeVaried = () => seedLikeNetwork((_hop, i) => (i % 10) + 1)`（前と同じ多さのばらし方）
  - 中身（id・名前・ホップ・多さ）は前と同じなので、期待値は変えていない
- api の `createGroup`: 2つのファイルで呼び方（名前の既定値の有無）が違うので、名前を分けた
  - `routes/group-invitations.test.ts`: `createGroupForInvites(who, name = 'N1')`
  - `routes/notifications.test.ts`: `createGroupForNotices(who, name)`
  - 共通の `test/sprint3.ts` の `createGroupOk(ctx, …)` は引数の形が違う（ctx を取る）ので、まとめなかった
- 手順書 `docs/sprints/sprint-3-checklist.md` の C3-T22 の1を、api と web の両方を見る形に直した（オーケストレーターの指示による。`--untracked` を付けたのは、まとめた補助がまだコミットされていないため）
- 確かめた結果:
  - `git grep -n --untracked -E "function (createGroup|seedLikeNetwork)[(<]" -- packages/api/src packages/web/src` → `packages/web/src/test/seed-like-network.ts:17` の1件だけ
  - `git grep -n -E "function createGroupFor" -- packages/api/src` → `createGroupForInvites`・`createGroupForNotices` の2件（名前が違う）
  - web の `PATH2.createGroup` は偽の API の道のりの名前（関数ではない）なので数えない
- 参考（直していない）: テストのファイルの中で同じ名前の関数（`app`・`install`・`cookieOf` など）はほかにもあるが、どれもファイルの中だけで使う同じ形の小さな補助で、T3-2-02 の対象（バックログの2つ）ではない

## 5. 受入条件 ↔ テストの対応表（このサイクルで触ったもの）
| 受入条件 | テスト | 状態 |
|---|---|---|
| UR3-1-22 | `graph/style-s3.test.ts`（規則の値ちょうど 750／0、描画なしで読んだ値 750／0）、`App.graph-pulse-resize.test.tsx` の5 | 済 |
| UR3-1-23 | `App.graph-pulse-resize.test.tsx` の1〜4（既存の `App.graph-s3.test.tsx`・`focus.test.ts` はそのまま） | 済 |
| UR3-1-30 (1) | 自動の補助として `App.graph-pulse-resize.test.tsx` の1〜3。受入条件そのものは手動（実機の PC・スマホでの確かめと短い録画は動作確認で行う。§4 #13） | 自動の補助は済、手動は未（動作確認の工程） |
| T3-3-01 | `dev-proxy/lookup.test.ts`（もとの4件＋決めごと11件） | 済（未カバーなし） |
| T3-2-02 | 手動。手順書 C3-T22 の1を直し、上の §4 で確かめた | テストの補助の重複は解消。手動の確かめは動作確認の工程で手順書どおりに行う |

## 6. このサイクルで扱っていないもの（申し送り）
- 総合レビュー 要修正6（承認の 200・自動成立の 201 の後に取り直しが失敗した時の表示）の tester のテスト2件、提案1（相手がピアで段階 `to` の結果の文）のテスト1件は、今回の依頼（#6・#7・#8）に入っていないので書いていない。developer の直し（§4 #3・#4）を確かめるには要るので、依頼があれば足す
- §4 #9（T3-1-05）と #13（UR3-1-30 の短い録画）は動作確認の工程で行う

## 変更したファイル
- 新規: `packages/web/src/App.graph-pulse-resize.test.tsx`、`packages/web/src/test/seed-like-network.ts`
- 変更: `packages/web/src/graph/style-s3.test.ts`、`packages/web/src/dev-proxy/lookup.test.ts`、`packages/web/src/graph/label-overlap.test.ts`、`packages/web/src/graph/style.test.ts`、`packages/api/src/routes/group-invitations.test.ts`、`packages/api/src/routes/notifications.test.ts`、`docs/sprints/sprint-3-checklist.md`
