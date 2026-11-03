# Reglas de Workspace

Las reglas de estilo y de eficiencia de tokens se cargan desde
`~/Documents/Cline/Rules/style-and-tokens.md` (ambito de usuario): no se
repiten aqui.

## Referencias bajo demanda (no se autocargan)
| Archivo | Cuando leerlo |
|---|---|
| `.agents/rules/project-rules.md` | Antes de proponer o aplicar cambios de codigo. |
| `.agents/rules/token-protocol.md` | Una vez por sesion, antes de tareas largas. |
| `audit/context-map.md` | Antes de explorar el repo: reutilizalo en vez de re-mapear. |
| `audit/qa-matrix.json` | Solo al ejecutar QA. |

## Skills disponibles
Para ejecutar una skill: lee el SKILL.md correspondiente y sigue sus instrucciones al pie de la letra.

| Skill | Archivo a leer | Cuando usarla |
|---|---|---|
| `iniciar` | `.agents/skills/iniciar/SKILL.md` | Proyecto nuevo desde cero. |
| `explorar` | `.agents/skills/explorar/SKILL.md` | Mapear el repo antes de cualquier tarea grande. |
| `planificar` | `.agents/skills/planificar/SKILL.md` | Decidir que archivos tocar antes de implementar. |
| `implementar` | `.agents/skills/implementar/SKILL.md` | Escribir o modificar codigo segun un plan. |
| `auditar` | `.agents/skills/auditar/SKILL.md` | Revisar arquitectura, calidad o seguridad sin tocar nada. |
| `qa` | `.agents/skills/qa/SKILL.md` | Ejecutar build, lint y tests y detectar regresiones. |
| `documentar` | `.agents/skills/documentar/SKILL.md` | Generar o actualizar README, ARCHITECTURE, CHANGELOG. |
| `skill-creator` | `.agents/skills/skill-creator/SKILL.md` | Crear o mejorar una skill. |
| `seguridad` | `.agents/skills/seguridad/SKILL.md` | Auditoria de vulnerabilidades OWASP/CWE exhaustiva. |
| `diseno-ui-tecnico` | `.agents/skills/diseno-ui-tecnico/SKILL.md` | Disenar o redisenar interfaces (Flutter, React, HTML). |
| `limpieza-codigo` | `.agents/skills/limpieza-codigo/SKILL.md` | Eliminar codigo muerto, imports y logs sin usar. |
| `limpiar-marcas-ia` | `.agents/skills/limpiar-marcas-ia/SKILL.md` | Borrar todas las huellas de IA antes de commit. |
| `dead-code-cleanup` | `.agents/skills/dead-code-cleanup/SKILL.md` | Limpieza profunda: clases/funciones/archivos sin referencias, con validacion DI/reflexion. |
| `db-schema-review` | `.agents/skills/db-schema-review/SKILL.md` | Auditar esquema PostgreSQL (orquestador + 4 subagentes): normalización, tipos, buenas prácticas, seguridad y SQL de migración. |

## Reglas especificas del proyecto
1. Respeta la arquitectura y los patrones existentes; no cambies la estructura sin justificarlo.
2. Una sola solucion: la mejor.
3. Toda documentacion generada va a `/audit` (analisis) o `/plans` (planes de trabajo).
4. PROHIBIDO `git push`: el agente de IA nunca debe ejecutarlo. `git commit` solo si se pide explicitamente.
5. Eliminar archivos requiere peticion explicita o que sean artefactos generados por el propio agente.
