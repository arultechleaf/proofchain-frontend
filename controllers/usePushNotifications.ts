'use client';

import { useCallback, useEffect, useState } from 'react';
import { disablePush, enablePush, syncPush, type PushStatus } from '@/lib/push';

/** Push notification state for this browser, with a switch to turn it on or off. */
export function usePushNotifications(active: boolean) {
  const [status, setStatus] = useState<PushStatus>('unavailable');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    syncPush()
      .then((s) => { if (!cancelled) setStatus(s); })
      .catch(() => { if (!cancelled) setStatus('off'); });
    return () => { cancelled = true; };
  }, [active]);

  // a push arrived while a tab is open: refresh the bell and the notifications page
  useEffect(() => {
    if (!active || !('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'proofchain:push') window.dispatchEvent(new Event('notifications:changed'));
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [active]);

  const toggle = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    try {
      setStatus(await (status === 'on' ? disablePush() : enablePush()));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [status]);

  return { status, busy, failed, toggle };
}
