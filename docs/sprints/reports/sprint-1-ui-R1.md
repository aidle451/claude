# Sprint 1 デザイン R1（ui-designer）

- 日付: 2026-10-25
- 入力: `docs/sprints/sprint-1.md`（承認済みの範囲・受入条件）、`docs/design/network.md` §5、`spec/openapi.yaml`、`docs/sprints/reports/sprint-1-design-R3-fix.md` の申し送り6点、`docs/design/ui/README.md`「Sprint 1 で決めること」8点、`connection-status.md`、`tokens.css`、設計書 §4
- 結論: 画面仕様6本（新規5・更新1）、グラフのスタイル1本、トークン追加、README の8点の決定、T1-5 の受入条件6件（自動4・手動2）を作成

## 変更したファイル
| ファイル | 内容 |
|---|---|
| `docs/design/ui/app-shell.md`（新規） | 画面の4種類（起動・起動エラー・ログイン・メイン）と切り替え、401 の扱い、ヘッダー（名前・ログアウト）、フォーカスの移し方、全体の高さ |
| `docs/design/ui/login.md`（新規） | ログイン画面。サブネットごとの一覧、絞り込み、「はじめての方へ」の 山田 太郎、状態・文言・操作・配置 |
| `docs/design/ui/graph.md`（新規） | グラフ画面。中心の行、指標のまとめ、キャンバス、凡例、図の人の一覧（キャンバスの代わり）、状態、中心を変えた時の詳細の扱い |
| `docs/design/ui/detail-pane.md`（新規） | 詳細ペイン。「あなたとの関係」の枠、何次か・似ている度・共通の知人の文言、自分の詳細、未登録の表記、ボタンの出し分け |
| `docs/design/ui/errors.md`（新規） | 接続状態とエラーの出し方。Sprint 0 のカードの扱い、場所ごとの出し方、補足の文言の統一、ログアウト失敗の帯 |
| `docs/design/ui/graph-style.md`（新規） | Cytoscape.js の視覚符号化の対応表、要素・大きさ・太さ・配置の純関数、輪の半径、二重枠、名前、スタイルの並び、トークンの渡し方 |
| `docs/design/ui/connection-status.md`（更新） | Sprint 1 での配置（ログイン画面の下部）を追記 |
| `docs/design/ui/README.md`（更新） | 画面仕様の一覧、Sprint 1 の画面構成、視覚符号化の表の確定、「Sprint 1 で決めたこと」8点の決定と理由 |
| `packages/web/src/styles/tokens.css`（更新） | トークン追加（下記）、`--graph-node-self` を `--graph-node-center` に改名 |
| `docs/sprints/sprint-1.md`（更新） | T1-5 の枠だけ（T1-5-01〜T1-5-06） |

### 追加したトークン
- 色: `--color-selected-bg`、`--color-relation-bg`、`--color-meter-track`、`--color-meter-fill`、`--color-graph-center`、`--color-graph-selected-inner`、`--color-graph-selected-outer`、`--color-ring-guide`
- 大きさ: `--focus-ring-offset`、`--login-max-width`、`--graph-min-height`、`--graph-height-mobile`、`--graph-people-max-height`、`--meter-height`、`--meter-max-width`
- グラフ: `--graph-node-center`（改名）、`--graph-degree-cap`、`--graph-ring-1`〜`3`、`--graph-ring-guide-width`、`--graph-fit-padding`、`--graph-label-size`・`-gap`・`-pad`・`-max-width`・`-min-zoomed`、`--graph-selected-border`、`--graph-selected-outline`、`--graph-depth3-border`
- 文字に使う新しい組み合わせのコントラスト（WCAG 2.x の式で計算）: `--color-text`／`--color-selected-bg` 12.0:1、`--color-text-sub`／`--color-selected-bg` 6.2:1、`--color-text`／`--color-relation-bg` 13.5:1、`--color-text-sub`／`--color-relation-bg` 6.9:1。すべて 4.5:1 以上

## 画面ごとの要点

### ログイン画面（`login.md`）
- 一覧はサブネットごとの見出し（人数付き）でまとめる。行全体が1つのボタン（44px 以上）で、押すとすぐログイン
- 山田 太郎 を見つけやすくする工夫: (1) 一覧の上に「はじめての方へ」の枠で 山田 太郎 のボタンを置く（名前がちょうど一致する人がいる時だけ）、(2) 名前・所属の絞り込み（NFKC・空白を無視・大文字小文字を無視。「山田太郎」でも当たる）、(3) サブネットの見出しで読み上げの見出し移動ができる
- ログインの失敗は一覧の上に `role="alert"`。404 の時だけ「一覧を読み込み直す」
- 401 で戻った時・ログアウトした時は中立色の案内の帯
- 下部に Sprint 0 の接続状態のカード

### 画面の切り替えとヘッダー（`app-shell.md`）
- `data-screen="boot|boot-error|login|main"`。起動エラーは「画面を表示できませんでした」＋状態表示＋「もう一度読み込む」（S1-1-28）
- ヘッダー右に「ログイン中 山田 太郎」と「ログアウト」。スマホも Sprint 1 だけヘッダーに置く。🔔は Sprint 3
- 画面が切り替わる時のフォーカスの移り先を表で決めた

### グラフ画面（`graph.md`）
- PC は `minmax(0,1fr) 360px` の2ペイン、スマホは縦並び（キャンバスの高さ 60vh）
- 中心の見出し「中心: 山田 太郎（あなた）」／「中心: 佐藤 花子さん」。「自分を中心に戻す」は中心が自分以外の時だけ描画
- 指標のまとめ: 「あなたから見た人数」／「佐藤 花子さんから見た人数」＋「1次 5人・2次 12人・3次 20人・合計 37人」（S1-2-26 の申し送り）
- キャンバスの代わり: 「図の人を一覧で選ぶ（37人）」（`<details>`、中心・1次・2次・3次の見出し、行はボタン、選択中は `aria-current`）
- 空（つながり0本）: 中心のノードと「あなたには、まだつながりがありません」
- **中心を変えた時は詳細を残す**（S1-4-14 の申し送り）。選んだ人が新しい図にいなければ「今の図には入っていません」と出す

### 詳細ペイン（`detail-pane.md`）
- 関係の値は「あなたとの関係」の枠にまとめ、何次かは「あなたから2次」の形（基準が自分と分かる）。null は「あなたから3次より遠い」
- 似ている度は整数の百分率「67%」＋飾りの棒（読み上げない）
- 自分の詳細: 枠の代わりに「これはあなたです。」だけ。似ている度・共通の知人は出さない（S1-3-21 の申し送り）
- 未登録の表記: 所属・地域・自己紹介は「未登録」、タグ全体が空なら「タグは未登録です」、種別ごとに無ければ「（なし）」、共通の知人が空なら「いません」（S1-3-22 の申し送り）
- 「この人のつながりを見る」は詳細の人が今の中心なら出さない。自分の詳細で中心が他の人の時は「自分のつながりを見る」
- 共通の知人の名前は押せる（その人を選ぶ）

### 接続状態とエラー（`errors.md`）
- Sprint 0 のカードはログイン画面の下部に残し、ログイン後は health を呼ばない
- 失敗はその結果を出す場所に出す（一覧・グラフ・詳細）。ログアウトの失敗だけヘッダーの下の `role="alert"` の帯（閉じるボタン付き。S1-1-22 の申し送り）
- 補足は「しばらくしてから、（具体的な操作）してください」に統一。自動の再試行はしない

### グラフのスタイル（`graph-style.md`）
- 輪の半径は 140／260／380 で固定。`concentric` ではなく、位置を計算する純関数 `ringPositions` と `preset` レイアウトで配置（空の段を詰めないため）。受入条件 S1-2-22 の「concentric の値」には `ringLevel(hop) = 3 - hop` を当てる（S1-2-22 の申し送り）
- 大きさ: 中心は 72 固定、ほかは 24〜64（直接のつながり 12人で最大）。太さ: 1〜8（似ている度 0 でも 1）
- 色: 1〜3次は青の濃淡、自分はオレンジ（中心でも）、自分以外の中心は濃い灰色
- 印の名前は `isSelf`・`isCenter`（S1-2-21）
- 選択: 白の内側の枠 3＋濃い外側の枠 3（`outline`、Cytoscape.js 3.28 以上）。選択はアプリが持ちクラス `is-selected`
- 名前: ノードの下、白の文字背景、14px、9px 未満に縮小されたら隠す。自分は「（あなた）」付き
- タグはグラフに出さない（申し送りの参考の点の決定）
- トークン: tokens.css を正にし、TS の `GRAPH_TOKENS` との照合テスト

## developer への実装メモ
1. Cytoscape.js は 3.28 以上（`outline-*` のため）。初期化は `autounselectify: true`、`autoungrabify: true`、`boxSelectionEnabled: false`、`minZoom: 0.3`、`maxZoom: 3`
2. 純関数でテストするもの: `toGraphElements`、`nodeSize`、`edgeWidth`、`ringRadius`、`ringLevel`、`ringPositions`、`ringGuideElements`、`buildGraphStyle`、`countByHop`、`hopLabel`、`similarityPercent`、`isUnset`、絞り込みの正規化、ボタンの出し分け。Cytoscape.js の描画は jsdom で確かめない
3. 状態表示は Sprint 0 の `.status` を部品として切り出して使い回す（`data-state` は `checking|ok|db-error|api-error` のまま。主文言は `statusFromError`）
4. 401 は API クライアントの1か所で検出し、アプリの状態をログインにする。各部品で個別に分岐しない
5. network と詳細の要求は世代を持ち、最後の要求の応答だけを反映する（S1-3-26、S1-4-11）
6. グラフに渡す CSS 変数は `var()` を使わず値を直接書いてある。tokens.css を変える時は `GRAPH_TOKENS` も変える（照合テストで気付ける）
7. `--graph-node-self` は `--graph-node-center` に改名した（コードではまだ使われていない）
8. 画面の CSS は生の色・px を書かずトークンを使う（例外は `@media (min-width: 1024px)`）。クラス名・変数名に、秘密保持契約の英字略語の3文字が続く英単語を使わない（「副ボタン」は `sub` などで表す）
9. Sprint 0 の画面のテスト（S0-1-20〜23・36・37）は、App 全体ではなく接続状態のカードの部品を描画する形に移すと、`GET /me`・`GET /peers` の差し替えなしで引き続き成功する（tester と相談。T1-5-04 (1)）

## 申し送りへの回答（architect の6点）
| 申し送り | 決定 | 場所 |
|---|---|---|
| S1-2-22 輪の半径と確かめる関数 | 140／260／380 で固定。`ringPositions`（位置の純関数）＋`preset`。`ringLevel` で concentric の値 | `graph-style.md` §4 |
| S1-2-26 中心が誰か分かる文言 | 「あなたから見た人数」／「佐藤 花子さんから見た人数」 | `graph.md` §2.2 |
| S1-3-21・22 自分の詳細・未登録の文言 | 自分は「これはあなたです。」だけ。空は「未登録」「タグは未登録です」「（なし）」「いません」 | `detail-pane.md` §3 |
| S1-4-14 中心を変えた時の詳細 | 残す | `graph.md` §4.1 |
| S1-1-22 ログアウト失敗の出し方 | ヘッダーの下の `role="alert"` の帯（閉じるボタン付き） | `errors.md` §4 |
| 参考: グラフにタグを出すか | 出さない（Sprint 2 で検索候補の強調に使う） | `graph-style.md` §1 |

## T1-5 の受入条件
- T1-5-01（自動）トークンの照合、T1-5-02（自動）選択の二重枠のスタイルとクラスの付け外し、T1-5-03（自動）名前のスタイルと「（あなた）」、T1-5-04（自動）接続状態の出し方（ログイン画面のカード・ログイン後に health を呼ばない・その場所のエラーと再試行・ログアウト失敗の帯・自動で呼び直さない）、T1-5-05（手動）二重枠の見え方、T1-5-06（手動）名前の見え方
- 表の並びは 01・02・05・03・06・04（手動を対応する自動の直後に置いた）

## 未決事項
1. **「はじめての方へ」の 山田 太郎 を名前で判定すること**（`login.md` §2.2）: API に「おすすめ」の項目が無いため web の定数で名前を持つ。シードの名前に依存するので、人の判断を仰ぎたい（不要なら絞り込みだけでも 山田 太郎 は見つけられる）
2. **設計書 §3.5 のトーストの文言**: 「時間をおいて再度お試しください」を「しばらくしてから、もう一度お試しください」にそろえる提案（オーケストレーターの判断。Sprint 3 でトーストを作る時に反映）
3. **スマホでキャンバスを指でなぞるとページがスクロールしない問題**: キャンバスの高さを 60vh に抑えて逃げ場を作ったが、Cytoscape.js の触った時の挙動は動作確認で確かめる必要がある（390px でページの最後までスクロールできるか）
4. **Sprint 0 の画面のテストの移し方**（実装メモ 9）: tester が「S0 の受入条件の文言どおり App 全体で確かめる」方針を取る場合、`GET /me` を 401、`GET /peers` を成功に差し替えたうえでログイン画面のカードを確かめる形になる
5. 設計書 §4.1 の「スマホではヘッダーの右側を使わない」に対し、Sprint 1 だけスマホのヘッダーに名前とログアウトを置く（下タブが Sprint 4 のため）。範囲の線引きに沿った一時的な扱いとして了承をお願いしたい
