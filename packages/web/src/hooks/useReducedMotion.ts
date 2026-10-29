// 動きを減らす設定（prefers-reduced-motion）を読む（graph-style.md §11.3）。
// Cytoscape.js は CSS の @media を読めないので、図の動きはアプリがこの値で決める。設定が変わったら描き直す
import { useSyncExternalStore } from 'react';
import { prefersReducedMotion } from '../graph/focus';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia(QUERY);
  // 古い形（addListener だけ）の環境もあるので、あるほうで見張る
  if (typeof mq.addEventListener === 'function') {
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }
  return () => {};
}

function getSnapshot(): boolean {
  return typeof window === 'undefined' ? true : prefersReducedMotion(window);
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
