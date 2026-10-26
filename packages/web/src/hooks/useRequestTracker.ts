// 要求の番号を配り、最後に始めた要求の応答だけを反映するための道具（S1-3-26・S1-4-11）。
// 先に出した要求の応答が後から届いても、画面を古い内容で書き換えないために使う
import { useState } from 'react';

export type RequestTracker = {
  /** 新しい要求を始める。戻り値の関数は「その要求がまだ最新か」を返す */
  start: () => () => boolean;
  /** 出している要求をすべて古いものにする（画面を離れる時など） */
  cancel: () => void;
};

export function createRequestTracker(): RequestTracker {
  let latest = 0;
  return {
    start: () => {
      const mine = ++latest;
      return () => mine === latest;
    },
    cancel: () => {
      latest++;
    },
  };
}

/** 部品ごとに1つの tracker を持つ（描画のたびに作り直さない） */
export function useRequestTracker(): RequestTracker {
  const [tracker] = useState(createRequestTracker);
  return tracker;
}
