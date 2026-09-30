# Flutter: tokens y selector de tema

Dependencias: `provider` (o el gestor de estado del proyecto), `shared_preferences`, `google_fonts`.

## 1. Tokens (`lib/theme/tokens.dart`)

```dart
import 'package:flutter/material.dart';

@immutable
class AppTokens extends ThemeExtension<AppTokens> {
  final Color bg, surface, surfaceAlt, border, text, textMuted;
  final Color accent, onAccent, success, warning, danger, info;

  const AppTokens({
    required this.bg, required this.surface, required this.surfaceAlt,
    required this.border, required this.text, required this.textMuted,
    required this.accent, required this.onAccent, required this.success,
    required this.warning, required this.danger, required this.info,
  });

  @override
  AppTokens copyWith() => this;

  @override
  AppTokens lerp(ThemeExtension<AppTokens>? other, double t) => this;
}

extension TokensX on BuildContext {
  AppTokens get tk => Theme.of(this).extension<AppTokens>()!;
}
```

Uso en widgets: `context.tk.surface`, nunca `Color(0xFF...)`.

## 2. Temas (`lib/theme/themes.dart`)

Enum y una tabla de tokens por tema, con los valores de `temas.md`.

```dart
enum AppThemeId { system, light, dark, dracula, oneDark, nord, gruvbox, monokai }

const draculaTokens = AppTokens(
  bg: Color(0xFF282A36), surface: Color(0xFF303341), surfaceAlt: Color(0xFF44475A),
  border: Color(0xFF44475A), text: Color(0xFFF8F8F2), textMuted: Color(0xFF9AA5CE),
  accent: Color(0xFFBD93F9), onAccent: Color(0xFF282A36), success: Color(0xFF50FA7B),
  warning: Color(0xFFFFB86C), danger: Color(0xFFFF5555), info: Color(0xFF8BE9FD),
);
// Repetir para lightTokens, darkTokens, oneDarkTokens, nordTokens,
// gruvboxTokens y monokaiTokens.

ThemeData buildTheme(AppTokens t, Brightness brightness, TextTheme base) {
  final scheme = ColorScheme(
    brightness: brightness,
    primary: t.accent, onPrimary: t.onAccent,
    secondary: t.accent, onSecondary: t.onAccent,
    error: t.danger, onError: t.onAccent,
    surface: t.surface, onSurface: t.text,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: t.bg,
    dividerColor: t.border,
    textTheme: base.apply(bodyColor: t.text, displayColor: t.text),
    cardTheme: CardThemeData(
      color: t.surface, elevation: 0, margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: BorderSide(color: t.border),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: t.surfaceAlt,
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(6),
        borderSide: BorderSide(color: t.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(6),
        borderSide: BorderSide(color: t.accent, width: 2),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        elevation: 0, backgroundColor: t.accent, foregroundColor: t.onAccent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
      ),
    ),
    extensions: [t],
  );
}
```

Tipografía: `GoogleFonts.<sans>TextTheme()` como base. Para datos usa `GoogleFonts.<mono>()` con `fontFeatures: [FontFeature.tabularFigures()]`.

## 3. Controlador (`lib/theme/theme_controller.dart`)

```dart
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ThemeController extends ChangeNotifier {
  AppThemeId _id = AppThemeId.system;
  AppThemeId get id => _id;

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    final name = p.getString('theme');
    _id = AppThemeId.values.firstWhere(
      (e) => e.name == name, orElse: () => AppThemeId.system);
    notifyListeners();
  }

  Future<void> set(AppThemeId id) async {
    _id = id;
    notifyListeners();
    (await SharedPreferences.getInstance()).setString('theme', id.name);
  }
}
```

## 4. `MaterialApp`

Carga la preferencia en `main()` antes de `runApp` para evitar parpadeo.

```dart
final base = GoogleFonts.manropeTextTheme();
final c = context.watch<ThemeController>();

MaterialApp(
  theme: buildTheme(lightTokens, Brightness.light, base),
  darkTheme: buildTheme(darkTokens, Brightness.dark, base),
  themeMode: switch (c.id) {
    AppThemeId.system => ThemeMode.system,
    AppThemeId.light => ThemeMode.light,
    _ => ThemeMode.dark,
  },
  // Para los temas con nombre, sustituye darkTheme por el suyo:
  // darkTheme: buildTheme(tokensFor(c.id) ?? darkTokens, Brightness.dark, base),
);
```

`tokensFor(id)` devuelve los tokens del tema con nombre, o `null` para Sistema, Claro y Oscuro.

## 5. Selector (Ajustes > Apariencia)

Lista de 8 filas. Cada fila: nombre del tema + 3 franjas de 12x12 (bg, surface, accent) + marca en la seleccionada. Tocar una fila llama a `controller.set(id)` y el cambio es inmediato.
