import { useEffect, useState } from 'react';
import { fetchHealth } from './api/health';
import './App.css';
import { AppHeader } from './components/AppHeader';
import { StatusCard } from './components/StatusCard';
import { type ConnectionStatus, statusFromError } from './connection-status';

export default function App() {
  const [status, setStatus] = useState<ConnectionStatus>({ kind: 'checking' });

  useEffect(() => {
    // 画面を閉じた後（StrictMode の二重実行を含む）に古い結果で上書きしないための印
    let active = true;
    async function check() {
      try {
        await fetchHealth();
        if (active) setStatus({ kind: 'ok' });
      } catch (err) {
        // ApiClientError 以外（200 で本文が JSON でない時の SyntaxError など）も受け、「確認中…」で止めない
        if (active) setStatus(statusFromError(err));
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <AppHeader />
      <main className="app-main">
        <StatusCard status={status} />
      </main>
    </>
  );
}
