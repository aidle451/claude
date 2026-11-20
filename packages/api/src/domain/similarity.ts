// 似ている度（強さ）＝ 2つのインターフェース集合の Jaccard 係数（docs/design/network.md §1・§10）。
// 関数の正本は @scb/shared（web のネットワーク表示の配置と同じ関数を使うため。ADR 0013 の決定 1）。
// api の呼び出し元と単体テストはこのファイルから読むので、ここで書き出し直す
export { similarity } from '@scb/shared';
