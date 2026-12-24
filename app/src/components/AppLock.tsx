// Lock with Face ID: when it's on, LuKaMusic asks for Face ID (or the passcode) on opening and
// after being away for a minute. Music keeps playing behind the lock.
import AsyncStorage from '../lib/storage';
import { useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';
import { canLock, unlock } from '../../modules/luka-device';
import { useSettings } from '../lib/settings';
import { GlassText, Icon, T } from './ui';

const KEY = 'luka.appLock';
let lockOn = false;
const listeners = new Set<(on: boolean) => void>();
AsyncStorage.getItem(KEY).then((v) => { lockOn = v === '1'; listeners.forEach((l) => l(lockOn)); }).catch(() => {});

/** Whether the lock covers the app right now. */
let covered = false;
export const appLocked = () => covered;
export const lockAvailable = () => canLock();
export function useAppLockSetting(): [boolean, (on: boolean) => Promise<void>] {
  const [on, setOn] = useState(lockOn);
  useEffect(() => { listeners.add(setOn); return () => { listeners.delete(setOn); }; }, []);
  return [on, async (next: boolean) => {
    // Turning it on asks once, so it can't lock out someone whose Face ID doesn't work; turning it off, so only you can.
    if (!(await unlock('LuKaMusic'))) return;
    lockOn = next;
    listeners.forEach((l) => l(next));
    AsyncStorage.setItem(KEY, next ? '1' : '0').catch(() => {});
  }];
}

export function AppLock() {
  const { t, colors } = useSettings();
  const [locked, setLocked] = useState(false);
  useEffect(() => { covered = locked; }, [locked]);
  // When the app really went away (to the home screen or another app), and whether Face ID is being
  // asked right now. The Face ID sheet, Control Center and notifications only make the app inactive
  // for a moment: those never lock it again.
  const leftAt = useRef(0);
  const asking = useRef(false);
  const ask = async () => {
    if (asking.current) return;
    asking.current = true;
    try { if (await unlock(t('unlock'))) setLocked(false); }
    finally { setTimeout(() => { asking.current = false; }, 600); }
  };
  useEffect(() => {
    const check = (on: boolean) => { if (on && canLock()) { setLocked(true); ask(); } };
    AsyncStorage.getItem(KEY).then((v) => check(v === '1')).catch(() => {});
    const sub = AppState.addEventListener('change', (state) => {
      if (asking.current) return;
      if (state === 'background') { leftAt.current = Date.now(); return; }
      if (state !== 'active') return;
      const away = leftAt.current ? Date.now() - leftAt.current : 0;
      leftAt.current = 0;
      if (lockOn && away > 60000) check(true);
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!locked) return null;
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: 18, zIndex: 1000 }}>
      <Icon name="lock-closed" size={46} />
      <T weight="bold" size={20}>LuKaMusic</T>
      <GlassText label={t('unlock')} onPress={ask} />
    </View>
  );
}
