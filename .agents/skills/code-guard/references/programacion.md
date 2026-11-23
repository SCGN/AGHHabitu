# Lente P — Programacion segura, calidad y trazabilidad

Severidad: BLOQUEA / AVISA / NOTA. Solo los bloques que la iteracion toca. Privacidad, accesibilidad y sectorial: privacidad.md, ccesibilidad.md, sectorial.md (se cargan por disparador).

## P1. Seguridad de aplicaciones (OWASP Top 10 / ASVS)
- BLOQUEA: entrada externa sin validar en la frontera (tipo, longitud, rango, formato, lista blanca); concatenacion en SQL/NoSQL/shell/LDAP/rutas/plantillas (inyeccion) -> parametrizar; deserializacion insegura; SSRF (URLs del usuario sin lista blanca); path traversal; subida de ficheros sin validar tipo/tamaño/nombre y sin almacenar fuera del webroot.
- BLOQUEA: secretos, claves, tokens o cadenas de conexion en codigo, repositorio, logs o imagenes; credenciales por defecto. Origen: gestor de secretos (Infisical, Key Vault, variables de entorno); `.env` fuera de git.
- BLOQUEA: autorizacion decidida en el cliente; endpoint sin comprobar identidad + permiso + pertenencia del recurso (IDOR); falta de aislamiento por tenant/organizacion. El servidor decide y falla cerrado.
- BLOQUEA: criptografia propia o algoritmos rotos (MD5/SHA1 para seguridad, ECB, RC4); contrasenas sin hash adaptativo (argon2id/bcrypt/scrypt); comparaciones no constantes de tokens; `Math.random`/`rand` para tokens.
- AVISA: sesiones/JWT sin expiracion corta, rotacion y revocacion; cookies sin `HttpOnly`, `Secure`, `SameSite`; CORS con `*` y credenciales; falta de cabeceras (CSP, HSTS, X-Content-Type-Options, Referrer-Policy, frame-ancestors); CSRF sin proteccion en cookies de sesion; sin rate limiting ni bloqueo progresivo en login/recuperacion/APIs costosas.
- AVISA: errores que filtran trazas, rutas o SQL al cliente; logs con datos personales, tokens o contrasenas; sin log de eventos de seguridad (login, fallo authz, cambio de permisos) con correlacion e integridad.
- AVISA: dependencias nuevas sin revisar mantenimiento/licencia/CVE; versiones sin fijar; sin lockfile; `latest`. Preferir lo ya presente en el repo. SBOM y firma de artefactos en proyectos distribuidos.
- AVISA: IA/LLM en el producto: validar y acotar salidas, no ejecutar salidas como codigo, aislar prompts de datos no confiables, no enviar datos personales a terceros sin base y contrato (ver P3).

## P2. Calidad de codigo
- BLOQUEA: tests ausentes para lo nuevo (casos felices, limite y abuso); bug corregido sin test que lo reproduzca.
- AVISA: funciones largas o con varias responsabilidades; excepciones tragadas; `catch` generico sin contexto; null/undefined no tratados; estado mutable compartido; concurrencia sin sincronizacion; recursos (conexiones, streams, handles) sin cierre; I/O bloqueante en hilo de UI/peticion.
- AVISA: duplicacion con helpers existentes; numeros/cadenas magicas; configuracion embebida; zonas horarias y locales ignorados (usar UTC en almacenamiento, `Intl`/cultura explicita en presentacion); textos sin i18n si el proyecto ya internacionaliza.
- NOTA: complejidad ciclomatica alta, deuda detectada fuera de alcance.

## P6. Trazabilidad y auditoria
- AVISA: operaciones sensibles (permisos, datos personales, finanzas, borrado) sin registro de auditoria inmutable con quien/que/cuando/desde donde; reloj no sincronizado; logs sin identificador de correlacion.
- NOTA: retencion de logs alineada con P3 (minimizacion) y con la obligacion sectorial.
