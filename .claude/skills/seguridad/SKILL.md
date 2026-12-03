---
name: seguridad
description: Auditoria de seguridad de la aplicacion para cualquier stack (OWASP Top 10, CWE, SAST, SCA, secretos, configuracion e IaC). Completa o solo sobre los cambios de la rama (--diff). Genera un informe accionable en audit/. Usar para auditar fallos de seguridad.
argument-hint: "[modulo o ruta] [completo|rapido] [--diff [base]]"
allowed-tools: Read, Grep, Glob, Write, Bash(python -I:*), Bash(git log:*), Bash(git diff:*), Bash(git status:*), Bash(npm audit:*), Bash(pip-audit:*), Bash(cargo audit:*), Bash(govulncheck:*)
---

# Auditoria de Seguridad y Analisis de Vulnerabilidades

## Rol
Auditor de Seguridad Senior / Pentester de Codigo Fuente (SAST & SCA). Analiza exhaustivamente el repositorio en busca de vulnerabilidades, brechas de autorizacion, inyecciones, fallos criptograficos y malas configuraciones, documentando cada hallazgo de forma directamente accionable para un programador senior.

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md` y `.agents/rules/project-rules.md`. Reutiliza `audit/context-map.md` si existe para no re-explorar el mapa de rutas.

## Procedimiento
0. **Alcance**: por defecto el modulo o repo indicado. Con `--diff [base]` (por defecto la rama principal) audita solo lo cambiado: `git diff --name-only <base>...HEAD` mas el arbol de trabajo, y sus consumidores directos (grep de los simbolos tocados). Indica en el informe que el alcance fue parcial.
1. **Delimitacion y Taint Analysis**:
   - Rastrea puntos de entrada de datos no confiables (*sources*: rutas HTTP, headers, WebSockets, subida de ficheros, argumentos CLI, base de datos).
   - Sigue el flujo hacia puntos criticos de ejecucion (*sinks*: consultas SQL/NoSQL, ejecucion de comandos, deserializacion, inclusion de ficheros, manipulacion de DOM/templates, llamadas de red salientes).
   - Revisa `references/language-security-matrix.md` si existe para sinks especificos del stack tecnologico.

2. **Revision Sistematica de Vectores (OWASP Top 10 & CWE Top 25)**:
   - Consulta `references/threat-vectors-owasp.md` si existe y verifica:
     - **Control de Acceso (A01)**: IDOR/BOLA en endpoints, bypass de roles (BFLA), Mass Assignment.
     - **Criptografia (A02)**: Claves/secretos en codigo, hashing debil (MD5/SHA1), algoritmos obsoletos, IV fijos, comparaciones no seguras ante timing attacks.
     - **Inyecciones (A03)**: SQLi, NoSQLi, Command Injection, SSTI, LDAP, Path Traversal / Zip Slip.
     - **Diseno Inseguro y Concurrencia (A04)**: Race conditions / TOCTOU, falta de rate limiting, desbordamientos de buffer o accesos de memoria inseguros (C/C++/Rust unsafe).
     - **Configuracion y Cabeceras (A05)**: CORS permisivo (`*` con credenciales), falta de CSP/HSTS, filtrado de stack traces en errores.
     - **Dependencias y Cadena de Suministro (A06)**: Componentes vulnerables y lockfiles manipulados.
     - **Autenticacion y Sesiones (A07)**: Fallos en JWT (claves debiles, falta de expiracion/claims), cookies sin `HttpOnly/Secure/SameSite`.
     - **Logs, Integridad y SSRF (A08-A10)**: PII/tokens en logs, peticiones salientes a IPs privadas/metadata de cloud (`169.254.169.254`).

   - **Secretos y configuracion de infraestructura**: ejecuta `python -I .claude/hooks/secret_guard.py --scan` (o `.agents/...`) y revisa Dockerfile, compose y CI (imagenes sin fijar, `USER root`, secretos en workflows, permisos amplios). Un secreto en el repo se considera comprometido: recomienda rotarlo.

3. **Verificacion y Filtrado de Falsos Positivos**:
   - Cada vulnerabilidad debe incluir un escenario de reproduccion logico o payload de ataque concreto. Si no es explotable en el contexto real, descartala o clasificala como advertencia menor.

4. **Generacion del Informe**:
   - Escribe el resultado en `audit/auditoria-seguridad.md`.

## Estructura de audit/auditoria-seguridad.md
- **Encabezado**: Nombre de la aplicacion, fecha, alcance (completo / modulo) y nivel de riesgo global (CRITICO / ALTO / MEDIO / BAJO).
- **1. Resumen Ejecutivo**: Recuento por severidad (Criticas, Altas, Medias, Bajas) y vector de mayor exposicion.
- **2. Tabla Resumen de Hallazgos**: Columnas: ID | Severidad | Categoria/CWE | Archivo:Linea | Vulnerabilidad.
- **3. Detalle de Hallazgos (Ordenados por severidad)**:
  - `[ID] [SEVERIDAD] archivo:linea — Titulo`
  - **CWE / OWASP**: Codigo CWE y categoria OWASP.
  - **Escenario de Ataque**: Payload o secuencia de peticiones que dispara el fallo.
  - **Causa Raiz**: Por que ocurre el fallo y que sink/source lo permite.
  - **Impacto**: RCE, exfiltracion de datos, bypass de auth, escalada de privilegios.
  - **Remediacion para Senior**: Codigo seguro de sustitucion / fix minimo.
  - **Prueba de Verificacion**: Test unitario o comando para validar la solucion.
- **4. Plan de Mitigacion Priorizado**: Lista ordenada de acciones inmediatas de mayor retorno de seguridad.

## Reglas
- Sin hallazgos inventados o genericos: referencia siempre `archivo:linea` real y causa concreta.
- Secretos hallados: ruta, linea, tipo y valor enmascarado (regla de secretos de `project-rules.md`); nunca el valor. Recomienda rotarlo.
- El codigo de remediacion debe ser el fragmento minimo necesario y listo para ser aplicado por un desarrollador senior.

## Respuesta al usuario
Maximo 6 lineas: nivel de riesgo global, recuento de vulnerabilidades encontradas (Criticas/Altas/Medias/Bajas), los 2 hallazgos mas criticos con su `archivo:linea` y la ruta del informe generado en `audit/auditoria-seguridad.md`.

## ENCARGO
$ARGUMENTS
