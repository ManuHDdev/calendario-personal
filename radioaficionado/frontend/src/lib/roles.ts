// Mirrors the backend. familia/invitado have no access.
const ROLES_USO = ['admin', 'radioaficionado_admin', 'radioaficionado_invitado'];
const ROLES_ADMIN = ['admin', 'radioaficionado_admin'];

export const puedeUsar = (roles: string[]) => ROLES_USO.some((r) => roles.includes(r));
export const puedeAdministrar = (roles: string[]) => ROLES_ADMIN.some((r) => roles.includes(r));
