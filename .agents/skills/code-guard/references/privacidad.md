# Privacidad y proteccion de datos (lente P)

Controles tecnicos, no asesoramiento juridico. Severidad: BLOQUEA / AVISA / NOTA.

## P3. Privacidad y proteccion de datos (RGPD UE 2016/679, LOPDGDD LO 3/2018, LSSI/ePrivacy)
Si la iteracion trata datos personales (identificadores, contacto, ubicacion, IP, cookies/ID de dispositivo, salud, biometria, menores, datos laborales, financieros):
- BLOQUEA: dato personal sin finalidad ni base juridica identificables (art. 6 RGPD); categorias especiales (art. 9: salud, biometria, ideologia, origen...) sin salvaguardas y base especifica; envio a terceros/SaaS/IA/analitica sin contrato (encargado, art. 28) o fuera del EEE sin mecanismo de transferencia (arts. 44-49); cookies/SDK no esenciales (analitica, publicidad) activados antes del consentimiento (LSSI art. 22.2, guia AEPD).
- BLOQUEA: dato personal en claro en logs, URLs, mensajes de error, analitica o repositorios de prueba; datos reales en entornos de test (usar sinteticos/anonimizados).
- AVISA (privacidad desde el diseño, art. 25): minimizar campos, pseudonimizar, cifrar en transito (TLS 1.2+) y en reposo los datos sensibles, controlar el acceso por rol, limitar la visibilidad por defecto.
- AVISA: sin plazo de conservacion ni borrado/anonimizacion automatica; sin mecanismo tecnico para derechos ARSULIPO (acceso, rectificacion, supresion, limitacion, portabilidad, oposicion) en un tiempo razonable (1 mes); sin registro de actividades de tratamiento o sin identificar al responsable.
- AVISA: tratamientos de alto riesgo (perfilado, menores, datos sensibles a escala, videovigilancia, biometria) -> recomendar EIPD/DPIA (art. 35) y consulta al DPD. Menores de 14 años (LOPDGDD art. 7): consentimiento parental. Brechas: capacidad de detectar y notificar en 72 h (art. 33).
- NOTA: lenguaje y consentimiento claros, granulares y revocables (paridad aceptar/rechazar); no usar "dark patterns".
