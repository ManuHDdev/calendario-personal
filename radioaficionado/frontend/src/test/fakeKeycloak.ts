// Stand-in for services/keycloak under `npm run dev:fake`. Role: localStorage.setItem('fakeRole', 'radioaficionado_invitado').
const role = localStorage.getItem('fakeRole') || 'admin';

export default {
  token: role,
  tokenParsed: { sub: role, realm_access: { roles: [role] } },
  onTokenExpired: undefined as undefined | (() => void),
  init: async () => true,
  updateToken: async () => true,
  login: async () => undefined,
  logout: async () => undefined,
};
