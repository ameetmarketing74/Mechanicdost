import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'documents.dart';
import 'guides.dart';
import 'job_screen.dart';
import 'shell.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key, required this.profile, required this.jobs, required this.refresh, required this.openEarnings, required this.openBills});
  final Json profile;
  final List<Json> jobs;
  final Future<void> Function() refresh;
  final VoidCallback openEarnings, openBills;

  Future<void> _setOnline(BuildContext context, bool online) async {
    try {
      // Asked here, where the reason is clear, instead of at first launch.
      if (online) await currentPosition();
      await session.api.post('/mechanic/online', {'online': online});
    } catch (error) {
      if (context.mounted) showMessage(context, errorText(error));
    }
    await refresh();
  }

  @override
  Widget build(BuildContext context) {
    final online = profile['online'] == true, approved = profile['id_check'] == 'approved', suspended = profile['suspended_at'] != null;
    final holiday = parseTime(profile['holiday_until']);
    final open = jobs.where(activeJob).toList();
    const white = Colors.white;
    return Scaffold(body: RefreshIndicator(onRefresh: refresh, child: ListView(padding: EdgeInsets.zero, children: [
      LightStatusBar(child: AnimatedContainer(
        duration: const Duration(milliseconds: 250),
        decoration: BoxDecoration(color: online ? MdColors.greenDark : const Color(0xFF26352F), borderRadius: const BorderRadius.vertical(bottom: Radius.circular(28))),
        child: SafeArea(bottom: false, child: Padding(padding: const EdgeInsets.fromLTRB(20, 14, 20, 24), child: Column(children: [
          Row(children: [const Logo(light: true, size: 34), const Spacer(), if (session.helpline.isNotEmpty) IconButton(tooltip: tr('हेल्पलाइन', 'Helpline'), onPressed: () => dial(session.helpline), icon: const Icon(Icons.support_agent_rounded, color: white, size: 28))]),
          const SizedBox(height: 18),
          Semantics(
            button: true, toggled: online, label: online ? tr('ऑफलाइन जाएं', 'Go offline') : tr('ऑनलाइन जाएं', 'Go online'), excludeSemantics: true,
            onTap: approved && !suspended ? () => _setOnline(context, !online) : null,
            child: _PowerSwitch(on: online, onTap: approved && !suspended ? () => _setOnline(context, !online) : null),
          ),
          const SizedBox(height: 14),
          Text(online ? tr('आप ऑनलाइन हैं', 'You are online') : tr('आप ऑफलाइन हैं', 'You are offline'), style: textOf(context).headlineMedium?.copyWith(color: white)),
          Text(
            suspended ? tr('आपका खाता रोका गया है। हेल्पलाइन पर बात करें।', 'Your account is on hold. Call the helpline.')
                : !approved ? tr('दस्तावेज़ मंज़ूर होने के बाद काम मिलेगा।', 'Jobs start once your documents are approved.')
                : online ? tr('${profile['radius_km']} किमी के अंदर काम आते ही फोन बजेगा।', 'Your phone rings for jobs within ${profile['radius_km']} km.')
                : holiday != null && holiday.isAfter(DateTime.now()) ? tr('${shortDate(holiday)} तक छुट्टी पर', 'On holiday until ${shortDate(holiday)}')
                : tr('काम पाने के लिए बटन दबाएं।', 'Tap the button to get jobs.'),
            textAlign: TextAlign.center, style: textOf(context).bodyLarge?.copyWith(color: Colors.white.withValues(alpha: .85)),
          ),
        ]))),
      )),
      Padding(padding: const EdgeInsets.fromLTRB(16, 16, 16, 28), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Announcements(),
        for (final j in open) Padding(padding: const EdgeInsets.only(bottom: 12), child: Panel(color: MdColors.marigoldSoft, border: false, onTap: () => push<void>(context, JobScreen(j['id'] as String)).then((_) => refresh()), child: Row(children: [
          FaultArt(j['fault'] as String, size: 52), const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(jobStep(j['status'] as String), style: textOf(context).titleLarge), Text('${plate(j['registration'] as String)} · ${faultName(j['fault'] as String)}', style: textOf(context).bodyMedium)])),
          const Icon(Icons.arrow_forward_rounded),
        ]))),
        if (!approved) ...[_DocumentsCard(profile: profile, refresh: refresh), const SizedBox(height: 12)],
        _Today(onTap: openEarnings),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: _Stat(Icons.star_rounded, (profile['rating_count'] as int) > 0 ? (profile['rating_avg'] as num).toStringAsFixed(1) : '–', tr('${profile['rating_count']} रेटिंग', '${profile['rating_count']} ratings'))),
          const SizedBox(width: 12),
          Expanded(child: _Stat(Icons.task_alt_rounded, '${profile['jobs_completed']}', tr('काम पूरे', 'jobs done'))),
        ]),
        const SizedBox(height: 12),
        Panel(onTap: openBills, child: Row(children: [
          const CircleAvatar(radius: 26, backgroundColor: MdColors.greenSoft, child: Icon(Icons.receipt_long_rounded, color: MdColors.green, size: 28)), const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('बिल बनाएं', 'Make a bill'), style: textOf(context).titleMedium),
            Text(tr('अपने किसी भी ग्राहक के लिए, बिना कमीशन', 'For any customer of yours, no commission'), style: textOf(context).bodySmall),
          ])),
          const Icon(Icons.chevron_right_rounded),
        ])),
        Heading(tr('सीखें', 'Learn')),
        for (final g in guides) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(padding: const EdgeInsets.all(14), onTap: () => push<void>(context, GuideScreen(g)), child: Row(children: [
          CircleAvatar(radius: 22, backgroundColor: MdColors.greenSoft, child: Icon(g.icon, color: MdColors.green)), const SizedBox(width: 14),
          Expanded(child: Text(tr(g.titleHi, g.titleEn), style: textOf(context).titleMedium)), const Icon(Icons.chevron_right_rounded),
        ]))),
      ])),
    ])));
  }
}

class _PowerSwitch extends StatelessWidget {
  const _PowerSwitch({required this.on, required this.onTap});
  final bool on;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Container(
        width: 116, height: 116, padding: const EdgeInsets.all(9),
        decoration: BoxDecoration(shape: BoxShape.circle, color: (on ? MdColors.marigold : Colors.white).withValues(alpha: .2)),
        child: Material(shape: const CircleBorder(), clipBehavior: Clip.antiAlias, color: onTap == null ? const Color(0xFF5B6B64) : on ? MdColors.marigold : Colors.white,
            child: InkWell(onTap: onTap, child: Icon(Icons.power_settings_new_rounded, size: 50, color: onTap == null ? Colors.white54 : on ? MdColors.ink : MdColors.green))),
      );
}

class _DocumentsCard extends StatelessWidget {
  const _DocumentsCard({required this.profile, required this.refresh});
  final Json profile;
  final Future<void> Function() refresh;
  @override
  Widget build(BuildContext context) {
    final (title, text) = switch (profile['id_check']) {
      'pending' => (tr('दस्तावेज़ जांच में हैं', 'Checking your documents'), tr('मंज़ूर होते ही ऐप में खबर मिलेगी।', 'We will tell you in the app when this is done.')),
      'refused' => (tr('दस्तावेज़ फिर से भेजें', 'Send your documents again'), tr('कारण देखें और नई फोटो डालें।', 'See the reason and add a new photo.')),
      _ => (tr('पहचान पत्र डालें', 'Add your ID documents'), tr('एक पहचान पत्र और एक पते का सबूत।', 'One photo ID and one address proof.')),
    };
    return Panel(onTap: () => push<void>(context, const DocumentsScreen()).then((_) => refresh()), color: MdColors.marigoldSoft, border: false, child: Row(children: [
      const Icon(Icons.badge_rounded, size: 34, color: MdColors.amberText), const SizedBox(width: 14),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: textOf(context).titleMedium), Text(text, style: textOf(context).bodyMedium)])),
      const Icon(Icons.chevron_right_rounded),
    ]));
  }
}

/// Today's money, kept quiet when it cannot be loaded.
class _Today extends StatelessWidget {
  const _Today({required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
        future: session.api.get('/mechanic/earnings'),
        builder: (context, snapshot) {
          final e = snapshot.data as Json?;
          return Panel(onTap: onTap, child: Row(children: [
            const CircleAvatar(radius: 26, backgroundColor: MdColors.greenSoft, child: Icon(Icons.currency_rupee_rounded, color: MdColors.green, size: 28)), const SizedBox(width: 14),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('आज की कमाई', 'Earned today'), style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted)),
              Text(e == null ? '…' : money(e['today_paise'] as num), style: textOf(context).headlineMedium),
            ])),
            if (e != null) Column(crossAxisAlignment: CrossAxisAlignment.end, children: [Text(tr('इस हफ्ते', 'This week'), style: textOf(context).bodySmall), Text(money(e['week_paise'] as num), style: textOf(context).titleMedium)]),
          ]));
        },
      );
}

class _Stat extends StatelessWidget {
  const _Stat(this.icon, this.value, this.label);
  final IconData icon;
  final String value, label;
  @override
  Widget build(BuildContext context) => Panel(child: Row(children: [
        Icon(icon, color: MdColors.marigold, size: 30), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(value, style: textOf(context).titleLarge), Text(label, style: textOf(context).bodySmall)])),
      ]));
}
