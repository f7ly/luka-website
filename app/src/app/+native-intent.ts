// The address the app is opened with on the phone. None (its icon, an alert): it starts where it opens.
import { startBase } from '../lib/app-updates';
import { isBare } from '../lib/start';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try { return initial && isBare(path) ? startBase() : path; } catch { return path; }
}
