import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';

const KEY = 'carhub_lock';
/** Someone who only answers a call or sends a WhatsApp does not open the lock again. */
const AWAY_MS = 60_000;

/** The lock of the app: face, fingerprint or the code of the phone. Off until the person turns it on. */
export function useLock(title: string) {
  // null = still looking, so nothing of the page shows for a moment.
  const [on, setOn] = useState<boolean | null>(null);
  const [can, setCan] = useState(false);
  const [shut, setShut] = useState(true);
  const left = useRef<number | null>(null);
  const asking = useRef(false);

  useEffect(() => {
    void (async () => {
      const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE);
      const able = level !== LocalAuthentication.SecurityLevel.NONE;
      const want = (await SecureStore.getItemAsync(KEY).catch(() => null)) === '1';
      setCan(able);
      // A phone whose own code was taken away has nothing to check any more.
      setOn(want && able);
      setShut(want && able);
    })();
  }, []);

  const ask = useCallback(async () => {
    if (asking.current) return false;
    asking.current = true;
    try {
      return (await LocalAuthentication.authenticateAsync({ promptMessage: title })).success;
    } catch {
      return false;
    } finally {
      asking.current = false;
    }
  }, [title]);

  const open = useCallback(async () => {
    if (await ask()) setShut(false);
  }, [ask]);

  /** Turning it on or off also asks, so another person cannot do it. */
  const change = useCallback(async (want: boolean) => {
    if (!(await ask())) return;
    if (want) await SecureStore.setItemAsync(KEY, '1');
    else await SecureStore.deleteItemAsync(KEY);
    setOn(want);
  }, [ask]);

  useEffect(() => {
    if (!on) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') left.current ??= Date.now();
      if (state === 'active') {
        if (left.current && Date.now() - left.current > AWAY_MS) setShut(true);
        left.current = null;
      }
    });
    return () => sub.remove();
  }, [on]);

  useEffect(() => {
    if (on && shut) void open();
  }, [on, shut, open]);

  return { ready: on !== null, can, on: on === true, shut: on === true && shut, open, change };
}
