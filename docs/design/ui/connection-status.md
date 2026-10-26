# 画面仕様: 接続状態（Sprint 0）

- 対象ストーリー: S0-1（`docker compose up` だけで環境が立ち上がる）
- 受入条件: S0-1-20〜S0-1-26、S0-1-36〜S0-1-38
- 実装: Task 6（`packages/web/src/App.tsx`）。トークンは `packages/web/src/styles/tokens.css`
- 位置づけ: Sprint 0 の唯一の画面。Sprint 1 で3ペイン（PC）／全画面グラフ＋下タブ（スマホ）に発展させる。ヘッダーはそのまま引き継ぐ
- 状態: **確定（Sprint 0 デザイン R3）**
- Sprint 1 での扱い（Sprint 1 デザイン R1）: このカードは **ログイン画面の下部** に置く（`login.md`、`errors.md` §1）。見出し・主文言・補足・`data-state`・見た目は変えない。ログイン後の画面には置かず、`GET /health` も呼ばない。ヘッダーの右側（§5）には Sprint 1 で名前とログアウトを置く（`app-shell.md` §5。スマホも Sprint 1 だけ置く）
- 改訂: R2（reviewer UI レビュー R2 の反映。失敗の行き先の統一、空の主文言の禁止、DB不可を赤にそろえる、値のトークン化）／R3（タイトルの折り返しを許す、`box-sizing: border-box` の明記、`data-state` の必須化、見出し・色・HTML 骨組みの追記）

## 1. 画面の構成

図は失敗時（DB不可）の例。補足の1行はエラー時（DB不可・API不可）だけ出し、確認中・接続OK では補足の要素ごと置かない。

```
┌──────────────────────────────────────────────┐
│ [ヘッダー] SCB つながりマップ [デモモード]      （右側: 空き）│  ← 主色の帯（最小の高さ 56px）
├──────────────────────────────────────────────┤
│                                              │
│   ┌──────────────────────────────┐           │
│   │ サーバーとの接続               │ ← 見出し  │
│   │ ┌──────────────────────────┐ │           │
│   │ │ (アイコン) データベースに  │ │ ← 状態表示 │
│   │ │           接続できません   │ │  （主文言）│
│   │ │ しばらくしてから、ページを │ │ ← 補足    │
│   │ │ 再読み込みしてください     │ │（エラー時のみ）│
│   │ └──────────────────────────┘ │           │
│   └──────────────────────────────┘           │
│                                              │
└──────────────────────────────────────────────┘
```

### 1.1 文書の構造（HTML の骨組み）
| 部品 | 要素 | 内容 |
|---|---|---|
| 文書 | `<html lang="ja">`、`<title>SCB つながりマップ</title>` | 読み上げを日本語にする |
| ヘッダー | `<header>`（暗黙の banner） | 左: ブランド部（タイトル＋デモモード）、右: 操作部（Sprint 0 は空） |
| タイトル | `<h1>` | 「SCB つながりマップ」（半角英字 SCB ＋半角スペース＋全角） |
| デモモード | `<span>`（バッジ） | 「デモモード」。文字で示す（色だけに頼らない） |
| 本文 | `<main>` | 接続状態のカード1枚 |
| カード | `<section class="status-card">` | 見出し＋状態表示（骨組みは §4.1） |
| カード見出し | `<h2 class="status-card__title">` | 「サーバーとの接続」 |
| 状態表示 | `<div class="status" role="status" data-state="…">` | アイコン（飾り）＋主文言＋補足（エラー時のみ）。`data-state` は必須（§3） |

- 主文言は単独の要素（例 `<p class="status__message">`）に入れる。テストは `findByText('接続OK')` のように主文言の完全一致で探すため
- 補足は主文言とは別の要素（例 `<p class="status__hint">`）にする。見出し「サーバーとの接続」も別要素（`<h2>`）。補足・見出しの有無は主文言の完全一致に影響しない
- タイトルとデモモードは別の要素にする（S0-1-24 で別々に見つけられるように）

## 2. 状態ごとの表示

health の結果を4つの状態に分ける。主文言は受入条件と完全一致させる（全角・半角を含めて1文字も変えない）。

共通のルール: **どの状態でも主文言は空にしない。** 応答の `message` を使う状態で、`message` が空（前後の空白を除いて0文字）の時は、その状態の既定文言を出す（S0-1-38）。

| 状態（`data-state`） | きっかけ | 主文言（完全一致） | 補足（別の要素） | 色（トークン） | アイコン |
|---|---|---|---|---|---|
| 確認中（`checking`） | health の応答待ち（初回表示） | `確認中…` | なし | 文字 `--color-neutral-fg`、背景 `--color-neutral-bg`、左の線 `--color-neutral-border` | 円弧が回る（動きを減らす設定では止めた円弧） |
| 接続OK（`ok`） | health が 200 で、本文を JSON として読めた | `接続OK` | なし | 文字 `--color-success-fg`、背景 `--color-success-bg`、左の線 `--color-success-border` | 丸の中にチェック |
| DB不可（`db-error`） | `ApiClientError` の `code` が `DB_UNAVAILABLE`（503） | 応答の `message`（＝`データベースに接続できません`）。**`message` が空なら `データベースに接続できません`** | `しばらくしてから、ページを再読み込みしてください` | 文字 `--color-error-fg`、背景 `--color-error-bg`、左の線 `--color-error-border` | 円柱（データベース）に「!」 |
| API不可（`api-error`） | `ApiClientError` の `code` が `API_UNREACHABLE`（fetch の失敗、`fetch` が5秒以内に応答しない（打ち切り。ADR 0005、受入条件 S0-1-46）、非2xx で本文が `{code,message}` でない：空・テキスト・HTML） | `APIに接続できません`（固定） | `しばらくしてから、ページを再読み込みしてください` | 文字 `--color-error-fg`、背景 `--color-error-bg`、左の線 `--color-error-border` | 丸の中に× |
| その他のエラー（`api-error`） | (1) 上記以外の `code` の `ApiClientError`（例 `INTERNAL_ERROR`）、(2) `ApiClientError` 以外の例外（例: 200 だが本文が JSON でなく `res.json()` が投げる `SyntaxError`、想定外の `TypeError`） | (1) `message` が空でなければ `message`、空なら `APIに接続できません`。(2) `APIに接続できません` | `しばらくしてから、ページを再読み込みしてください` | API不可と同じ | API不可と同じ（丸の中に×） |

- 「その他のエラー」は独自の状態を作らず、`api-error` の見た目で出す。このカードの `data-state` の値は `checking | ok | db-error | api-error` の4つのまま
- （Sprint 1 サイクル2で追記）同じ部品 `.status` を Sprint 1 の一覧・グラフ・詳細で使い回す時は、出すものが無い時の値 **`idle`** を加えた5つになる（`errors.md` §2）。このカードでは `idle` を使わない
- 文字の注意
  - `確認中…` の「…」は1文字の三点リーダー（U+2026）。ピリオド3つや中黒にしない
  - `接続OK` の `OK` は半角英大文字。`APIに接続できません` の `API` も半角
- 色の意味づけ: DB不可と API不可はどちらも「アプリが使えない」ので、両方ともエラー色（赤）にそろえる。2つの違いは主文言とアイコン（円柱に「!」／丸に×）で示す。注意色（`--color-warning-*`）は Sprint 0 では使わない
- どの失敗でも「確認中…」のまま止めない（S0-1-36、S0-1-37）。表示の切り替えは「確認中 → 結果のどれか1つ」の一方向
- Sprint 0 では自動の再試行・再読み込みボタンを置かない（確認は手動の再読み込みで行う。S0-1-26、S0-1-38）

### 2.1 色のコントラスト（tokens.css のコメントと同じ値。reviewer R2 で WCAG 2.x の式により再計算し一致を確認）
| 組み合わせ | 比 |
|---|---|
| 確認中: `--color-neutral-fg` / `--color-neutral-bg` | 6.9:1 |
| 接続OK: `--color-success-fg` / `--color-success-bg` | 4.8:1 |
| DB不可・API不可・その他: `--color-error-fg` / `--color-error-bg` | 5.9:1 |
| ヘッダー: `--color-text-on-primary` / `--color-primary` | 10.4:1 |
| デモモード: `--color-demo-fg` / `--color-demo-bg` | 6.4:1 |
| 見出し・本文: `--color-text` / `--color-surface` | 14.7:1 |

- 接続OK の 4.8:1 は 14px の補足にも当てはまる組み合わせで、基準に近い。`--color-success-bg` を濃くしないこと

### 2.2 アイコン
- `--icon-size-md`（24px）四方のインライン SVG。線の色は `currentColor`（状態の文字色と同じ。図形の基準 3:1 も満たす）
- 意味は主文言が伝えるので、アイコンは `aria-hidden="true"`、`focusable="false"` にして読み上げない
- アイコンのライブラリは Sprint 0 では入れない（4つだけなので手書きの SVG で足りる）
- 回転は `animation: spin var(--duration-spin) linear infinite`
- **回転は画面側の `@media (prefers-reduced-motion: reduce)` で `animation: none` にして止める**。tokens.css の動きを減らす設定は `--duration-fast` / `--duration-base` を使う動きだけを止めるもので、回転は止まらない。この `@media` は省略しないこと

## 3. 読み上げ（スクリーンリーダー）への配慮
- 状態表示の入れ物に `role="status"`（暗黙で `aria-live="polite"`、`aria-atomic="true"`）を付ける
- 入れ物は最初の描画（確認中…）から常に置いておき、中身だけを入れ替える。結果が出た時に入れ物ごと作り直すと、読み上げられない環境がある
- エラーでも `role="alert"` にはしない（ページを開いた直後の1回の結果なので、割り込みは不要）
- 補足の文は状態表示の入れ物の中に置き、主文言と続けて読まれるようにする
- 状態表示の入れ物（`.status`）には **`data-state="checking|ok|db-error|api-error"` を必ず付ける**。「その他のエラー」も `api-error`
  - 色・アイコンの切り替えは `.status[data-state="…"]` のセレクタだけで行う。**状態ごとのクラス名（例 `status--db-error`）は作らない**
  - テストで状態を確かめる時も `data-state` の値を見る（主文言の完全一致と合わせて使う）
- フォーカスできる要素は Sprint 0 では無い。Sprint 1 で操作部を足す時は、フォーカス枠 `--focus-ring-width` を `--color-focus-on-primary`（ヘッダー上）／`--color-focus`（白い面）で描く。ヘッダー上で `--color-focus` を使うと主色との比が 2.0:1 で基準を割る

## 4. 配置（PC とスマホ）

スマホを先に書き、`@media (min-width: 1024px)` で PC を上書きする。

**大きさの数え方: すべての要素を `box-sizing: border-box` にする（`*, *::before, *::after`）。表の `min-height` は上下の余白（と枠）を含んだ高さ**。この指定は tokens.css の冒頭に書いてあるので、画面側で書き直さなくてよい（消さないこと）。例: ヘッダーは余白 8px×2 を含めて最小 56px、状態表示は余白 12px×2 を含めて最小 56px。Sprint 1 で `calc(100dvh - var(--header-height) - var(--bottom-tab-height))` のように高さを計算する時も、この前提で合う。

| 項目 | スマホ（基準 375px、320px でも崩れない） | PC（1024px 以上） |
|---|---|---|
| ヘッダーの高さ | `min-height: var(--header-height)`（56px。余白を含む）。**高さは固定しない**（デモモードが2行目に回った時や文字の拡大時に、内容が本文へはみ出さないように） | 同じ |
| ヘッダーの色 | 背景 `--color-primary`、文字 `--color-text-on-primary`（10.4:1） | 同じ |
| ヘッダーの余白 | 上下 `--space-2`（8px）、左右 `--space-4`（16px） | 上下 `--space-2`、左右 `--space-5`（24px） |
| タイトルの文字 | `--font-size-lg`（18px）、太字、行間 `--line-height-tight`、`margin: 0`。**折り返し可**（`white-space: nowrap` を付けない。`overflow-wrap: anywhere`） | `--font-size-xl`（20px）、太字。折り返し可 |
| タイトルとデモモードの間隔 | `gap: var(--space-2)`（8px。横の間隔と、折り返した時の行の間隔の両方） | 同じ |
| デモモード | タイトルの右隣、`--font-size-sm`（14px）、角丸 `--radius-pill`、上下 `--space-1`・左右 `--space-2`、`white-space: nowrap`（「デモモード」は5文字で短いので1語のまま） | 同じ |
| デモモードの色 | 文字 `--color-demo-fg`、背景 `--color-demo-bg`（6.4:1）、太字 | 同じ |
| ヘッダーの右側 | 空（Sprint 1 以降もスマホでは使わない。通知とユーザー切替は下タブへ） | 空（Sprint 1 で通知とユーザー切替を置く） |
| 本文の余白 | 上 `--space-5`、左右 `--space-4` | 上 `--space-7`（48px）、左右は中央寄せ |
| カードの幅 | 画面幅いっぱい（左右 16px 空ける） | `--content-max-width`（480px）で中央寄せ |
| カード | 背景 `--color-surface`、枠 `--color-border`、角丸 `--radius-md`、影 `--shadow-sm`、内側 `--space-4` | 内側 `--space-5`、影 `--shadow-md` |
| カード見出し | `--font-size-lg`（18px）、太字、行間 `--line-height-tight`、色 `--color-text`（14.7:1）。`margin: 0 0 var(--space-3)`（ブラウザ既定の上下の余白は消し、状態表示との間を 12px にする） | 同じ |
| 状態表示 | `min-height: var(--status-min-height)`（56px。余白を含む。確認中の1行の時に小さすぎないための最小値）、内側の余白 `--space-3`（12px）、左に `--status-accent-width`（4px）の線、角丸 `--radius-md`、アイコンと文言の間 `--space-3` | 同じ |
| 主文言 | `--font-size-xl`（20px）、太字、行間 `--line-height-tight`、`margin: 0` | 同じ |
| 補足 | `--font-size-sm`（14px）、色は状態の文字色、行間 `--line-height-body`、`margin: var(--space-1) 0 0`（主文言との間 4px） | 同じ |

- 状態が変わると状態表示の高さは変わってよい（確認中は1行、エラー時は主文言と補足が折り返して数行になる。320px ではおよそ 50px 以上増える）。Sprint 0 では高さをそろえない
- 320px の時: 「SCB つながりマップ」（18px で約 180px）＋間隔 8px＋デモモード（約 90px）＋左右の余白 32px＝約 310px で1行に収まる
- 文字の拡大などで1行に収まらない時
  1. まずデモモードをタイトルの下の行に回す（`flex-wrap: wrap`）
  2. それでもタイトルが使える幅（320px で 288px、375px で 343px）に収まらない時は、**タイトル自体を折り返す**（例: 文字200%ではタイトルは 36px で約 360px になり、1行には収まらない）。`white-space: nowrap` は付けない。横スクロールや右端での切れを出さない
  - どちらの場合もヘッダーは `min-height` なので下へ伸び、本文に重ならない
- ページ全体: すべての要素を `box-sizing: border-box`（tokens.css に記載済み）。`body` の背景 `--color-bg`、文字 `--color-text`、`font-family: var(--font-family)`、`font-size: var(--font-size-md)`、`line-height: var(--line-height-body)`、外側の余白 0

### 4.1 カードと状態表示の構造

```
<main class="app-main">
  <section class="status-card" aria-labelledby="status-card-title">
    <h2 class="status-card__title" id="status-card-title">サーバーとの接続</h2>
    <div class="status" role="status" data-state="checking">   ← 常に置く。data-state は必須
      <svg class="status__icon" aria-hidden="true" focusable="false">…</svg>
      <div class="status__body">
        <p class="status__message">確認中…</p>                  ← 主文言（単独の要素）
        <p class="status__hint">しばらくしてから、…</p>          ← db-error / api-error の時だけ描画
      </div>
    </div>
  </section>
</main>
```

- 状態表示: `display: flex; align-items: center; gap: var(--space-3);`。アイコンは `flex: none` で `--icon-size-md` 四方。`.status__body` は `min-width: 0`（長い文言でも折り返して枠に収める）
- 色は `.status[data-state="checking"]` など、`data-state` のセレクタで文字・背景・左の線の3つを切り替える（§2 の表の組み合わせ）。状態ごとのクラス名は作らない
- 左の線は `border-left: var(--status-accent-width) solid <状態の -border>`
- 本文 `.app-main` の余白は §4 の表「本文の余白」。PC ではカードを `max-width: var(--content-max-width); margin-inline: auto;` で中央寄せ

## 5. ヘッダーの構造（Sprint 1 への発展を前提）

```
<header class="app-header">
  <div class="app-header__brand">        ← 左: タイトル＋デモモード（常に表示）
    <h1 class="app-header__title">SCB つながりマップ</h1>
    <span class="demo-badge">デモモード</span>
  </div>
  <div class="app-header__actions">      ← 右: Sprint 0 は空
    （Sprint 1: 通知ボタン〔申請の件数〕、ユーザー切替）
  </div>
</header>
```

- ヘッダー: `display: flex; align-items: center; justify-content: space-between; min-height: var(--header-height);`
- ブランド部: `display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); min-width: 0;`（右側に部品が増えても押し出されないように）
- タイトル: `margin: 0; overflow-wrap: anywhere;`。`white-space: nowrap` は付けない（文字の拡大時に折り返せるように。§4）
- 右側の操作部に置く予定のもの（Sprint 1 以降、PC のみ）
  - 通知ボタン: 44px 四方以上。読み上げ名は件数込み（例「申請 3件」）。押すと申請一覧のパネルを開く
  - ユーザー切替: 名前＋下向きの印のボタン、44px の高さ。デモ用に別のピアへ切り替える
- スマホでは右側の操作部を表示せず、通知は下タブ「申請」、ユーザー切替は下タブ「自分」に置く
- デモモードの表示は、ログイン後もすべての画面で出し続ける（パスワードなしの簡易ログインであることを常に示す。設計書 §3.6）
- Sprint 1 以降の接続状態の出し方は `README.md` の「Sprint 1 で決めること」を参照

## 6. developer への実装メモ
- `main.tsx` で `./styles/tokens.css` を最初に import する。画面の CSS では生の色コード・px を書かず、トークンを使う。例外は `@media (min-width: 1024px)` の 1024px だけ（CSS 変数は `@media` の条件に使えないため）
- すべての要素は `box-sizing: border-box`（tokens.css に記載済み）。`min-height` は余白を含んだ高さとして書く（§4）
- 状態は次の4つで持つ。`.status` の `data-state` には `kind` をそのまま入れる（必須）。色の切り替えは `[data-state=…]` のセレクタだけで行い、状態ごとのクラス名は作らない（§3、§4.1）

```ts
type ConnectionStatus =
  | { kind: 'checking' }
  | { kind: 'ok' }
  | { kind: 'db-error'; message: string }   // 画面に出す主文言（空にしない）
  | { kind: 'api-error'; message: string }; // 画面に出す主文言（空にしない）
```

- 主文言は状態を作る時に決め、描画では `message` をそのまま出す（描画側で固定文字列に置き換えない）
  - `DB_UNAVAILABLE` → `db-error`。`message` が空でなければ応答の `message`、空なら `データベースに接続できません`
  - `API_UNREACHABLE` → `api-error`。`APIに接続できません`
  - 上記以外の `code` の `ApiClientError` → `api-error`。`message` が空でなければ応答の `message`、空なら `APIに接続できません`
  - `ApiClientError` 以外の例外 → `api-error`。`APIに接続できません`
  - 「空」は `message.trim() === ''` で判定する
- health の呼び出しは `try/catch` で包み、`catch` はすべての例外を受ける（`ApiClientError` だけを受けて他を投げ直さない）。これで `res.json()` の `SyntaxError` でも「確認中…」のまま止まらない
- 補足の要素は `db-error` と `api-error` の時だけ描画する（確認中・接続OK では空の要素も置かない）
- `role="status"` の入れ物は状態に関係なく常に描画する（§3）
- アイコンは `aria-hidden="true"`、主文言は単独の要素（§1.1）
- `h1`・`h2`・`p` はブラウザ既定の余白を `margin: 0` で消し、間隔は §4 の表のトークンで付ける
- タイトルに `white-space: nowrap` を付けない（§4）
- 回転アイコンの `@media (prefers-reduced-motion: reduce) { animation: none; }` を必ず書く（§2.2）
- CSS のクラス名・変数名に、秘密保持契約の英字略語の3文字が続く英単語を使わない（CLAUDE.md「禁止・注意」）
