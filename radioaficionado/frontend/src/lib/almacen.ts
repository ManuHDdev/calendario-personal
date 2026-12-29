// localStorage can be blocked or full: losing marks or drafts must never break a test.
export function leer<T>(clave: string, porDefecto: T): T {
  try {
    const v = localStorage.getItem(clave);
    return v === null ? porDefecto : (JSON.parse(v) as T);
  } catch {
    return porDefecto;
  }
}
export function guardar(clave: string, valor: unknown): void {
  try {
    localStorage.setItem(clave, JSON.stringify(valor));
  } catch {
    /* ignored */
  }
}
export function borrar(clave: string): void {
  try {
    localStorage.removeItem(clave);
  } catch {
    /* ignored */
  }
}
