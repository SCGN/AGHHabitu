export interface ClientHolder<T extends object> {
  current: T;
}

/**
 * Objeto con la misma forma que el cliente de `holder.current`, que siempre delega en el cliente vigente.
 * Permite cambiar de cliente (p. ej. al conmutar de base de datos o aplicar otros ajustes de conexión) sin tocar a quienes ya lo importaron.
 * También reenvía la introspección y la escritura de propiedades, para que sustituir un método (pruebas) afecte al cliente vigente.
 */
export function swappableProxy<T extends object>(holder: ClientHolder<T>): T {
  return new Proxy({} as T, {
    get(_target, property) {
      const value = Reflect.get(holder.current, property);
      return typeof value === 'function' ? value.bind(holder.current) : value;
    },
    has: (_target, property) => Reflect.has(holder.current, property),
    set: (_target, property, value) => Reflect.set(holder.current, property, value),
    defineProperty: (_target, property, descriptor) => Reflect.defineProperty(holder.current, property, descriptor),
    deleteProperty: (_target, property) => Reflect.deleteProperty(holder.current, property),
    getPrototypeOf: () => Reflect.getPrototypeOf(holder.current),
    ownKeys: () => Reflect.ownKeys(holder.current).filter((key) => Reflect.getOwnPropertyDescriptor(holder.current, key)?.configurable !== false),
    getOwnPropertyDescriptor(_target, property) {
      const descriptor = Reflect.getOwnPropertyDescriptor(holder.current, property);
      return descriptor && { ...descriptor, configurable: true };
    },
  });
}
