# Lente D - Datos, ML y aplicaciones con LLM

Severidad: BLOQUEA / AVISA / NOTA. Complementa `privacidad.md` (datos personales) y `sectorial.md` (AI Act). Los controles legales son tecnicos, no asesoramiento juridico.

## D1. Datos y privacidad
- BLOQUEA: datos personales o secretos en datasets, notebooks, *prompts* o registros enviados a un tercero sin base legal, contrato de encargado ni minimizacion; credenciales y claves de API en notebooks o en el repositorio.
- AVISA: sin pseudonimizacion o anonimizacion cuando basta; conservacion de datos de entrenamiento sin plazo; sin inventario de fuentes, licencias y consentimientos.
- AVISA: datos de prueba copiados de produccion sin enmascarar.

## D2. Pipelines y reproducibilidad
- AVISA: sin version de datos, codigo, parametros y modelo (DVC, MLflow o equivalente); semillas no fijadas; dependencias sin versiones.
- AVISA: transformaciones distintas en entrenamiento y en inferencia; esquema de datos sin validar (tipos, nulos, rangos) a la entrada; trabajos no idempotentes que duplican registros al reintentar.
- NOTA: pruebas de datos y de pipeline en CI; ejecucion con usuario de minimo privilegio sobre las fuentes.

## D3. Modelos y evaluacion
- BLOQUEA: cargar con `pickle`, `joblib` o `torch.load` sin `weights_only` modelos o artefactos de origen no confiable (ejecucion de codigo).
- AVISA: fuga de datos (*leakage*) entre entrenamiento y prueba; metrica unica sin intervalo ni linea base; sin evaluacion por subgrupos (sesgo); sin umbrales de aceptacion antes de desplegar.
- AVISA: sin monitorizacion de deriva y de calidad en produccion ni plan de reentrenamiento y *rollback*.
- NOTA: ficha del modelo (uso previsto, limites, datos, metricas).

## D4. Aplicaciones con LLM (OWASP LLM Top 10)
- BLOQUEA: entrada del usuario o contenido externo (web, documentos, correo) concatenado a instrucciones del sistema sin separacion ni mitigacion (*prompt injection*); salida del modelo ejecutada sin validar (SQL, shell, HTML, codigo).
- BLOQUEA: agentes con herramientas de escritura, pagos o envios sin permisos minimos, limites y confirmacion humana en acciones irreversibles.
- AVISA: claves de API en el cliente; sin limites de uso, tiempo y coste por usuario; *prompts* y respuestas con datos personales en logs; datos del usuario usados para entrenar sin informar.
- AVISA: RAG sin control de acceso por documento (el modelo puede recuperar lo que el usuario no puede ver); sin evaluacion de alucinaciones ni citas de fuente cuando importa.
- NOTA: transparencia al usuario de que interactua con IA, etiquetado de contenido generado y supervision humana si el AI Act lo exige (ver `sectorial.md`).

## D5. Operacion y coste
- AVISA: sin cuotas, cache ni reintentos con *backoff* ante limites del proveedor; sin alternativa si el proveedor cae; dependencia de un solo modelo sin abstraccion.
- NOTA: registro de version de modelo y de *prompt* por peticion, sin datos personales.
