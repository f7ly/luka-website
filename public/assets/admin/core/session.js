/**
 * Who is signed in, and what they may do.
 * The Worker enforces every rule on each request; this only decides what to show.
 */
import { api } from './api.js';

let session = null;

export const getSession = () => session;
export const role = () => session?.role || 'owner';
export const isSignedIn = () => Boolean(session?.authenticated);

/** Roles allowed into each kind of work. Pages reference these by name. */
export const ROLES = {
  everyone: ['owner', 'admin', 'editor', 'analyst', 'support'],
  workspace: ['owner', 'admin', 'editor', 'analyst'],
  tickets: ['owner', 'admin', 'support', 'analyst'],
  managers: ['owner', 'admin'],
  owner: ['owner'],
};

export const can = (group) => ROLES[group].includes(role());
export const canEdit = () => role() !== 'analyst';
export const isOwner = () => role() === 'owner';

export async function refreshSession() {
  session = await api('/api/session', { background: true });
  return session;
}

/** Team members sign in with an email; the owner signs in with the name LuKa. */
export async function signIn(identity, password) {
  const team = identity.includes('@');
  await api(team ? '/api/team/login' : '/api/login', {
    method: 'POST',
    body: team ? { email: identity, password } : { username: identity, password },
  });
  return refreshSession();
}

export async function signOut() {
  try { await api('/api/logout', { method: 'POST' }); } catch { /* cookie is cleared server-side anyway */ }
  session = null;
}
