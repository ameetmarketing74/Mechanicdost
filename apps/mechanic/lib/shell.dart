import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'alert.dart';
import 'bill_book.dart';
import 'earnings.dart';
import 'home.dart';
import 'job_screen.dart';
import 'profile.dart';
import 'tracker.dart';

/// Job states in which the mechanic still has something to do.
bool activeJob(Json j) => const {'accepted', 'en_route', 'arrived', 'estimate_sent', 'estimate_approved', 'repairing', 'work_done', 'completed'}.contains(j['status']);

/// Holds the tabs, listens for job alerts and keeps the position updated.
class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  final _tracker = Tracker();
  int _index = 0;
  Json? _profile;
  List<Json> _jobs = const [];
  Object? _error;
  Timer? _alerts, _status;
  bool _ringing = false;
  late final StreamSubscription<String> _taps;

  @override
  void initState() {
    super.initState();
    void open(String id) { if (mounted && !_ringing) push<void>(context, JobScreen(id)).then((_) => _refresh()); }
    _taps = pushAlerts.opened.listen(open);
    if (pushAlerts.takeFirst() case final String id) WidgetsBinding.instance.addPostFrameCallback((_) => open(id));
    _refresh();
    _alerts = Timer.periodic(const Duration(seconds: 4), (_) => _checkAlerts());
    _status = Timer.periodic(const Duration(seconds: 15), (_) => _refresh());
  }

  @override
  void dispose() {
    _taps.cancel();
    _alerts?.cancel();
    _status?.cancel();
    _tracker.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    try {
      final [profile, jobs] = await Future.wait([session.api.get('/mechanic/profile'), session.api.get('/jobs')]);
      if (!mounted) return;
      setState(() { _profile = profile as Json; _jobs = (jobs as List).cast<Json>(); _error = null; });
      _tracker.update(online: _profile!['online'] == true, travelling: _jobs.any((j) => j['status'] == 'accepted' || j['status'] == 'en_route'));
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  Future<void> _checkAlerts() async {
    if (_ringing || _profile?['online'] != true) return;
    try {
      final alerts = (await session.api.get('/mechanic/alerts') as List).cast<Json>();
      if (alerts.isEmpty || _ringing || !mounted) return;
      _ringing = true;
      final jobId = await push<String>(context, AlertScreen(alerts.first));
      _ringing = false;
      if (jobId != null && mounted) await push<void>(context, JobScreen(jobId));
      await _refresh();
    } on ApiException {
      // Tried again in a few seconds. A notification also reaches the mechanic.
    }
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: session, builder: (context, _) => _tabs(context));

  Widget _tabs(BuildContext context) {
    final profile = _profile;
    if (profile == null) {
      return Scaffold(body: Center(child: _error == null
          ? const CircularProgressIndicator()
          : Empty(icon: Icons.wifi_off_rounded, title: tr('लोड नहीं हुआ', 'Could not load'), text: errorText(_error!), action: SizedBox(width: 200, child: ActionButton(label: tr('फिर कोशिश करें', 'Try again'), action: _refresh)))));
    }
    final tabs = <(IconData, IconData, String, Widget)>[
      (Icons.home_outlined, Icons.home_rounded, tr('होम', 'Home'), HomeScreen(profile: profile, jobs: _jobs, refresh: _refresh, openEarnings: () => setState(() => _index = 3), openBills: () => setState(() => _index = 2))),
      (Icons.handyman_outlined, Icons.handyman_rounded, tr('काम', 'Jobs'), JobsScreen(jobs: _jobs, refresh: _refresh)),
      (Icons.receipt_long_outlined, Icons.receipt_long_rounded, tr('बिल', 'Bills'), const BillBook()),
      (Icons.account_balance_wallet_outlined, Icons.account_balance_wallet_rounded, tr('कमाई', 'Earnings'), const EarningsScreen()),
      (Icons.person_outline_rounded, Icons.person_rounded, tr('प्रोफाइल', 'Profile'), ProfileScreen(profile: profile, refresh: _refresh)),
    ];
    return Scaffold(
      body: KeyedSubtree(key: ValueKey('$_index-${session.language}'), child: tabs[_index].$4),
      bottomNavigationBar: DecoratedBox(
        decoration: const BoxDecoration(border: Border(top: BorderSide(color: MdColors.line))),
        child: NavigationBar(selectedIndex: _index, onDestinationSelected: (i) { setState(() => _index = i); _refresh(); }, destinations: [
          for (final (icon, active, label, _) in tabs) NavigationDestination(icon: Icon(icon), selectedIcon: Icon(active), label: label),
        ]),
      ),
    );
  }
}

class JobsScreen extends StatelessWidget {
  const JobsScreen({super.key, required this.jobs, required this.refresh});
  final List<Json> jobs;
  final Future<void> Function() refresh;
  @override
  Widget build(BuildContext context) {
    final open = jobs.where(activeJob).toList(), past = jobs.where((j) => !activeJob(j)).toList();
    Widget tile(Json j) => JobTile(j, showDriver: true, onTap: () => push<void>(context, JobScreen(j['id'] as String)).then((_) => refresh()));
    return MdPage(title: tr('काम', 'Jobs'), onRefresh: refresh, children: [
      if (jobs.isEmpty) Empty(icon: Icons.handyman_rounded, title: tr('अभी कोई काम नहीं', 'No jobs yet'), text: tr('ऑनलाइन रहें। पास में ट्रक खराब होने पर फोन बजेगा।', 'Stay online. Your phone rings when a truck breaks down nearby.')),
      if (open.isNotEmpty) ...[Text(tr('चालू', 'Open'), style: textOf(context).titleMedium), const SizedBox(height: 10), ...open.map(tile)],
      if (past.isNotEmpty) ...[Heading(tr('पुराने', 'Past')), ...past.map(tile)],
    ]);
  }
}
