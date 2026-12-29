import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'expenses.dart';

class EarningsScreen extends StatelessWidget {
  const EarningsScreen({super.key});
  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/mechanic/earnings') as Json,
        builder: (context, e, reload) {
          final days = (e['days'] as List).cast<Json>(), ledger = (e['ledger'] as List).cast<Json>();
          final due = e['due_paise'] as num;
          return MdPage(title: tr('कमाई', 'Earnings'), onRefresh: reload, children: [
            Panel(color: MdColors.greenDark, border: false, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('इस हफ्ते', 'This week'), style: textOf(context).bodyLarge?.copyWith(color: Colors.white70)),
              Text(money(e['week_paise'] as num), style: textOf(context).displaySmall?.copyWith(color: Colors.white)),
              const SizedBox(height: 18),
              _Bars(days),
            ])),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: _Total(tr('आज', 'Today'), e['today_paise'] as num)), const SizedBox(width: 12),
              Expanded(child: _Total(tr('इस महीने', 'This month'), e['month_paise'] as num)),
            ]),
            const SizedBox(height: 12),
            if (due < 0) Panel(color: MdColors.greenSoft, border: false, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [Expanded(child: Text(tr('कंपनी से मिलने हैं', 'The company owes you'), style: textOf(context).titleMedium)), Text(money(-due), style: textOf(context).titleLarge)]),
              const SizedBox(height: 4),
              Text(tr('ग्राहकों के ऑनलाइन दिए पैसे, कमीशन काटकर। यह आपकी UPI आईडी पर आएंगे।', 'Money customers paid online, less commission. It is sent to your UPI ID.'), style: textOf(context).bodyMedium),
            ]))
            else Panel(color: due > 0 ? MdColors.marigoldSoft : MdColors.surface, border: due <= 0, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [Expanded(child: Text(tr('कमीशन बाकी', 'Commission due'), style: textOf(context).titleMedium)), Text(money(due), style: textOf(context).titleLarge)]),
              const SizedBox(height: 4),
              Text(tr('सिर्फ मज़दूरी और आने के खर्च पर लगता है, पार्ट्स पर नहीं। हमारी टीम इसे हर हफ्ते लेगी।', 'Charged on labour and visit fees only, never on parts. Our team collects it every week.'), style: textOf(context).bodyMedium),
            ])),
            const SizedBox(height: 12),
            MonthAccount(e['account'] as Json, (e['expenses'] as List).cast<Json>(), reload: reload),
            if (ledger.isNotEmpty) ...[
              Heading(tr('कंपनी के साथ हिसाब', 'Account with the company')),
              Panel(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4), child: Column(children: [
                for (final (i, l) in ledger.indexed) ...[
                  if (i > 0) const Divider(),
                  Padding(padding: const EdgeInsets.symmetric(vertical: 10), child: Row(children: [
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(switch (l['kind']) { 'commission' => tr('कमीशन, काम ${l['number']}', 'Commission, job ${l['number']}'), 'online' => tr('ऑनलाइन भुगतान, काम ${l['number']}', 'Paid online, job ${l['number']}'), 'refund' => tr('ग्राहक को लौटाया, काम ${l['number']}', 'Refunded, job ${l['number']}'), 'payout' => tr('आपको भेजे', 'Sent to you'), 'settlement' => tr('कमीशन दिया', 'Commission paid'), _ => tr('सुधार', 'Adjustment') }, style: textOf(context).bodyLarge),
                      Text([shortDate(parseTime(l['created_at'])!), if (l['note'] != null) l['note']].join(' · '), style: textOf(context).bodySmall),
                    ])),
                    Text(money(-(l['amount_paise'] as num)), style: textOf(context).titleMedium?.copyWith(color: (l['amount_paise'] as num) < 0 ? MdColors.green : MdColors.ink)),
                  ])),
                ],
              ])),
            ],
          ]);
        },
      );
}

class _Total extends StatelessWidget {
  const _Total(this.label, this.paise);
  final String label;
  final num paise;
  @override
  Widget build(BuildContext context) => Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: textOf(context).bodySmall), Text(money(paise), style: textOf(context).titleLarge)]));
}

/// Seven days of earnings. Every bar has its amount above it.
class _Bars extends StatelessWidget {
  const _Bars(this.days);
  final List<Json> days;
  @override
  Widget build(BuildContext context) {
    final most = days.fold<num>(1, (m, d) => (d['paise'] as num) > m ? d['paise'] as num : m);
    const hi = ['सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि', 'रवि'], en = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    return Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
      for (final (i, d) in days.indexed) Expanded(child: Column(children: [
        FittedBox(child: Text(d['paise'] == 0 ? '' : money(((d['paise'] as num) / 100).round() * 100), style: textOf(context).labelMedium?.copyWith(color: Colors.white))),
        const SizedBox(height: 4),
        Container(height: 4 + 88 * (d['paise'] as num) / most, margin: const EdgeInsets.symmetric(horizontal: 5), decoration: BoxDecoration(color: i == days.length - 1 ? MdColors.marigold : Colors.white.withValues(alpha: .45), borderRadius: BorderRadius.circular(5))),
        const SizedBox(height: 6),
        Text(tr(hi[DateTime.parse(d['day'] as String).weekday - 1], en[DateTime.parse(d['day'] as String).weekday - 1]), style: textOf(context).labelMedium?.copyWith(color: Colors.white70)),
      ])),
    ]);
  }
}
