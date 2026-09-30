# Protocolo de Eficiencia (leer una vez por sesion)

Aplica a todas las skills. Objetivo: maximo resultado por token gastado.

## 1. Orden de exploracion (de barato a caro)
1. `audit/context-map.md` si existe: es el mapa del repo ya pagado. Reutilizalo.
2. Estructura: glob de rutas, nunca listado recursivo completo en repos grandes.
3. Busqueda dirigida: grep de simbolos concretos con 3-5 lineas de contexto.
4. Lectura parcial: solo el rango de lineas relevante.
5. Lectura completa: solo si el archivo es < ~150 lineas o es imprescindible.

Nunca releas en la misma sesion un archivo ya leido salvo indicio de cambio externo.
Nunca leas `node_modules`, `bin`, `obj`, `dist`, `build`, `.git`, lockfiles ni binarios.

## 2. Herramientas
- Llamadas independientes: **en paralelo**, en un solo turno.
- Ediciones pequenas sobre el mismo archivo: **agrupadas** en una sola operacion.
- Prefiere la edicion dirigida a reescribir el archivo entero.
- Reescribe el archivo completo solo si cambia mas del ~50% o si se pide explicitamente.

## 3. Salida al usuario
- Nunca vuelques el contenido de un archivo que acabas de escribir: una linea con ruta + que cambio.
- Nunca pegues logs completos de build/test: errores y recuento.
- Nunca pegues JSON de estado completo (`qa-matrix.json`): solo el delta.
- Referencia `archivo:linea` en vez de reproducir codigo ya visible.
- El razonamiento largo va al documento en `/audit` o `/plans`, no al chat.

## 4. Trabajo por fases
- Encargos grandes: divide en fases y ejecuta una por turno, con el estado persistido en `/plans`.
- Persiste en disco lo que necesites recordar; no dependas del historial de la conversacion.
- Al retomar, lee el plan, no la conversacion.

## 5. Cuando parar y preguntar
Solo si falta contexto critico que haga imposible que el codigo sea correcto o compile.
Cualquier otra duda: asume la opcion mas razonable, documenta el supuesto en una linea y continua.

## 6. Definicion de "terminado"
Codigo escrito + build ok + lint ok + tests verdes + documentacion actualizada + resumen de 3-5 lineas.
Si algo queda fuera de alcance o bloqueado, dilo explicitamente en una linea.
