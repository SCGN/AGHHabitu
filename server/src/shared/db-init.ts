import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';
import { config } from '../config';

const LOCAL_DATABASE_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
/** Una base remota (la común de desarrollo del equipo) es compartida: no se puede "arreglar" con `db push`. */
export const isLocalDatabase = (url: string): boolean => LOCAL_DATABASE_HOSTS.has(new URL(url).hostname);

/** Las migraciones necesitan conexión directa: un agrupador (Neon `-pooler`, PgBouncer) no admite sus bloqueos de sesión. */
export function directMigrationUrl(rawUrl: string): string {
  const url = new URL(rawUrl);
  url.hostname = url.hostname.replace('-pooler', '');
  url.searchParams.delete('pgbouncer');
  return url.toString();
}

/** Un nodo en solo lectura (réplica de AGHFailover) no admite migraciones. */
async function acceptsWrites(url: string): Promise<boolean> {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  try {
    await client.connect();
    const { rows } = await client.query("SELECT current_setting('transaction_read_only') AS read_only");
    return rows[0]?.read_only === 'off';
  } finally {
    await client.end().catch(() => {});
  }
}

export class DatabaseInitService {
  private static getServerRoot(): string {
    const candidates = [
      process.cwd(),
      path.resolve(__dirname, '../../../'),
      path.resolve(__dirname, '../../'),
      path.resolve(__dirname, '../')
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(candidate, 'prisma', 'schema.prisma'))) {
        return candidate;
      }
    }
    return process.cwd();
  }

  public static async ensureDatabaseAndSchema(rawUrl: string = config.DATABASE_URL): Promise<void> {
    const url = new URL(rawUrl);
    const targetDbName = decodeURIComponent(url.pathname.replace(/^\//, ''));

    if (!targetDbName) {
      return;
    }

    // 1. Comprobar y crear la base de datos si no existe
    const maintenanceUrl = new URL(rawUrl);
    maintenanceUrl.pathname = '/postgres';

    const client = new Client({ connectionString: maintenanceUrl.toString(), connectionTimeoutMillis: 10_000 });
    try {
      await client.connect();
    } catch (err: any) {
      // Los PostgreSQL gestionados (p. ej. Render) no dan acceso a la base "postgres": la base ya existe y migrate deploy lo confirma.
      console.warn(`⚠️ Verificación de base de datos "${targetDbName}" omitida: ${err.message}`);
      await client.end().catch(() => {});
      return this.migrateSchema(rawUrl);
    }
    try {
      const checkRes = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [targetDbName]);
      if (checkRes.rowCount === 0) {
        // A-5: en producción una base inexistente es un error de configuración (p. ej. un nombre mal escrito),
        // no algo que deba "arreglarse" creando en silencio una base vacía.
        if (config.NODE_ENV === 'production') {
          throw new Error(`La base de datos "${targetDbName}" no existe. Créala antes de desplegar.`);
        }
        console.log(`⏳ La base de datos "${targetDbName}" no existe en PostgreSQL. Creándola...`);
        await client.query(`CREATE DATABASE "${targetDbName.replace(/"/g, '""')}"`);
        console.log(`✅ Base de datos "${targetDbName}" creada exitosamente.`);
      }
    } catch (err: any) {
      if (config.NODE_ENV === 'production') throw err;
      console.warn(`⚠️ Verificación de base de datos "${targetDbName}": ${err.message}`);
    } finally {
      await client.end().catch(() => {});
    }

    await this.migrateSchema(rawUrl);
  }

  private static async migrateSchema(rawUrl: string): Promise<void> {
    // 2. Sincronizar y actualizar tablas del esquema
    const serverRoot = this.getServerRoot();
    const prismaBin = path.join(serverRoot, 'node_modules', 'prisma', 'build', 'index.js');
    const cmd = fs.existsSync(prismaBin)
      ? `"${process.execPath}" "${prismaBin}"`
      : 'npx --yes prisma';

    const migrationUrl = directMigrationUrl(rawUrl);
    if (!(await acceptsWrites(migrationUrl).catch(() => true))) {
      console.warn('⚠️ La base de datos activa está en solo lectura: no se aplican migraciones en este arranque.');
      return;
    }

    try {
      console.log('⏳ Sincronizando migraciones de tablas con PostgreSQL...');
      execSync(`${cmd} migrate deploy`, {
        cwd: serverRoot,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DATABASE_URL: migrationUrl },
        timeout: 180000,
      });
      console.log('✅ Migraciones aplicadas correctamente.');
    } catch (err: any) {
      // `db push` puede descartar datos: solo con una base local de desarrollo; nunca en producción ni en la base común del equipo.
      if (config.NODE_ENV === 'production' || !isLocalDatabase(rawUrl)) {
        console.error(`❌ Error ejecutando migrate deploy: ${err.message}`);
        throw err;
      }
      console.warn(`⚠️ Error ejecutando migrate deploy: ${err.message}. Intentando sincronización directa con db push...`);
      try {
        execSync(`${cmd} db push --skip-generate`, {
          cwd: serverRoot,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, DATABASE_URL: migrationUrl },
          timeout: 180000,
        });
        console.log('✅ Tablas sincronizadas con prisma db push.');
      } catch (pushErr: any) {
        console.error(`❌ Error al sincronizar tablas: ${pushErr.message}`);
        throw pushErr;
      }
    }
  }
}

