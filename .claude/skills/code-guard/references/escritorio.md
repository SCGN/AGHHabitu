# Lente E — Aplicaciones de escritorio

Aplica a WPF, WinUI 3, WinForms, .NET MAUI, Electron, Tauri, Qt, Flutter desktop, JavaFX, servicios de Windows e instaladores. Severidad: BLOQUEA / AVISA / NOTA. Complementa P (seguridad, privacidad, accesibilidad) y A (arquitectura).

## E1. Arquitectura de la aplicacion
- AVISA: logica de negocio en code-behind/eventos de UI; sin separacion UI ↔ aplicacion ↔ dominio (MVVM/MVU); sin inyeccion de dependencias ni abstraccion de servicios (archivos, red, reloj, dialogos) que permita probar sin UI.
- BLOQUEA: trabajo largo/bloqueante (red, disco, BD, CPU) en el hilo de UI; actualizar controles desde hilos secundarios sin marshalling (`Dispatcher`, `SynchronizationContext`, `invoke`); `async void` fuera de manejadores de eventos; `.Result`/`.Wait()` sobre tareas en UI (deadlock).
- AVISA: sin cancelacion (`CancellationToken`) ni indicador de progreso; fugas de memoria por eventos/suscripciones sin desuscribir y recursos `IDisposable` sin liberar; sin limites de memoria en listas grandes (virtualizacion).
- AVISA: manejo global de excepciones ausente (`AppDomain.UnhandledException`, `DispatcherUnhandledException`, `TaskScheduler.UnobservedTaskException`) y sin informe de fallos util; arranque lento (> 2 s a ventana util): diferir inicializacion.
- AVISA: persistencia local con esquema sin versionar ni migrar entre versiones de la app; configuracion en lugares no estandar.

## E2. Seguridad del proceso y del sistema
- BLOQUEA: secretos, tokens o credenciales en texto plano en disco, registro o configuracion; usar almacen del SO (Windows Credential Manager/DPAPI, Keychain, libsecret) con ambito de usuario.
- BLOQUEA: ejecucion con privilegios de administrador sin necesidad (manifiesto `asInvoker`); escritura en `Program Files`/rutas protegidas en tiempo de ejecucion (usar `%LOCALAPPDATA%`/`%APPDATA%`/carpetas de usuario); carga de DLL/plugins desde rutas controlables por el usuario sin validar firma (DLL hijacking); `Process.Start` o shell con entrada sin sanear.
- BLOQUEA: actualizaciones automaticas sin verificar firma del paquete y del manifiesto, sin HTTPS con validacion de certificado, o permitiendo downgrade; certificados TLS aceptados "siempre" (`ServerCertificateValidationCallback` permisivo).
- BLOQUEA (Electron): `nodeIntegration: true` o `contextIsolation: false` con contenido remoto; `webSecurity: false`; `shell.openExternal` con URL del usuario sin lista blanca; sin CSP; `remote` module; preload que expone APIs genericas (`ipcRenderer` completo). Exponer solo canales IPC minimos y validados con `contextBridge`; verificar `sender` en `ipcMain`.
- BLOQUEA (Tauri): `allowlist`/capabilities mas amplias de lo necesario; comandos Rust que aceptan rutas o comandos arbitrarios; CSP ausente.
- AVISA: IPC/pipes/sockets locales/protocolos personalizados (`myapp://`) sin autenticacion, sin ACL y sin validar entrada; puertos locales abiertos a la red (usar loopback + token); deep links sin validar; clipboard/drag&drop sin sanear.
- AVISA: sin firma de codigo del ejecutable e instalador (Authenticode/EV, notarizacion en macOS) -> SmartScreen/Gatekeeper; sin hardening (ASLR/DEP, CFG, `Hardened Runtime`); sin sandbox cuando es posible (MSIX/AppContainer, App Sandbox).
- AVISA: logs locales con datos personales o tokens; volcados de fallo con datos sensibles; cache de datos sin cifrar cuando son sensibles (SQLCipher/DPAPI).

## E3. Privacidad en escritorio (ver P3)
- BLOQUEA: telemetria, informes de fallos o analitica activados por defecto sin consentimiento previo cuando hay datos personales/identificadores.
- AVISA: sin forma de exportar/borrar los datos locales del usuario; sin retencion de datos locales; permisos del SO (camara, microfono, ubicacion) solicitados sin explicacion ni uso minimo.

## E4. Accesibilidad de escritorio (ver P4)
- BLOQUEA: controles personalizados sin patron de UI Automation (WPF `AutomationProperties.Name`/`AutomationPeer`; WinForms `AccessibleName`; Qt `QAccessible`; Electron/web ARIA); navegacion imposible solo con teclado (`TabIndex`, atajos, foco visible); informacion solo por color.
- AVISA: sin respeto de alto contraste, escala de DPI/texto del sistema, tema claro/oscuro del SO ni `reduce motion`; atajos de teclado en conflicto con lectores de pantalla; dialogos sin foco inicial ni `Esc`/`Enter` coherentes.
- Verificar con Narrator/NVDA y Accessibility Insights for Windows en el flujo nuevo.

## E5. Interfaz, rendimiento y ciclo de vida
- AVISA: DPI-awareness per-monitor ausente (interfaz borrosa); tamaños fijos en pixeles; sin recuerdo de tamaño/posicion de ventana; sin multiventana/multi-monitor probado; cierre que pierde datos (guardado automatico, confirmacion); instancia unica sin gestion (mutex + reactivacion).
- AVISA: sin modo offline/reconexion para apps conectadas; sin cola de operaciones pendientes; reloj/zona horaria locales sin criterio.
- AVISA: UI WPF con binding sin virtualizacion, triggers pesados o `DoEvents`; Electron con memoria > necesidad (multiples `BrowserWindow`, procesos sin cerrar), `app.disableHardwareAcceleration` sin motivo.
- AVISA: ventana sin tamaño minimo ni diseño adaptable (redimensionado, ajuste a mitad de pantalla/Snap, 1366x768 hasta 4K y ultra-wide); sin modo tactil/tablet (objetivos ≥ 44 px, gestos, teclado virtual) en dispositivos 2 en 1; interfaz que no reacciona al cambio de DPI/monitor en caliente. Electron/Tauri: aplicar W6 al contenido web.
- NOTA: tamaño del instalador, arranque en frio, consumo de CPU en reposo y de bateria.

## E6. Empaquetado, distribucion y operacion
- BLOQUEA: instalador que escribe fuera de las rutas esperadas, desactiva proteccion del SO o instala certificados raiz sin necesidad.
- AVISA: sin instalador/formato moderno reproducible (MSIX, WiX/MSI, Squirrel/Velopack/ClickOnce, notarized .dmg/.pkg, AppImage/Flatpak/deb); sin desinstalacion limpia (conserva datos del usuario con opcion de borrarlos); sin version firmada y sin canal de actualizacion con rollback; sin SBOM y analisis de dependencias nativas/npm.
- AVISA: sin registro de errores/telemetria opt-in con identificador de version y trazabilidad (ver A5); sin build reproducible en CI ni firma en pipeline con claves en HSM/secretos del CI.
- NOTA: Cyber Resilience Act (ver P5): actualizaciones de seguridad y gestion de vulnerabilidades para el producto distribuido en la UE.

## E7. Pruebas
- AVISA: sin pruebas del nucleo sin UI; sin pruebas de UI automatizadas del flujo critico (FlaUI, WinAppDriver, Playwright para Electron, Squish); sin prueba de instalacion/actualizacion/desinstalacion limpia en maquina o VM limpia; sin prueba con DPI 150-200 %, alto contraste y teclado.
