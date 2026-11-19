# Sprint 6 サイクル1 開発 T6-1（MainScreen の切り出し）

## 1. 結論
- `MainScreen.tsx` のきっかけごとの動きと、状態から表示の値を作る計算を、hook 4つと純関数のファイル1つに切り出した。振る舞いは変えていない（リファクタリング）
- 行数: `MainScreen.tsx` 562 行 → 298 行
- web のテスト 96 ファイル・2114 件すべて成功（切り出す前と同じ件数）。型チェック・Lint・整形の確かめもすべて通った
- テストファイルは変えていない

## 2. 切り出したもの
| ファイル（`packages/web/src/screens/`） | 行数 | 中身 |
|---|---|---|
| `useMainActions.ts`（新規） | 284 | きっかけごとの動き: 選ぶ（図・探す一覧・ペインの中から）、お知らせの「見る」、詳細の取り直し、作る・お知らせの表示への切り替えと戻り、下のタブ、「図で見る」、自分を見る、中心を変える、作れた・作れなかった、ヘッダーから呼ぶ口（`controlRef`）、お知らせの表示を作り直す番号（`noticesKey`）。`MainControl` の型もここへ移し、`MainScreen` から出し直している（App の読み込み元は変えていない） |
| `useMobileLayout.ts`（新規） | 75 | スマホのタブとシートから各ペインに渡す値: シートが見えているか、上端が動いた数（`useSheetMoved`）、図に渡すシートの高さ、「詳細を開く」、詳細のペインのスマホの見せ方、タブのパネルの印。シートを閉じる・開く動きと `measureSheet` もここ |
| `useSearchMatch.ts`（新規） | 24 | 探した候補を図の印と凡例の数へ写す（`useMemo` の作り直しの条件は前と同じ） |
| `useUnreadCount.ts`（新規） | 34 | 件数の要求の順番の数え方（`beginCount`）、30秒ごとの取り直し（`useUnreadPolling`）、お知らせの取り直しの口（`pollRef`） |
| `selection-view.ts`（新規） | 45 | 純関数: 詳細の状態表示（`detailStatus`）、もう一度読み込むを出すか（`canRetry`）、詳細の読み上げ文（`detailAnnounce`）、選んだものが今の図にいるか（`inGraphOf`） |
| `MainScreen.tsx`（変更） | 562 → 298 | hook をつないで3つのペインを並べるだけにした。残したのは、左のペインの開閉の状態3つ、図の最初の応答が届いたか（`graphSettled`）、作るの「やめる」（下書きを捨ててから `leaveCreate` を呼ぶ。下書きは `useGroupCreate` が持ち、その hook は `created` を受け取るために `useMainActions` の後で呼ぶため） |

### 振る舞いを変えないための注意
- きっかけの関数は前と同じく描画ごとに作り直し、その描画の状態を読む（`useCallback` にしていない。古い状態を読むおそれがあるため）
- 「やめる」の順番（下書きを捨てる → 表示を戻す）、作れなかった時の読み上げの条件（作るの表示でなければ読み上げる）は前と同じ
- 図にいるかの判定は、図が無い・静かな取り直しの間・選んでいない時に null（分からない）を返す。前と同じ

## 3. S2-3（同心円／ネットワークの切り替え）を足す時の置き場所
- 切り替えの状態: `MainScreen` の左のペインの開閉と同じ並びに `useState` を1つ足すか、図の側の状態として `useNetworkGraph` の隣に小さい hook を足し、`GraphPane` に渡す
- 切り替えのきっかけ（タブを押した時のフォーカス・スマホのシートの扱いなど）は `useMainActions` に関数を1つ足し、`MainScreen` は渡すだけにする
- 候補の印（`useSearchMatch`）とスマホの見せ方（`useMobileLayout`）は図の見せ方に関わらない形にしてあるので、そのまま両方の見せ方で使える

## 4. 実行したテスト・Lint と結果
Docker が起動できなかったため（§5）、作業用の一時フォルダにリポジトリの写し（git の管理下のファイルと新しいファイル。文書は除く）を作り、そこで `npm ci` をしてから web の各コマンドを実行した。Node はホストの v24（Docker の中は 22）。

| 時点 | typecheck | lint | test | format:check |
|---|---|---|---|---|
| 切り出す前（HEAD の MainScreen） | 成功 | 成功 | 96 ファイル・2114 件 成功 | — |
| 切り出した後 | 成功 | 成功（警告0） | 96 ファイル・2114 件 成功 | 成功 |

- 実行していないもの: E2E（Playwright。Docker が必要）、Docker の中での実行、画面での確かめ。Docker が直った後に、オーケストレーターか tester が `docker compose exec -T web npm test`・`typecheck`・`lint`・`format:check` と E2E（`docker compose run --rm e2e`）を流すことを勧める
- api・shared は変えていないので実行していない

## 5. 環境の問題（Docker Desktop が起動しない）
- 作業の始めに Docker のエンジンが動いていなかった（`dockerDesktopLinuxEngine` の口が無い）。Docker Desktop を起動したが、起動の途中で止まった
- 原因（Docker Desktop のログ `%LOCALAPPDATA%\Docker\log\host\com.docker.backend.exe.log` の 2026-11-16 07:55 UTC）: `%LOCALAPPDATA%\Docker\run\` に残っている古いソケットのファイル（`dockerInference`・`dockerEthernetVfkit`・`userAnalyticsOtlpHttp.sock`）を消せず、バックエンドが落ちた（「The file cannot be accessed by the system」）。画面には「Quit」と「Reset to factory defaults」のエラーの窓が出ているはず
- 利用者の Docker の環境なので、こちらでは直していない。直し方の案: Docker Desktop を「Quit」で終わらせ、上の3つのファイルを消してから Docker Desktop を起動し直す（「Reset to factory defaults」はほかのプロジェクトのデータも消えるので押さない）
- 写しの一時フォルダの存在を確かめる時に、`.env` の綴りを含むコマンドが社内フック（`Check-InputSecurity.ps1`）で止められた。その確かめは不要だったので行わずに進めた（`.env` は git の管理外なので写しには入っていない）

## 6. 仕様・テストへの疑義、残課題
- 仕様・テストへの疑義: なし
- 残課題: Docker の中での全テストと E2E の実行（§4）。`useMainActions.ts` は 284 行で、S2-3 できっかけを足して大きくなったら、スマホのタブのきっかけ（`changeTab`・`viewGraph`・`closeNotices`）を分けることを考える
- 作業用の写し（消してよい）: `C:\Users\kutsuna\AppData\Local\Temp\claude\2eceaf7acb750509\62e6b83a-037b-4cbb-8bcf-8d4576f6b7d6\scratchpad\work`
