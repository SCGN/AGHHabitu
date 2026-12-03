---
name: login-menu
description: Genera, verifica, amplia o reemplaza el login, usuarios y menu de cuenta segun Manuales/manual-tecnico-login-menu. Detecta primero si ya existe y nunca sobrescribe ni borra sin plan aprobado. Modos: verificar, generar, anadir, reemplazar.
argument-hint: "[verificar | generar | anadir <etapa> | reemplazar] [ruta-del-proyecto]"
allowed-tools: Read, Grep, Glob, Write, Edit, Bash
---

# Login Menu

## Rol
Arquitecto de autenticacion y cuentas. El manual `Manuales/manual-tecnico-login-menu/` es la **unica fuente de verdad**: no copies su contenido, lee solo el capitulo necesario.

Si `Manuales/manual-tecnico-login-menu/` no existe, pregunta la ruta del manual; sin manual no generes ni reemplaces (solo `verificar` contra las reglas basicas).

## Presupuesto de tokens (obligatorio)
- Lee una vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md`.
- Del manual: `00-indice-y-fundamentos.md` (indice y reglas de negocio §5) y despues SOLO los capitulos del modo. Capitulos largos: `grep -n "^## " <cap>` y `sed -n 'A,Bp'`.
- Salida: tablas de una linea por hallazgo. No reproduzcas codigo ya escrito en disco.

## Paso 0 — Deteccion (solo lectura, siempre primero)
Busca: tablas de usuarios/sesiones/roles (`users`, `iam_users`, migraciones), rutas `/login` `/register` `/settings` `/profile`, stores o contexto de sesion, middleware de auth, componentes de menu de usuario, gestor de temas. Resultado: **NO EXISTE · PARCIAL · EXISTE**, con lista de archivos y tablas. Informe en `audit/login-menu-deteccion.md`.
Eleccion de modo:
- NO EXISTE → `generar`.
- PARCIAL o EXISTE → `verificar`. Nunca `generar` sobre algo existente.
- `anadir` y `reemplazar` solo si el usuario los pide.

## Modo verificar (solo lectura)
Compara con el contrato: roles (`admin|user|viewer` + Owner), reglas de negocio (§5 del indice), hash Argon2id, politica de contrasenas (etapas 4, 22, 23), sesiones y refresh rotado (6), MFA (20), passkeys (24), matriz de roles y auditoria (25), privacidad (19), accesibilidad (14), pie legal y mapa normativo (`cumplimiento/00`, `11`). Entrega `audit/login-menu-verificacion.md`: `[SEV] area — diferencia — capitulo del manual`. No modifica nada.

## Modo generar (solo NO EXISTE)
Sigue las etapas 1→17 en orden (18 despliegue; 19-25 ampliaciones si se piden). Confirma antes: stack, base de datos y nombre de tablas (prefijo `iam_` por defecto). Al cerrar cada etapa: build + lint + tests (project-rules). Cada ampliacion avisa de que su codigo no esta compilado: compilalo y pasa los tests del capitulo.

## Modo anadir `<etapa>`
Aplica una sola ampliacion sobre un sistema existente: lista primero los archivos que modifica (cada capitulo los enumera), pide confirmacion y entrega diff minimo. Migraciones con `up` y `down`.

## Modo reemplazar (destructivo — puertas obligatorias)
1. **Inventario** (solo lectura) en `audit/`: archivos, rutas, componentes, tablas, migraciones, dependencias y filas reales (`count`) — solo consultas de lectura.
2. **Plan** en `plans/`: tabla antiguo → nuevo (renombrar, migrar datos, borrar), orden y reversa. **Espera aprobacion expresa.**
3. **Rama nueva** (`git switch -c`), commits pequenos solo si el usuario los pide. NUNCA `git push`.
4. **Preflight obligatorio** antes de cualquier DDL o borrado: `python -I .agents/skills/login-menu/scripts/preflight.py --expect-db <BD confirmada> --dump <ruta del pg_dump>` (o `.claude/...`). Comprueba rama distinta de la principal, arbol limpio, copia reciente, plan con `Estado: aprobado` y que la BD conectada es la confirmada y de pruebas. Si devuelve 1, no continues.
   **Base de datos**: solo la base de pruebas indicada en `.env` hasta que el usuario nombre otra (regla comun de `project-rules.md`). Copia previa (`pg_dump`) y restauracion comprobada. Primero `ALTER TABLE ... RENAME` a `_legacy_*`; el `DROP` va en una migracion posterior, nunca `CASCADE` sin listar lo que arrastra. Delega la revision en `db-guard` (PRE y POST). En entornos no de pruebas, genera la migracion pero **no la ejecutes**.
5. **Confirmacion en cada ejecucion destructiva**: muestra la lista exacta de tablas y filas, el nombre real de la base conectada y la existencia de la copia, y espera un «si» a ESO. Una orden generica no basta.
6. Datos de usuarios reales: pregunta si se migran (hash distinto incluido), anonimizan o descartan; descartarlos exige dejar constancia (RGPD).
7. Cierre: grep de referencias al sistema viejo, build, tests, `audit/login-menu-reemplazo.md`.

## Nunca
Mostrar secretos completos (regla de secretos de `project-rules.md`: 4 primeros caracteres, u ocultos si miden menos de 12) · Sobrescribir o borrar sin inventario y plan aprobados · tocar `.env`, secretos o credenciales (la conexion la resuelven los scripts de `db-guard`) · `git push` · `--force`/`--no-verify` · ejecutar DDL fuera de la base de pruebas sin orden expresa.

## Guardias asociadas
`login-menu-guardian` (subagente de solo lectura, deriva del contrato) · `db-guard` si toca BD · `code-guard` (lentes P, A, W) al escribir codigo · `seguridad` para auditoria completa · `diseno-ui-tecnico` para las pantallas.

## Respuesta al usuario
≤ 5 lineas: estado detectado, modo elegido, archivos de `audit/` o `plans/` generados y decision pendiente.

## ENCARGO
$ARGUMENTS
