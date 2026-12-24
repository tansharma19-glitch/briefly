// Google sign-in and one private record per person, using Firebase's web addresses directly.
import { config } from './config.js';

const KEY = 'briefly.account', PENDING = 'briefly.signin';
const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)), del: k => localStorage.removeItem(k) };
export const enabled = !!(config.apiKey && config.projectId && config.clientId);
export let account = enabled ? store.get(KEY) : null;
export const expired = () => !!account && !account.refresh;

const home = () => new URL('./', location.href).href.split(/[?#]/)[0];
const random = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

async function call(url, options) {
  const r = await fetch(url, options);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error?.message ?? body.error ?? `HTTP ${r.status}`), { status: r.status, code: body.error?.status });
  return body;
}

// A full-page trip to Google rather than a pop-up: pop-ups are unreliable in iPhone Home Screen apps.
export async function signIn() {
  const state = random(), nonce = random();
  store.set(PENDING, { state, nonce });
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: config.clientId, redirect_uri: home(), response_type: 'id_token', scope: 'openid email profile',
    state, nonce: await sha256(nonce), prompt: 'select_account'
  });
}

// Runs on every load; does something only when Google has just sent the person back.
export async function finishSignIn() {
  if (!enabled || !/[#&](id_token|error)=/.test(location.hash)) return null;
  const back = new URLSearchParams(location.hash.slice(1)), pending = store.get(PENDING);
  history.replaceState(null, '', home());
  store.del(PENDING);
  if (back.get('error')) return back.get('error') === 'access_denied' ? 'cancelled' : 'failed';
  if (!pending || back.get('state') !== pending.state) return 'failed';
  try {
    const u = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${config.apiKey}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ postBody: new URLSearchParams({ id_token: back.get('id_token'), providerId: 'google.com', nonce: pending.nonce }).toString(), requestUri: home(), returnSecureToken: true })
    });
    account = { uid: u.localId, email: u.email, refresh: u.refreshToken };
    store.set(KEY, account);
    token = { id: u.idToken, until: Date.now() + (u.expiresIn - 120) * 1000 };
    return 'ok';
  } catch (e) { console.error('Sign-in failed:', e.message); return 'failed'; }
}

let token;
async function idToken() {
  if (token && token.until > Date.now()) return token.id;
  if (!account?.refresh) throw new Error('signed out');
  try {
    const t = await call(`https://securetoken.googleapis.com/v1/token?key=${config.apiKey}`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: account.refresh }) });
    account = { ...account, refresh: t.refresh_token };
    store.set(KEY, account);
    token = { id: t.id_token, until: Date.now() + (t.expires_in - 120) * 1000 };
    return token.id;
  } catch (e) {
    // Google no longer accepts this sign-in. What is saved here stays until they sign in again.
    if (e.status === 400 && /TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(e.message)) { account = { ...account, refresh: null }; store.set(KEY, account); }
    throw e;
  }
}

const path = () => `projects/${config.projectId}/databases/(default)/documents/users/${account.uid}`;
const record = () => `https://firestore.googleapis.com/v1/${path()}`;
const auth = async () => ({ authorization: `Bearer ${await idToken()}` });

export async function pull() {
  try {
    const d = await call(record(), { headers: await auth(), cache: 'no-store' });
    return { state: JSON.parse(d.fields.state.stringValue), version: d.updateTime };
  } catch (e) { if (e.status === 404) return null; throw e; }
}
// Returns false when another device saved first, so the caller can merge again.
export async function push(state, version) {
  const write = { update: { name: path(), fields: { state: { stringValue: JSON.stringify(state) } } }, currentDocument: version ? { updateTime: version } : { exists: false } };
  try {
    await call(`https://firestore.googleapis.com/v1/projects/${config.projectId}/databases/(default)/documents:commit`, { method: 'POST', headers: { ...await auth(), 'content-type': 'application/json' }, body: JSON.stringify({ writes: [write] }) });
    return true;
  } catch (e) { if (['FAILED_PRECONDITION', 'ALREADY_EXISTS', 'ABORTED'].includes(e.code)) return false; throw e; }
}
export async function erase() {
  await call(record(), { method: 'DELETE', headers: await auth() });
  // Google may insist on a fresh sign-in before removing the login itself; the saved data is already gone.
  await call(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${config.apiKey}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: await idToken() }) }).catch(() => {});
}
export function signOut() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(`briefly.u.${account.uid}.`)) localStorage.removeItem(k);
  store.del(KEY);
  account = null;
}
