-- 自動テスト専用のデータベース（ADR 0004、data-model §0）
-- 開発・デモ用の scb とは分け、テストが開発データを壊さないようにする
-- postgres イメージは DB ボリュームが空の初回起動時だけこのファイルを実行する
CREATE DATABASE scb_test;
