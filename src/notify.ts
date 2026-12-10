// Alerts for the team when a customer writes while the page is open: a short sound and, if allowed, a desktop notification.
import { lsGet, lsSet } from './util';

export interface NotifyPrefs { sound: boolean; desktop: boolean }
const KEY = 'pg-notify';
export const getNotifyPrefs = (): NotifyPrefs => ({ sound: true, desktop: false, ...lsGet<Partial<NotifyPrefs>>(KEY, {}) });
export const setNotifyPrefs = (p: NotifyPrefs) => lsSet(KEY, p);
export const desktopSupported = () => typeof Notification !== 'undefined';

let ctx: AudioContext | null = null;
/** Two soft notes. Browsers only allow sound after the person has used the page once; if blocked, nothing happens. */
export function ping() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    [[880, 0], [1175, 0.14]].forEach(([f, d]) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.18, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.3);
      o.connect(g).connect(ctx!.destination); o.start(t + d); o.stop(t + d + 0.32);
    });
  } catch { /* no audio available */ }
}

/** Ask the browser for permission. Resolves true only when desktop alerts will work. */
export async function allowDesktop(): Promise<boolean> {
  if (!desktopSupported()) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  return (await Notification.requestPermission()) === 'granted';
}

/** Tell the team about a new customer message, in the ways they chose. */
export function notifyNewMessage(who: string, snippet: string) {
  const p = getNotifyPrefs();
  if (p.sound) ping();
  if (p.desktop && desktopSupported() && Notification.permission === 'granted' && document.hidden) {
    try { new Notification('New message from ' + who, { body: snippet.slice(0, 120), tag: 'tt-message' }); } catch { /* some browsers only allow this from a service worker */ }
  }
}
