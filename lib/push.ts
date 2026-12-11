import type { Messaging } from 'firebase/messaging';
import { notificationsApi } from './api';

/** Public web-app settings from Firebase console. They are not secret; the private key stays on the backend. */
const CONFIG = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

/** The token registered for the signed-in user, so it can be removed at sign-out. */
const TOKEN_KEY = 'pushToken';
/** Set when the user turned push off here; otherwise it comes back on at the next sign-in. */
const OFF_KEY = 'pushOff';

/** unavailable: not set up, or this browser cannot do it. blocked: refused in the browser's own settings. */
export type PushStatus = 'unavailable' | 'blocked' | 'off' | 'on';

const configured = () => !!VAPID_KEY && Object.values(CONFIG).every(Boolean);

async function loadMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined' || !configured()) return null;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return null;
  // loaded on demand, so pages do not carry the Firebase SDK when push is not used
  const [{ getApps, initializeApp }, { getMessaging, isSupported }] = await Promise.all([
    import('firebase/app'), import('firebase/messaging'),
  ]);
  if (!(await isSupported())) return null;
  return getMessaging(getApps()[0] ?? initializeApp(CONFIG));
}

async function register(messaging: Messaging): Promise<void> {
  const { getToken } = await import('firebase/messaging');
  await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  const serviceWorkerRegistration = await navigator.serviceWorker.ready;
  const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration });
  await notificationsApi.registerDevice(token);
  localStorage.setItem(TOKEN_KEY, token);
}

/** Current state. When permission was already given, this also registers the browser for the signed-in user. */
export async function syncPush(): Promise<PushStatus> {
  const messaging = await loadMessaging();
  if (!messaging) return 'unavailable';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted' || localStorage.getItem(OFF_KEY)) return 'off';
  await register(messaging);
  return 'on';
}

/** Ask for permission and turn push on. Call it from a click: browsers ignore the question otherwise. */
export async function enablePush(): Promise<PushStatus> {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'blocked';
  if (permission !== 'granted') return 'off';
  localStorage.removeItem(OFF_KEY);
  return syncPush();
}

/** Remove this browser from the signed-in user. Used at sign-out, so the next person does not get their messages. */
export async function releasePush(): Promise<void> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await notificationsApi.unregisterDevice(token);
  localStorage.removeItem(TOKEN_KEY);
}

export async function disablePush(): Promise<PushStatus> {
  await releasePush();
  localStorage.setItem(OFF_KEY, '1');
  return 'off';
}
