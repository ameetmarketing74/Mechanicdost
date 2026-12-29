import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'location.dart';
import 'session.dart';
import 'theme.dart';

TextTheme textOf(BuildContext context) => Theme.of(context).textTheme;

void showMessage(BuildContext context, String text) =>
    ScaffoldMessenger.of(context)..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(text)));

String errorText(Object error) => switch (error) {
      ApiException e => e.message,
      LocationException e => e.message,
      _ => const ApiException('unknown').message,
    };

const websiteUrl = String.fromEnvironment('WEBSITE_URL', defaultValue: 'http://localhost:3000');

/// Opens a page of our website, such as the terms, in the browser and in the person's language.
Future<void> openPage(String page) => launchUrl(Uri.parse('$websiteUrl/${session.language}/$page'), mode: LaunchMode.externalApplication);

Future<void> dial(String phone) => launchUrl(Uri(scheme: 'tel', path: phone));

Future<T?> push<T>(BuildContext context, Widget page) => Navigator.of(context).push<T>(MaterialPageRoute(builder: (_) => page));

/// White page with a title bar, a scrolling body and an optional fixed action at the bottom.
class MdPage extends StatelessWidget {
  const MdPage({super.key, required this.title, required this.children, this.bottom, this.actions, this.onRefresh});
  final String title;
  final List<Widget> children;
  final Widget? bottom;
  final List<Widget>? actions;
  final Future<void> Function()? onRefresh;
  @override
  Widget build(BuildContext context) {
    final list = ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 28), children: children);
    return Scaffold(
      appBar: AppBar(title: Text(title), actions: actions),
      body: SafeArea(child: onRefresh == null ? list : RefreshIndicator(onRefresh: onRefresh!, child: list)),
      bottomNavigationBar: bottom == null ? null : BottomBar(child: bottom!),
    );
  }
}

class BottomBar extends StatelessWidget {
  const BottomBar({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => Container(
        decoration: const BoxDecoration(color: MdColors.surface, border: Border(top: BorderSide(color: MdColors.line))),
        padding: EdgeInsets.fromLTRB(16, 12, 16, 12 + MediaQuery.viewPaddingOf(context).bottom + MediaQuery.viewInsetsOf(context).bottom),
        child: child,
      );
}

class Panel extends StatelessWidget {
  const Panel({super.key, required this.child, this.color = MdColors.surface, this.padding = const EdgeInsets.all(16), this.onTap, this.border = true});
  final Widget child;
  final Color color;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final bool border;
  @override
  Widget build(BuildContext context) => Material(
        color: color,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: border ? const BorderSide(color: MdColors.line) : BorderSide.none),
        clipBehavior: Clip.antiAlias,
        child: InkWell(onTap: onTap, child: Padding(padding: padding, child: SizedBox(width: double.infinity, child: child))),
      );
}

/// Runs [action] once per tap, shows progress, and reports failures in plain words.
class ActionButton extends StatefulWidget {
  const ActionButton({super.key, required this.label, required this.action, this.icon, this.color, this.foreground, this.outlined = false});
  final String label;
  final Future<void> Function()? action;
  final IconData? icon;
  final Color? color, foreground;
  final bool outlined;
  @override
  State<ActionButton> createState() => _ActionButtonState();
}

class _ActionButtonState extends State<ActionButton> {
  bool _busy = false;
  Future<void> _run() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await widget.action!();
    } catch (error) {
      if (error is! ApiException && error is! LocationException) debugPrint('$error');
      if (mounted) showMessage(context, errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final child = _busy
        ? SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 3, color: widget.outlined ? MdColors.green : widget.foreground ?? Colors.white))
        : Row(mainAxisAlignment: MainAxisAlignment.center, mainAxisSize: MainAxisSize.min, children: [
            if (widget.icon != null) ...[Icon(widget.icon, size: 22), const SizedBox(width: 10)],
            Flexible(child: Text(widget.label, textAlign: TextAlign.center)),
          ]);
    final onPressed = widget.action == null ? null : _run;
    return widget.outlined
        ? OutlinedButton(onPressed: onPressed, style: OutlinedButton.styleFrom(foregroundColor: widget.color), child: child)
        : FilledButton(onPressed: onPressed, style: FilledButton.styleFrom(backgroundColor: widget.color, foregroundColor: widget.foreground), child: child);
  }
}

class Tag extends StatelessWidget {
  const Tag(this.text, {super.key, this.color = MdColors.greenDark, this.background = MdColors.greenSoft, this.icon});
  const Tag.warn(this.text, {super.key, this.icon}) : color = MdColors.amberText, background = MdColors.marigoldSoft;
  const Tag.danger(this.text, {super.key, this.icon}) : color = MdColors.red, background = MdColors.redSoft;
  const Tag.quiet(this.text, {super.key, this.icon}) : color = MdColors.muted, background = const Color(0xFFEEF2F0);
  final String text;
  final Color color, background;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(8)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (icon != null) ...[Icon(icon, size: 15, color: color), const SizedBox(width: 5)],
          Flexible(child: Text(text, style: textOf(context).labelMedium?.copyWith(color: color, fontWeight: FontWeight.w600))),
        ]),
      );
}

class Notice extends StatelessWidget {
  const Notice(this.text, {super.key, this.icon = Icons.info_outline_rounded, this.danger = false, this.title});
  final String text;
  final String? title;
  final IconData icon;
  final bool danger;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: danger ? MdColors.redSoft : MdColors.marigoldSoft, borderRadius: BorderRadius.circular(14)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 22, color: danger ? MdColors.red : MdColors.amberText),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) Text(title!, style: textOf(context).titleMedium),
            Text(text, style: textOf(context).bodyMedium),
          ])),
        ]),
      );
}

class Heading extends StatelessWidget {
  const Heading(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 24, bottom: 10),
        child: Row(children: [Expanded(child: Text(text, style: textOf(context).titleMedium)), ?trailing]),
      );
}

class DetailRow extends StatelessWidget {
  const DetailRow(this.label, this.value, {super.key, this.strong = false});
  final String label, value;
  final bool strong;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 5),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(flex: 3, child: Text(label, style: strong ? textOf(context).titleMedium : textOf(context).bodyMedium?.copyWith(color: MdColors.muted))),
          const SizedBox(width: 16),
          Expanded(flex: 2, child: Text(value, textAlign: TextAlign.end, style: strong ? textOf(context).titleMedium?.copyWith(fontSize: 19) : textOf(context).bodyMedium?.copyWith(fontWeight: FontWeight.w500))),
        ]),
      );
}

class Empty extends StatelessWidget {
  const Empty({super.key, required this.icon, required this.title, required this.text, this.action});
  final IconData icon;
  final String title, text;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 40, horizontal: 16),
        child: Column(children: [
          CircleAvatar(radius: 34, backgroundColor: MdColors.greenSoft, child: Icon(icon, size: 32, color: MdColors.green)),
          const SizedBox(height: 16),
          Text(title, style: textOf(context).titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: 4),
          Text(text, style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted), textAlign: TextAlign.center),
          if (action != null) ...[const SizedBox(height: 20), action!],
        ]),
      );
}

/// A tappable choice, used for icons and lists. Shows selection by border, fill and a tick.
class Choice extends StatelessWidget {
  const Choice({super.key, required this.selected, required this.onTap, required this.child, this.padding = const EdgeInsets.all(14)});
  final bool selected;
  final VoidCallback onTap;
  final Widget child;
  final EdgeInsets padding;
  @override
  Widget build(BuildContext context) => Semantics(
        selected: selected, button: true,
        child: Material(
          color: selected ? MdColors.greenSoft : MdColors.surface,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: selected ? MdColors.green : MdColors.line, width: selected ? 2 : 1)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
        ),
      );
}

class YesNo extends StatelessWidget {
  const YesNo({super.key, required this.question, required this.value, required this.onChanged, this.icon});
  final String question;
  final bool? value;
  final ValueChanged<bool> onChanged;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    Widget option(String label, bool v) => Expanded(child: Choice(selected: value == v, onTap: () => onChanged(v), padding: const EdgeInsets.symmetric(vertical: 13),
        child: Center(child: Text(label, style: textOf(context).titleMedium?.copyWith(fontSize: 16)))));
    return Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [if (icon != null) ...[Icon(icon, color: MdColors.green, size: 24), const SizedBox(width: 10)], Expanded(child: Text(question, style: textOf(context).titleMedium))]),
      const SizedBox(height: 12),
      Row(children: [option(tr('हां', 'Yes'), true), const SizedBox(width: 10), option(tr('नहीं', 'No'), false)]),
    ]));
  }
}

class Stars extends StatelessWidget {
  const Stars({super.key, required this.value, required this.onChanged, this.size = 44, this.label});
  final int value;
  final ValueChanged<int> onChanged;
  final double size;
  final String? label;
  @override
  Widget build(BuildContext context) => Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        for (var i = 1; i <= 5; i++)
          IconButton(
            tooltip: '${label ?? ''} $i/5', iconSize: size, padding: const EdgeInsets.all(4),
            onPressed: () => onChanged(i),
            icon: Icon(i <= value ? Icons.star_rounded : Icons.star_outline_rounded, color: i <= value ? MdColors.marigold : const Color(0xFFB4C0BA)),
          ),
      ]);
}

/// Loads data, keeps it fresh, and shows loading, failure and retry states.
class Loader<T> extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder, this.every});
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;
  final Duration? every;
  @override
  State<Loader<T>> createState() => _LoaderState<T>();
}

class _LoaderState<T> extends State<Loader<T>> {
  T? _data;
  bool _loaded = false, _loading = false;
  Object? _error;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _load();
    if (widget.every != null) _timer = Timer.periodic(widget.every!, (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    if (_loading) return;
    _loading = true;
    try {
      final data = await widget.load();
      if (mounted) setState(() { _data = data; _loaded = true; _error = null; });
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      _loading = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!_loaded) {
      return Scaffold(
        backgroundColor: MdColors.canvas,
        appBar: Navigator.canPop(context) ? AppBar() : null,
        body: Center(child: _error == null
            ? const CircularProgressIndicator()
            : Empty(icon: Icons.wifi_off_rounded, title: tr('लोड नहीं हुआ', 'Could not load'), text: errorText(_error!),
                action: SizedBox(width: 200, child: ActionButton(label: tr('फिर कोशिश करें', 'Try again'), action: () async { setState(() => _error = null); await _load(); })))),
      );
    }
    final child = widget.builder(context, _data as T, _load);
    // Old information stays on screen with a clear note, because it is still useful on a weak network.
    return _error == null ? child : Column(children: [
      Expanded(child: child),
      Material(color: MdColors.ink, child: SafeArea(top: false, child: Padding(padding: const EdgeInsets.all(10), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
        const Icon(Icons.wifi_off_rounded, size: 18, color: Colors.white), const SizedBox(width: 8),
        Text(tr('नेटवर्क कमज़ोर है। पुरानी जानकारी दिख रही है।', 'Weak network. Showing the last update.'), style: textOf(context).labelMedium?.copyWith(color: Colors.white)),
      ])))),
    ]);
  }
}

/// Asks for a short reason from ready answers. Returns null when dismissed.
Future<String?> askReason(BuildContext context, {required String title, required List<String> reasons, String? note}) => showModalBottomSheet<String>(
      context: context, isScrollControlled: true,
      builder: (context) => SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title, style: textOf(context).titleLarge),
        if (note != null) ...[const SizedBox(height: 12), Notice(note)],
        const SizedBox(height: 8),
        for (final r in reasons)
          ListTile(contentPadding: EdgeInsets.zero, title: Text(r, style: textOf(context).bodyLarge), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => Navigator.pop(context, r)),
      ]))),
    );

Future<bool> confirm(BuildContext context, String title, String text, String action, {bool danger = false}) async =>
    await showModalBottomSheet<bool>(
      context: context,
      builder: (context) => SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(title, style: textOf(context).titleLarge),
        const SizedBox(height: 6),
        Text(text, style: textOf(context).bodyMedium),
        const SizedBox(height: 20),
        FilledButton(style: FilledButton.styleFrom(backgroundColor: danger ? MdColors.red : null), onPressed: () => Navigator.pop(context, true), child: Text(action)),
        const SizedBox(height: 8),
        OutlinedButton(onPressed: () => Navigator.pop(context, false), child: Text(tr('वापस', 'Go back'))),
      ]))),
    ) ??
    false;
