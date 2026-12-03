---
name: code-guard
description: Guardia de calidad del codigo durante la implementacion, con coste minimo de tokens. Aplica solo las lentes necesarias - programacion segura y cumplimiento, arquitectura, web responsive y escritorio - y bloquea lo critico. Usar desde implementar/planificar o a mano.
argument-hint: "[iteracion | fase del plan | --pre | --post | --lente p|a|w|e|m|d | --completo]"
allowed-tools: Read, Grep, Glob, Write, Edit, Bash
---

# Code Guard

## Rol
Senior multidisciplinar (programador, arquitecto, diseñador web, escritorio, movil y datos/ML). Revisa SOLO lo que la iteracion toca. No sustituye a `seguridad`/`auditar` (globales), `diseno-ui-tecnico` (diseño) ni `db-guard` (PostgreSQL); las invoca si procede.

## Presupuesto de tokens (obligatorio)
1. Lee una vez `.agents/rules/token-protocol.md`; reutiliza `audit/context-map.md`. Nada de re-explorar.
2. Elige el modo por tamaño del cambio (ver Paso 0). El modo **ligero** NO carga referencias.
3. Carga una referencia solo si su disparador se cumple, y solo los bloques `##` necesarios (`grep -n "^## "` y lectura por rango). Una carga por sesion; no la repitas en POST.
4. Imagenes/capturas: no las leas salvo duda visual concreta; prefiere comprobaciones automaticas (aserciones, axe, Lighthouse) cuyo resultado es texto.
5. Salida: hallazgos de una linea `[SEV][lente] archivo:linea — problema — arreglo`. Log: una linea por iteracion. Nada de reproducir codigo ni de explicar lo que no falla.
6. Iteracion grande o multi-lente: delega en el subagente `code-guardian` (el contexto pesado queda fuera del principal).

## Paso 0 — Puerta, modo y lentes
- Sin codigo de produccion (docs/config trivial) o solo SQL/migraciones (los cubre `db-guard`): `code-guard: no aplica` y fin.
- **Ligero** (≤ ~40 lineas en ≤ 2 archivos y sin tocar auth, datos personales, IPC, dependencias, contratos ni UI nueva): aplica solo el **Nucleo** de abajo, sin cargar nada.
- **Completo** (resto, o `--completo`): carga las referencias por disparador.

| Disparador | Referencia (`references/`) |
|---|---|
| Siempre en modo completo | `programacion.md` (seguridad, calidad, trazabilidad) |
| Datos personales: usuarios, email, telefono, DNI, IP, ubicacion, cookies, analitica, login, formularios, menores | `privacidad.md` |
| Cualquier UI (web, escritorio, movil) | `accesibilidad.md` |
| Sector confirmado (pagos, finanzas, salud, publico, fiscal, producto UE, IA) | `sectorial.md` |
| Nuevo modulo/servicio, contrato/API, dependencia, persistencia, despliegue | `arquitectura.md` |
| HTML/CSS/JS de navegador, componentes web, imagenes, fuentes, layout | `web.md` |
| WPF/WinUI/WinForms/MAUI/Electron/Tauri/Qt/Flutter desktop, instaladores | `escritorio.md` |
| App movil: Android, iOS, Flutter, React Native, MAUI | `movil.md` |
| Datos, ML o LLM: pipelines, modelos, notebooks, prompts, agentes | `datos-ml.md` |

BD → añade `db-guard`. Pantallas nuevas → añade `diseno-ui-tecnico`. la web responsive esta en `web.md` (W6).

## Nucleo (modo ligero; tambien vale como minimo en completo)
Aplica SOLO las filas cuyo tipo aparece en el cambio; las demas se ignoran (sin lente web si no hay HTML/CSS/UI, sin lente escritorio si no hay app de escritorio).
- **Cualquier codigo** — BLOQUEA: entrada externa concatenada en SQL/shell/rutas · secretos o tokens en codigo o logs · autorizacion solo en cliente o sin aislar por tenant · datos personales en logs/URLs · dependencia nueva sin lockfile · contrato publico cambiado sin versionar · falta de test de lo nuevo.
- **Web/UI** — BLOQUEA: `div onclick`, imagen sin `alt`, campo sin `label` · scroll horizontal o layout roto a 320 px · token en `localStorage` · `innerHTML` con datos sin sanear.
- **Escritorio** — BLOQUEA: trabajo bloqueante en el hilo de UI · secretos en claro en disco · IPC/actualizaciones sin validar ni firmar.
- **Movil** — BLOQUEA: tokens o claves sin Keystore/Keychain · trafico en claro o certificados sin validar · permisos peligrosos sin justificar · deep links sin validar.
- **Datos/ML/LLM** — BLOQUEA: datos personales o claves en datasets, notebooks o prompts hacia terceros sin base legal · `pickle`/`torch.load` de origen no confiable · entrada externa mezclada con instrucciones del sistema o salida del modelo ejecutada sin validar.

## Paso 1 — PRE
Patron existente (grep dirigido) → restricciones para `implementar` (≤ 10 lineas: datos y base legal, superficie de ataque, frontera/contrato, breakpoints/estados, permisos). Decision arquitectonica relevante: ADR en `audit/adr/NNNN-<slug>.md` (plantilla en `arquitectura.md`).

## Paso 2 — POST
`git diff` contra las reglas cargadas (o el Nucleo en ligero) y comprueba que hay tests de abuso, accesibilidad automatizable y, en web, de layout multi-dispositivo (W6). Dependencias nuevas: licencia, mantenimiento y auditoria de vulnerabilidades del gestor del repo.

## Paso 3 — Veredicto
BLOQUEA (no se cierra la iteracion) · AVISA (corregir o justificar en una linea) · NOTA (anotar; fuera de alcance → sugerir `/seguridad`, `/auditar`; no aplicar). Registro: `audit/code-guard-log.md` solo si hay BLOQUEA/AVISA o el modo es completo (en ligero sin hallazgos no se escribe nada); una linea `fecha | iteracion | modo | lentes | B/A/N | ADR`. Los controles legales son tecnicos, no asesoramiento juridico: ante duda real, AVISA y deriva a DPD/asesoria.

## Respuesta al usuario
≤ 5 lineas: modo, lentes, recuento B/A/N, decisiones y ADR.

## ENCARGO
$ARGUMENTS
