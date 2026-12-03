# Lente M - Movil: Android, iOS, Flutter, React Native, MAUI

Severidad: BLOQUEA / AVISA / NOTA. Respeta la arquitectura y el sistema de diseno del repo. La web responsive esta en `web.md` (W6) y el escritorio en `escritorio.md`.

## M1. Almacenamiento y secretos
- BLOQUEA: tokens, contrasenas o claves en `SharedPreferences`, `AsyncStorage`, `UserDefaults`, `localStorage` de WebView o ficheros sin cifrar; usa Keystore (Android), Keychain (iOS) o `flutter_secure_storage`.
- BLOQUEA: secretos de servidor, claves de API privadas o certificados incrustados en el binario o en `strings.xml`/`Info.plist` (un APK/IPA se descompila).
- AVISA: copias de seguridad automaticas (`allowBackup`, iCloud) de datos sensibles; capturas de pantalla y vista previa del selector de apps en pantallas sensibles (`FLAG_SECURE`, ocultar al pasar a segundo plano).
- AVISA: datos en cache o registros accesibles a otras apps; limpieza insuficiente al cerrar sesion.

## M2. Red y comunicacion
- BLOQUEA: trafico en claro (`usesCleartextTraffic="true"`, ATS desactivado) o validacion de certificados deshabilitada.
- AVISA: sin fijacion de certificados o de clave publica en apps de alto riesgo (banca, salud) con plan de rotacion; sin tiempos de espera, reintentos con *backoff* ni manejo de offline.
- AVISA: tokens de acceso sin caducidad corta ni renovacion; sesion que no se invalida en el servidor al cerrar sesion.

## M3. Permisos, componentes y enlaces
- BLOQUEA: permisos peligrosos (ubicacion, camara, contactos, microfono, almacenamiento) sin justificacion y sin solicitud en contexto; actividades, servicios o *receivers* exportados sin necesidad.
- BLOQUEA: *deep links*, `intent-filter` o *universal links* que aceptan datos sin validar (redireccion abierta, secuestro de sesion); WebView con JavaScript y `addJavascriptInterface` sobre contenido no confiable.
- AVISA: permisos pedidos al inicio en bloque; ubicacion precisa cuando basta aproximada; ofuscacion (R8/ProGuard, simbolos de iOS) desactivada en release.

## M4. Privacidad y tiendas (RGPD/LOPDGDD)
- AVISA: SDK de analitica, publicidad o crash con datos personales sin base legal ni consentimiento previo; identificadores de publicidad sin necesidad.
- AVISA: falta de etiquetas de privacidad (Apple *privacy manifest* y nutrition labels; Google *Data safety*) coherentes con lo que recoge la app; politica de privacidad enlazada dentro de la app.
- NOTA: borrado de cuenta accesible desde la app (requisito de las tiendas) y exportacion de datos.

## M5. Experiencia y rendimiento
- AVISA: objetivos tactiles < 44 pt (iOS) / 48 dp (Android); sin soporte de tamano de fuente dinamico, modo oscuro, orientacion y teclado; sin estados de carga, vacio y error.
- AVISA: trabajo pesado en el hilo de UI; listas sin virtualizacion; imagenes sin redimensionar; arranque en frio lento; fugas de memoria y de suscripciones al cambiar de pantalla.
- AVISA: accesibilidad: etiquetas semanticas (`contentDescription`, `accessibilityLabel`), orden de foco, contraste y lector de pantalla (TalkBack, VoiceOver).

## M6. Ciclo de vida, distribucion y pruebas
- AVISA: sin gestion de estados (segundo plano, proceso terminado, rotacion); sin actualizaciones forzadas para versiones inseguras; firma de release con claves en el repositorio.
- AVISA: sin pruebas de UI del flujo critico (Espresso, XCUITest, Patrol, Detox) ni de dispositivos reales de gama baja.
- NOTA: *feature flags* y registro de errores con identificador de version, sin datos personales.
