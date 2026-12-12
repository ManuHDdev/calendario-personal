/**
 * Secrets of the gifts THIS browser reserved, per share link. Releasing a reservation needs its secret, so a
 * reservation is tied to the browser that made it (the page says so). localStorage may be unavailable
 * (private mode, quota): then reservations still work, they just cannot be released from here later.
 */
const keyFor = (token: string) => `manuales.claims.${token}`;

export function loadSecrets(token: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(keyFor(token));
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  } catch {
    return {};
  }
}

function save(token: string, secrets: Record<string, string>): void {
  try {
    if (Object.keys(secrets).length === 0) window.localStorage.removeItem(keyFor(token));
    else window.localStorage.setItem(keyFor(token), JSON.stringify(secrets));
  } catch {
    /* storage unavailable: nothing to persist */
  }
}

export function storeSecret(token: string, itemId: string, secret: string): Record<string, string> {
  const next = { ...loadSecrets(token), [itemId]: secret };
  save(token, next);
  return next;
}

export function forgetSecret(token: string, itemId: string): Record<string, string> {
  const next = loadSecrets(token);
  delete next[itemId];
  save(token, next);
  return next;
}

/**
 * Drops secrets of items that are no longer reserved (wiped by the owner, item removed), so a stale secret
 * does not later mark someone else's new reservation of the same item as ours. Runs on every state refresh;
 * in the window before one, a release with a stale secret is refused (403) and the secret is forgotten.
 */
export function pruneSecrets(token: string, claims: Record<string, true>): Record<string, string> {
  const current = loadSecrets(token);
  const next = Object.fromEntries(Object.entries(current).filter(([id]) => claims[id] === true));
  if (Object.keys(next).length !== Object.keys(current).length) save(token, next);
  return next;
}
