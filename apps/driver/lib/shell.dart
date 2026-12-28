import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'home.dart';
import 'job_screen.dart';
import 'owner.dart';
import 'profile.dart';

bool get ownerMode => session.me?['fleet'] != null && (session.prefs.getString('mode') ?? 'owner') == 'owner';

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int _index = 0;
  bool _wasOwner = ownerMode;
  late final StreamSubscription<String> _taps;

  @override
  void initState() {
    super.initState();
    void open(String id) { if (mounted) push<void>(context, JobScreen(id)); }
    _taps = pushAlerts.opened.listen(open);
    if (pushAlerts.takeFirst() case final String id) WidgetsBinding.instance.addPostFrameCallback((_) => open(id));
  }

  @override
  void dispose() {
    _taps.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: session, builder: (context, _) => _tabs(context));

  Widget _tabs(BuildContext context) {
    if (_wasOwner != ownerMode) {
      _wasOwner = ownerMode;
      _index = 0;
    }
    final tabs = <(IconData, IconData, String, Widget)>[
      if (ownerMode) ...[
        (Icons.home_outlined, Icons.home_rounded, tr('होम', 'Home'), OwnerHome(onOpenTab: (i) => setState(() => _index = i))),
        (Icons.local_shipping_outlined, Icons.local_shipping_rounded, tr('ट्रक', 'Trucks'), const TrucksScreen()),
        (Icons.receipt_long_outlined, Icons.receipt_long_rounded, tr('काम', 'Jobs'), const JobsScreen()),
        (Icons.bar_chart_outlined, Icons.bar_chart_rounded, tr('खर्च', 'Costs'), const CostsScreen()),
      ] else ...[
        (Icons.home_outlined, Icons.home_rounded, tr('होम', 'Home'), const DriverHome()),
        (Icons.receipt_long_outlined, Icons.receipt_long_rounded, tr('काम', 'Jobs'), const JobsScreen()),
      ],
      (Icons.person_outline_rounded, Icons.person_rounded, tr('प्रोफाइल', 'Profile'), const ProfileScreen()),
    ];
    return Scaffold(
      body: KeyedSubtree(key: ValueKey('$ownerMode-$_index-${session.language}'), child: tabs[_index].$4),
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(border: Border(top: BorderSide(color: MdColors.line))),
        child: NavigationBar(selectedIndex: _index, onDestinationSelected: (i) => setState(() => _index = i), destinations: [
          for (final (icon, active, label, _) in tabs) NavigationDestination(icon: Icon(icon), selectedIcon: Icon(active), label: label),
        ]),
      ),
    );
  }
}

class JobsScreen extends StatelessWidget {
  const JobsScreen({super.key});
  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () async => await session.api.get('/jobs') as List<dynamic>,
        every: const Duration(seconds: 20),
        builder: (context, data, reload) {
          final jobs = data.cast<Json>();
          final open = jobs.where(isOpen).toList(), past = jobs.where((j) => !isOpen(j)).toList();
          Widget tile(Json j) => JobTile(j, showDriver: ownerMode, onTap: () => push<void>(context, JobScreen(j['id'] as String)).then((_) => reload()));
          return MdPage(title: tr('काम', 'Jobs'), onRefresh: reload, children: [
            if (jobs.isEmpty) Empty(icon: Icons.receipt_long_rounded, title: tr('अभी कोई काम नहीं', 'No jobs yet'), text: tr('मदद मांगने पर उसका पूरा हिसाब यहां दिखेगा।', 'When you ask for help, the full record appears here.')),
            if (open.isNotEmpty) ...[Text(tr('चालू', 'Open'), style: textOf(context).titleMedium), const SizedBox(height: 10), ...open.map(tile)],
            if (past.isNotEmpty) ...[Heading(tr('पुराने', 'Past')), ...past.map(tile)],
          ]);
        },
      );
}
