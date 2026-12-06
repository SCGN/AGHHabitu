export interface ClientHolder<T extends object> {
  current: T;
}

/**
 * Objeto con la misma forma que el cliente de `holder.current`, que siempre delega en el cliente vigente.
 * Permite cambiar de cliente (p. ej. al conmutar de base de datos) sin tocar a quienes ya lo importaron.
 */
export function swappableProxy<T extends object>(holder: ClientHolder<T>): T {
  return new Proxy({} as T, {
    get(_target, property) {
      const value = Reflect.get(holder.current, property);
      return typeof value === 'function' ? value.bind(holder.current) : value;
    },
    has: (_target, property) => Reflect.has(holder.current, property),
  });
}
