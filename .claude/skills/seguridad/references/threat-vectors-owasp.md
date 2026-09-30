# Vectores de Ataque, OWASP y Defensa en Profundidad

Guía de auditoría y mitigación para los vectores de ataque más críticos.

---

## 1. Broken Access Control (Control de Acceso Roto) - OWASP A01 / API1:2023
- **IDOR / BOLA (Broken Object Level Authorization)**: Acceso a recursos ajenos modificando IDs en la URL/cuerpo.
  - *Regla*: Toda consulta/mutación debe validar propiedad o membresía en BD: `WHERE id = :id AND tenant_id = :current_user_tenant`.
- **BFLA (Broken Function Level Authorization)**: Endpoints administrativos accesibles sin rol adecuado.
  - *Regla*: Middleware de autorización declarativa a nivel de endpoint/ruta antes de ejecutar cualquier lógica de negocio.
- **Mass Assignment / Parameter Tampering**: El usuario envía campos como `is_admin: true` o `role: "superuser"`.
  - *Regla*: DTOs / Schemas estrictos de entrada con exclusión por defecto de campos sensibles.

---

## 2. Cryptographic Failures (Fallos Criptográficos) - OWASP A02
- **Almacenamiento de Contraseñas**:
  - *Prohibido*: MD5, SHA1, SHA256/SHA512 sin sal y sin coste computacional.
  - *Obligatorio*: Argon2id (preferido), bcrypt (factor de coste >= 12), o PBKDF2 (>= 600k iteraciones).
- **Cifrado en Reposo y Tránsito**:
  - *Cifrado*: AES-256-GCM o ChaCha20-Poly1305 (cifrado autenticado AEAD).
  - *IV / Nonce*: Nunca reutilizar un IV/nonce. Generar con CSPRNG (`crypto.randomBytes`, `os.urandom`, `SecureRandom`).
  - *Tránsito*: TLS 1.3 / 1.2 estricto con HSTS (`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`).
- **Timing Attacks**:
  - *Regla*: Comparaciones de tokens, hashes o firmas siempre con tiempo constante (`hash_equals`, `crypto.timingSafeEqual`, `hmac.compare_digest`).

---

## 3. Inyecciones (SQLi, NoSQLi, Command, LDAP, SSTI) - OWASP A03
- **SQL / NoSQL**: Parametrización estricta y consultas preparadas obligatorias. En NoSQL (MongoDB), rechazar objetos en queries donde se esperan tipos primitivos (`$ne`, `$gt`).
- **Command Injection**: Evitar invocar shells de sistema (`sh`, `bash`, `cmd.exe`). Invocar binarios directos con listas de argumentos.
- **SSTI / Template Injection**: Separar plantilla fija de datos dinámicos. Deshabilitar ejecución de código arbitrario en motores de plantillas.
- **Header Injection & CRLF**: Sanitizar saltos de línea `\r` y `\n` antes de insertar datos en cabeceras HTTP.

---

## 4. Insecure Design & Threat Modeling - OWASP A04
- **Principio de Mínimo Privilegio**: Cuentas de BD, servicios y contenedores deben correr con privilegios mínimos (nunca `root` ni `db_owner`).
- **Fail Secure (Fallo Seguro)**: En caso de error o excepción, el sistema debe denegar el acceso por defecto.
- **Rate Limiting & Anti-Bruteforce**: Límites de peticiones por IP, cuenta y endpoint crítico (login, reseteo de password, checkout).
- **Control de Concurrencia (TOCTOU & Race Conditions)**: Uso de transacciones de base de datos con aislamiento adecuado (`SERIALIZABLE` o locks optimistas/pesimistas) en operaciones financieras/stock.

---

## 5. Security Misconfiguration - OWASP A05
- **Cabeceras HTTP de Seguridad Obligatorias**:
  - `Content-Security-Policy: default-src 'self'; frame-ancestors 'none'; object-src 'none';`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: geolocation=(), camera=(), microphone=()`
- **CORS (Cross-Origin Resource Sharing)**:
  - *Prohibido*: `Access-Control-Allow-Origin: *` con `Access-Control-Allow-Credentials: true` o reflejar el origen del cliente ciegamente.
  - *Correcto*: Allowlist explícito de dominios de confianza.
- **Manejo de Errores**: Nunca exponer stack traces, versiones de software o información interna en respuestas HTTP o logs públicos.

---

## 6. Vulnerable & Outdated Components / Supply Chain - OWASP A06
- **Auditoría de Dependencias**:
  - Node: `npm audit` / `pnpm audit`
  - Python: `pip-audit` / `safety check`
  - Rust: `cargo audit`
  - Go: `govulncheck ./...`
  - Java/.NET: Dependabot, Snyk, Trivy.
- **Lockfiles & Integridad**: Comprobar hashes en lockfiles (`package-lock.json`, `poetry.lock`, `Cargo.lock`, `go.sum`). Prohibir resoluciones de versiones comodín abiertas en producción.

---

## 7. Identification & Authentication Failures - OWASP A07
- **JWT (JSON Web Tokens)**:
  - Validar explícitamente el algoritmo (`alg: RS256` / `ES256` o `HS256`). Rechazar tokens con `alg: "none"`.
  - Comprobar claims: `exp` (expiración corta), `iss` (emisor), `aud` (audiencia), `nbf`.
  - Secretos HS256 con al menos 256 bits de entropía aleatoria.
- **Sesiones & Cookies**:
  - Flags obligatorias: `HttpOnly`, `Secure`, `SameSite=Lax` (o `Strict`).
  - Regeneración de ID de sesión tras login (previene Session Fixation).
- **MFA / 2FA**: Obligatorio o recomendado en cuentas privilegiadas con protección contra bypass de paso secundario.

---

## 8. Software & Data Integrity Failures - OWASP A08
- **Firmas y Checksums**: Validar firmas digitales en binarios, plugins y actualizaciones.
- **CI/CD Pipelines**: Proteger secretos en pipelines, usar runners aislados y verificar que el código desplegado proviene de commits firmados.

---

## 9. Security Logging & Monitoring Failures - OWASP A09
- **Registro Seguro**:
  - Registrar eventos críticos: intentos fallidos de autenticación, cambios de privilegios, accesos denegados, operaciones administrativas.
  - *Prohibido en logs*: Contraseñas en texto claro, tokens JWT, CVV, tarjetas de crédito, claves privadas, PII sin anonimizar.
- **Resistencia a Log Injection**: Sanitizar caracteres de control `\n`, `\r` al escribir en archivos de log de texto plano.

---

## 10. Server-Side Request Forgery (SSRF) - OWASP A10
- **Validación de Destino**:
  - Bloquear resolución a rangos locales/privados: `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254` (metadata cloud), `::1`, `fc00::/7`.
  - Resolver DNS antes de la petición y validar la IP resultante (previene DNS Rebinding).
  - Deshabilitar redirecciones HTTP automáticas en peticiones a URLs de usuario.
