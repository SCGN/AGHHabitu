# Reglas de Workspace

Estilo de respuesta y eficiencia de tokens ya se cargan desde el CLAUDE.md/GEMINI.md de usuario: no se repiten aqui.

## Referencias bajo demanda (no se autocargan)
| Archivo | Cuando leerlo |
|---|---|
| `.agents/rules/project-rules.md` | Antes de proponer o aplicar cambios de codigo. |
| `.agents/rules/token-protocol.md` | Una vez por sesion, al invocar cualquier skill. |
| `audit/context-map.md` | Antes de explorar el repo: reutilizalo en vez de re-mapear. |
| `audit/qa-matrix.json` | Solo en la skill `qa`. |

## Reglas especificas del proyecto
1. Respeta la arquitectura y los patrones existentes; no cambies la estructura sin justificarlo.
2. Una sola solucion: la mejor.
3. Toda documentacion generada va a `/audit` (analisis) o `/plans` (planes de trabajo).
4. PROHIBIDO `git push`: el agente de IA nunca debe ejecutarlo. `git commit` solo si se pide explicitamente.
5. Eliminar archivos requiere peticion explicita o que sean artefactos generados por el propio agente.
6. Archivos `.env`, `.pem`, `.key`, `id_rsa*` y `*credentials*`: se pueden crear, leer y modificar. Nunca mostrar al usuario valores sensibles completos (passwords, tokens, claves privadas, cadenas de conexion): solo los 4 primeros caracteres + longitud. Para listarlos por shell: `python -I .claude/hooks/env_mask.py [ruta]`.
