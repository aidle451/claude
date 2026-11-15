# Sprint 5 サイクル1 開発の直し2: スマホの「図の見方」と図の状態の文の重なり（コードレビュー 要修正1）

## 対応したこと
ui-designer の決定（`docs/sprints/reports/sprint-5-C1-ui-legend.md`、仕様 `docs/design/ui/mobile.md` §4.2・§11）どおりに実装した。TDD で回帰のテストを先に書き、失敗（4件）を確かめてから直した。

1. DOM の順を キャンバス → 「図の見方」（`details.graph-legend-toggle`）→ `.graph-state` に変えた（中身・クラスは同じ。`{mobile && …}` の条件付きの位置はそのまま残るので、PC/スマホの切り替えで `.graph-state` の読み上げ領域は作り直されない）。コメントに置き場所の理由（見た目の順と Tab の順をそろえる）を足した
2. スマホの CSS（幅 1023px 以下）で `.graph-legend-toggle` に `z-index: 1`、`.graph-state` に `padding-top: var(--legend-toggle-clearance)` を足した。左右・下は今の `--space-4` のまま
3. PC の `screens.css` の `.graph-state` は変えていない。`mobile.css` は `App.tsx` で `screens.css` の後に読み込むので、上の内側の上書きはスマホだけに効く。横向き・縦向きの規則で `.graph-state` を上書きしている所が無いことも確かめた（テストでも確かめる）

## 変更したファイル
- `packages/web/src/screens/GraphPane.tsx`（「図の見方」を `.graph-state` の前へ移し、コメントを直した）
- `packages/web/src/screens/mobile.css`（`z-index: 1` と `.graph-state` の上の内側）
- 追加した回帰のテスト（オーケストレーターの許可による。tester 向けの確かめのうち自動のもの）
  - `packages/web/src/App.mobile-legend-state.test.tsx`
    - スマホで図を読めた時、`.graph-stage` の子が キャンバス → 図の見方 → 状態の文 の順
    - スマホで図のエラー（503）の時も同じ順。「図の見方」の `<summary>` の次に押せるものが「もう一度読み込む」（Tab の順。jsdom の Tab は `summary` を止まる所として扱わないため、押せるものを DOM の順に並べて隣どうしかを確かめた）
    - PC では折りたたみが無く、`.graph-state` がキャンバスの次
  - `packages/web/src/screens/layout-css-s5-legend.test.ts`
    - `tokens.css` に `--legend-toggle-clearance` がある
    - スマホの規則で `.graph-state` の `padding-top` が `var(--legend-toggle-clearance)` で、後の規則で上書きされていない
    - スマホの規則で `.graph-legend-toggle` の `z-index` が `1`
    - PC では `.graph-state` の上の内側を変えていない（既定の規則は `padding: var(--space-4)`、PC の規則に padding も padding-top も無い）
- トークン（`tokens.css` の `--legend-toggle-clearance`）は ui-designer が追加済みのものを使った

## 実行したテスト・確かめ（すべて Docker 経由）と結果
| 確かめ | 結果 |
|---|---|
| web `npm test` | 95 ファイルすべて成功 |
| web `typecheck` / `lint` / `format:check` | 成功 |
| api `npm test` | 47 ファイルすべて成功 |
| api `typecheck` / `lint` / `format:check` | 成功 |
| shared `npm test` / `typecheck` / `lint` / `format:check` | 成功（3 ファイル） |
| E2E の型チェック（ルートの `typecheck:e2e`）・ルートの `format:check` | 成功 |
| E2E（`docker compose run --rm e2e`。PC 1280 とスマホ 375） | 2 成功・2 飛ばし（各プロジェクトが自分の側だけを動かす決まりどおり） |

- 回帰のテストは直す前に 4 件失敗（DOM の順 2 件・CSS 2 件）、直した後に 7 件すべて成功を確かめた

## 仕様・テストへの疑義、残課題
- 疑義なし
- 見た目（60px の上の内側で「図の見方」に隠れないこと、開いたカードが状態の文の上に出ること、PC の位置が変わらないこと）は jsdom で測れないので、決定の報告にある動作確認の写し（375×812・320×568・844×390、PC 1280）を tester にお願いしたい
- 参考: `web` のコンテナには `typecheck:e2e` の手順が無く、E2E の型チェックはルートで動かす（CLAUDE.md の書き方どおり）
