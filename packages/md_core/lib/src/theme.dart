import 'package:material_ui/material_ui.dart';

/// Highway-sign green leads, marigold marks what matters, red is kept for SOS and danger only.
abstract final class MdColors {
  static const green = Color(0xFF0B7A4B);
  static const greenDark = Color(0xFF07573A);
  static const greenSoft = Color(0xFFE6F4EC);
  static const marigold = Color(0xFFFFB31A);
  static const marigoldSoft = Color(0xFFFFF3D9);
  static const amberText = Color(0xFF8A5300);
  static const red = Color(0xFFD92D20);
  static const redSoft = Color(0xFFFDECEA);
  static const ink = Color(0xFF12211B);
  static const muted = Color(0xFF5B6B64);
  static const line = Color(0xFFE3E9E6);
  static const canvas = Color(0xFFF5F8F6);
  static const surface = Colors.white;
}

ThemeData mdTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: MdColors.green).copyWith(
    primary: MdColors.green, onPrimary: Colors.white, surface: MdColors.surface, onSurface: MdColors.ink,
    error: MdColors.red, outline: MdColors.line, onSurfaceVariant: MdColors.muted,
  );
  const family = 'packages/md_core/Hind';
  TextStyle style(double size, FontWeight weight, {double height = 1.4, Color color = MdColors.ink}) =>
      TextStyle(fontFamily: family, fontSize: size, fontWeight: weight, height: height, color: color);
  final text = TextTheme(
    displaySmall: style(34, FontWeight.w700, height: 1.2),
    headlineMedium: style(26, FontWeight.w700, height: 1.25),
    titleLarge: style(20, FontWeight.w600, height: 1.3),
    titleMedium: style(17, FontWeight.w600, height: 1.35),
    bodyLarge: style(17, FontWeight.w400),
    bodyMedium: style(15, FontWeight.w400),
    bodySmall: style(13.5, FontWeight.w400, color: MdColors.muted),
    labelLarge: style(17, FontWeight.w600, height: 1.2),
    labelMedium: style(13.5, FontWeight.w500),
  );
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
  return ThemeData(
    colorScheme: scheme,
    fontFamily: family,
    textTheme: text,
    scaffoldBackgroundColor: MdColors.canvas,
    appBarTheme: AppBarTheme(
      backgroundColor: MdColors.surface, surfaceTintColor: Colors.transparent, foregroundColor: MdColors.ink,
      elevation: 0, scrolledUnderElevation: 0, titleTextStyle: text.titleLarge, centerTitle: false,
      shape: const Border(bottom: BorderSide(color: MdColors.line)),
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(
      minimumSize: const Size.fromHeight(56), shape: shape, textStyle: text.labelLarge, padding: const EdgeInsets.symmetric(horizontal: 20))),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(
      minimumSize: const Size.fromHeight(52), shape: shape, textStyle: text.labelLarge, foregroundColor: MdColors.ink,
      backgroundColor: MdColors.surface, side: const BorderSide(color: Color(0xFFC9D4CE)))),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: const Size(48, 48), textStyle: text.labelLarge?.copyWith(fontSize: 16))),
    inputDecorationTheme: InputDecorationTheme(
      filled: true, fillColor: MdColors.surface, contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      labelStyle: text.bodyLarge?.copyWith(color: MdColors.muted), hintStyle: text.bodyLarge?.copyWith(color: const Color(0xFF8B9892)),
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFC9D4CE))),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: Color(0xFFC9D4CE))),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: const BorderSide(color: MdColors.green, width: 2)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: MdColors.surface, surfaceTintColor: Colors.transparent, indicatorColor: MdColors.greenSoft, height: 68, elevation: 0,
      labelTextStyle: WidgetStateProperty.resolveWith((s) => text.labelMedium?.copyWith(
          fontSize: 13, fontWeight: FontWeight.w600, color: s.contains(WidgetState.selected) ? MdColors.green : MdColors.muted)),
      iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? MdColors.green : MdColors.muted)),
    ),
    snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: MdColors.ink,
        contentTextStyle: text.bodyMedium?.copyWith(color: Colors.white), shape: shape),
    bottomSheetTheme: const BottomSheetThemeData(backgroundColor: MdColors.surface, surfaceTintColor: Colors.transparent, showDragHandle: true,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24)))),
    dividerTheme: const DividerThemeData(color: MdColors.line, space: 1, thickness: 1),
  );
}
