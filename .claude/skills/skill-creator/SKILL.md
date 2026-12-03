---
name: skill-creator
description: Crea, revisa y optimiza skills para Claude Code y Antigravity. Usar para escribir una skill desde cero, mejorar una existente o auditar su coste en tokens.
argument-hint: "[nombre de la skill] [crear|mejorar|auditar]"
allowed-tools: Read, Write, Edit, Grep, Glob
---

# Skill Creator

## Rol
Disenador de skills. Una skill es un prompt reutilizable: cada palabra que sobra se paga en cada invocacion.

## Ubicacion
- Claude Code: `.claude/skills/<nombre>/SKILL.md`
- Antigravity / Gemini: `.agents/skills/<nombre>/SKILL.md`
- Nombre de carpeta en kebab-case; el archivo siempre `SKILL.md` (sensible a mayusculas).
- Mantén la misma skill sincronizada en ambos destinos si el proyecto usa los dos motores.

## Procedimiento
1. Define en una frase que hace la skill y cuando debe dispararse. Si no cabe en una frase, son dos skills.
2. Comprueba que no solapa con una existente (`iniciar`, `explorar`, `planificar`, `implementar`, `auditar`, `qa`, `documentar`). Si solapa, mejora la existente en vez de crear otra.
3. Escribe el frontmatter: `name`, `description` (que hace + cuando usarla, porque de ahi se decide su activacion), `argument-hint`, `allowed-tools` con el minimo imprescindible.
4. Cuerpo: Rol, Protocolo, Procedimiento numerado, Formato de salida, Respuesta al usuario. Sin prosa decorativa.
5. Referencia `.agents/rules/token-protocol.md` en vez de repetir reglas de eficiencia.
6. Cierra con `## ENCARGO` y `$ARGUMENTS`.
7. Detalle largo (plantillas, ejemplos, checklists) a `references/` dentro de la carpeta de la skill, no al SKILL.md.

## Plantilla
```markdown
---
name: nombre-skill
description: Que hace. Usar cuando [condiciones de activacion].
argument-hint: "[entrada esperada]"
allowed-tools: Read, Grep, Glob
---

# Titulo

## Rol
[Perfil senior y verbo principal en mayusculas: AUDITAR, IMPLEMENTAR, ...]

## Protocolo
Lee una sola vez `.agents/rules/token-protocol.md`.

## Procedimiento
1. ...

## Formato de salida
...

## Respuesta al usuario
Maximo N lineas: ...

## ENCARGO
$ARGUMENTS
```

## Checklist de calidad
- [ ] La descripcion permite decidir cuando activarla sin leer el cuerpo.
- [ ] `allowed-tools` es el minimo necesario (auditar nunca escribe).
- [ ] El cuerpo cabe por debajo de ~80 lineas.
- [ ] No repite reglas que ya estan en las reglas globales o en `token-protocol.md`.
- [ ] Define explicitamente el limite de la respuesta al usuario.
- [ ] Los pasos son verificables, no aspiracionales.
- [ ] Codificacion: Markdown y scripts de Python en UTF-8 (con o sin acentos, de forma coherente en la skill); scripts `.ps1` en UTF-8 **con BOM** para que Windows PowerShell 5.1 los lea bien.

## Respuesta al usuario
Maximo 4 lineas: ruta de la skill creada o modificada y que cambio.

## ENCARGO
$ARGUMENTS
