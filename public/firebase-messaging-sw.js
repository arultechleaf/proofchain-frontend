/*
 * Shows push notifications from Firebase Cloud Messaging, also when no ProofChain tab is open.
 * The backend sends data-only messages (see backend push.service.ts), so this reads the push event
 * itself and needs neither the Firebase SDK nor any keys.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json().data || {}; } catch { /* not a message we sent */ }
  if (!data.title) return;

  let link = null;
  try { link = JSON.parse(data.body || '{}').link; } catch { /* opens the notifications page instead */ }

  event.waitUntil((async () => {
    await self.registration.showNotification(data.title, {
      body: data.message || '',
      icon: '/A_logo.svg',
      data: { link },
    });
    // open tabs refresh their bell straight away
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    tabs.forEach((tab) => tab.postMessage({ type: 'proofchain:push' }));
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.link) || '/notifications', self.location.origin);
  // only ever open our own pages
  const url = target.origin === self.location.origin ? target.href : `${self.location.origin}/notifications`;

  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const tab of tabs) {
      try {
        await tab.focus();
        await tab.navigate(url);
        return;
      } catch { /* this tab cannot be controlled; try the next one */ }
    }
    await self.clients.openWindow(url);
  })());
});
