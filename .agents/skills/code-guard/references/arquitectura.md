# Lente A — Arquitectura

Severidad: BLOQUEA / AVISA / NOTA. Respeta la arquitectura existente: lo nuevo se adapta al estilo dominante del repo (`audit/context-map.md`); cualquier desviacion se justifica con un ADR.

## A1. Eleccion de estilo (solo al iniciar o al cambiar de estilo; si ya existe, respetalo)
Elige el mas simple que cumpla los requisitos no funcionales; documentalo en un ADR con la alternativa descartada.

| Contexto | Estilo recomendado por defecto |
|---|---|
| App pequeña/mediana, un equipo | Monolito modular (modulos con fronteras y API interna), capas o hexagonal (puertos/adaptadores) |
| Dominio complejo con reglas ricas | DDD tactico + arquitectura hexagonal/limpia; contextos delimitados |
| Escalado/ciclos de despliegue independientes demostrados | Servicios separados con contratos explicitos; no empezar por microservicios |
| Integracion asincrona, picos, desacoplo | Cola/eventos (outbox, idempotencia, reintentos con backoff, DLQ) |
| Lectura/escritura muy asimetricas | CQRS puntual, no global |
| UI con estado complejo | Flujo unidireccional (MVVM/MVU/Redux/signals) segun el framework del repo |
| Escritorio | MVVM + inyeccion de dependencias; nucleo de dominio sin dependencia de UI (ver `escritorio.md`) |
| Libreria/SDK | API minima, estable y versionada (SemVer) |

- BLOQUEA: introducir un patron/estilo/framework nuevo sin ADR y sin estar justificado por un requisito real (YAGNI).
- AVISA: sobreingenieria (capas vacias, abstracciones sin segundo uso, microservicios sin necesidad).

## A2. Fronteras explicitas y contratos estables
- BLOQUEA: dependencia circular entre modulos; capa inferior que depende de la superior; dominio que importa infraestructura/UI/ORM/HTTP; acceso directo a la base de datos de otro modulo/servicio.
- BLOQUEA: cambio incompatible de un contrato publico (endpoint, evento, esquema, API de libreria) sin versionado ni plan de migracion.
- AVISA: contrato sin especificar (OpenAPI/AsyncAPI/JSON Schema/tipos compartidos) o sin test de contrato; DTOs filtrando entidades internas; codigo compartido entre servicios que crea acoplamiento de despliegue.
- AVISA: sin validacion en cada frontera (HTTP, cola, fichero, IPC); errores de dominio sin tipo ni mapeo a codigos de transporte (problem+json / codigos estables).
- Regla de dependencia: UI → aplicacion → dominio ← infraestructura. Las dependencias apuntan al dominio.

## A3. Seguridad y resiliencia operativa
- BLOQUEA: llamadas a servicios externos sin timeout; reintentos sin limite o sin idempotencia en operaciones con efectos; operaciones no transaccionales que dejan datos inconsistentes.
- AVISA: sin circuit breaker/bulkhead/limites de concurrencia en dependencias inestables; sin degradacion controlada; sin health/readiness; sin plan de backup/restauracion probado (RPO/RTO) para el estado persistente; secretos sin rotacion; privilegio minimo en cuentas de servicio y red (zero trust, segmentacion).
- AVISA: migraciones y despliegues no reversibles; sin feature flags para cambios arriesgados; sin estrategia expand/contract para cambios de esquema.
- NOTA: modelado de amenazas (STRIDE) para componentes nuevos expuestos; DORA/NIS2 si aplica (ver `programacion.md` P5).

## A4. Trazabilidad, auditoria y cumplimiento
- AVISA: decisiones relevantes sin ADR; requisitos regulatorios sin mapeo a control tecnico; sin registro de auditoria en operaciones sensibles (ver P6); sin SBOM y procedencia de artefactos en software distribuido (SLSA, firma).

## A5. Observabilidad y despliegue reproducible
- AVISA: sin logs estructurados (JSON) con nivel, correlacion/trace id y sin datos personales; sin metricas RED/USE (tasa, errores, duracion; saturacion); sin trazas distribuidas (OpenTelemetry) entre componentes; sin alertas accionables ni SLO para lo critico.
- AVISA: build no reproducible (versiones sin fijar, `latest`, dependencia de la maquina local); sin contenedor/IaC/pipeline versionados; configuracion por entorno sin separar del codigo (12-factor); sin comprobaciones en CI (build, lint, tests, SAST, escaneo de dependencias, secretos).
- NOTA: documentar como arrancar, probar y desplegar en el README.

## A6. ADR (Architecture Decision Record)
Cuando: nueva dependencia relevante, patron, frontera, tecnologia, cambio de contrato, trade-off no obvio, desviacion de la norma del repo. Ruta: `audit/adr/NNNN-<slug>.md` (numeracion correlativa; ADR aceptado no se edita: se sustituye con otro que lo referencia).

```
# ADR NNNN — <titulo>
Estado: propuesto | aceptado | sustituido por ADR-XXXX
Fecha: <fecha> | Iteracion/plan: <ruta>
## Contexto
<fuerzas y requisitos, 3-6 lineas>
## Decision
<lo que se hace>
## Alternativas descartadas
- <alt>: <por que no>
## Consecuencias
Positivas: ... | Negativas/deuda: ... | Como revertir: ...
## Cumplimiento
<seguridad, privacidad, normativa afectada o "n/a">
```

## A7. Evolucion
- AVISA: cambio estructural mezclado con funcionalidad (separar entregas); sin pruebas de arquitectura (reglas de dependencia verificadas con ArchUnit/NetArchTest/dependency-cruiser/import-linter si el repo ya tiene tooling).
- NOTA: deuda arquitectonica detectada fuera de alcance -> anotar con ADR propuesto, no aplicar.
