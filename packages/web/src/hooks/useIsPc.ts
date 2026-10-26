// PC の配置（幅 1024px 以上）かどうか。値は tokens.css のブレークポイントと一致させる
import { useSyncExternalStore } from 'react';

const PC_QUERY = '(min-width: 1024px)';

function mediaQuery(): MediaQueryList | null {
  // jsdom など matchMedia の無い環境では PC とみなす（文言の出し分けだけに使うため、どちらでも壊れない）
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(PC_QUERY) : null;
}

function subscribe(onChange: () => void): () => void {
  const mq = mediaQuery();
  mq?.addEventListener('change', onChange);
  return () => mq?.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return mediaQuery()?.matches ?? true;
}

export function useIsPc(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
