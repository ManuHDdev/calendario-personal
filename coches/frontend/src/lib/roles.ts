// Mirrors the backend. familia/invitado have no access.
const READ_ROLES = ['admin', 'coches_admin', 'coches_invitado'];
const WRITE_ROLES = ['admin', 'coches_admin'];

export const canRead = (roles: string[]) => READ_ROLES.some((r) => roles.includes(r));
export const canWrite = (roles: string[]) => WRITE_ROLES.some((r) => roles.includes(r));
