// Mirrors the backend: read = admin|manuales_admin|manuales_invitado, write = admin|manuales_admin.
// familia/invitado have no access: manuals are private and only reach outsiders through share links.
export const READ_ROLES = ['admin', 'manuales_admin', 'manuales_invitado'];
export const WRITE_ROLES = ['admin', 'manuales_admin'];

export function canRead(roles: string[]): boolean {
  return READ_ROLES.some((r) => roles.includes(r));
}

export function canWrite(roles: string[]): boolean {
  return WRITE_ROLES.some((r) => roles.includes(r));
}
