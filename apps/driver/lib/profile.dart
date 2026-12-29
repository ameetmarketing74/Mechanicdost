import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'bills.dart';
import 'shell.dart';
import 'vehicle_form.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final me = session.me ?? const {};
    final fleet = me['fleet'] as Json?;
    return MdPage(title: tr('प्रोफाइल', 'Profile'), children: [
      Panel(child: Row(children: [
        CircleAvatar(radius: 30, backgroundColor: MdColors.green, foregroundColor: Colors.white, child: Text(('${me['name'] ?? '?'}').characters.first.toUpperCase(), style: textOf(context).headlineMedium?.copyWith(color: Colors.white, height: 1.1))),
        const SizedBox(width: 14),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${me['name'] ?? ''}', style: textOf(context).titleLarge), Text('${me['phone'] ?? ''}', style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted))])),
        Tag(ownerMode ? tr('मालिक', 'Owner') : tr('ड्राइवर', 'Driver')),
      ])),
      const SizedBox(height: 14),
      Panel(padding: EdgeInsets.zero, child: Column(children: [
        if (ownerMode) ...[
          ListTile(leading: const Icon(Icons.verified_user_rounded), title: Text(tr('मंज़ूरी की सीमा', 'Approval limit')), subtitle: Text(tr('इससे ऊपर का खर्च आपसे पूछकर होगा', 'You are asked before spending more than this')),
              trailing: Text(money(fleet!['approval_limit_paise'] as num), style: textOf(context).titleMedium), onTap: () => _limit(context, fleet)),
          const Divider(),
          ListTile(leading: const Icon(Icons.favorite_rounded), title: Text(tr('पसंदीदा मैकेनिक', 'Preferred mechanics')), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => push<void>(context, const PreferredScreen())),
        ] else
          ListTile(leading: const Icon(Icons.local_shipping_rounded), title: Text(tr('ट्रक जोड़ें', 'Add a truck')), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => push<bool>(context, const VehicleForm())),
        const Divider(),
        ListTile(leading: const Icon(Icons.receipt_long_rounded), title: Text(tr('मिले हुए बिल', 'Bills sent to me')), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => push<void>(context, const ReceivedBillsScreen())),
        const Divider(),
        ListTile(
          leading: const Icon(Icons.swap_horiz_rounded),
          title: Text(ownerMode ? tr('ड्राइवर की तरह इस्तेमाल करें', 'Use as a driver') : fleet != null ? tr('मालिक की तरह इस्तेमाल करें', 'Use as an owner') : tr('मैं ट्रक मालिक भी हूं', 'I also own trucks')),
          trailing: const Icon(Icons.chevron_right_rounded),
          onTap: () async {
            if (fleet == null) {
              final name = await _ask(context, tr('कंपनी या ट्रांसपोर्ट का नाम', 'Company or transport name'));
              if (name == null || name.trim().isEmpty) return;
              try {
                await session.api.put('/fleet', {'name': name.trim()});
              } catch (error) {
                if (context.mounted) showMessage(context, errorText(error));
                return;
              }
            }
            await session.prefs.setString('mode', ownerMode ? 'driver' : 'owner');
            await session.refresh();
          },
        ),
      ])),
      const SizedBox(height: 14),
      const AccountOptions(),
    ]);
  }

  Future<void> _limit(BuildContext context, Json fleet) async {
    final text = await _ask(context, tr('मंज़ूरी की सीमा (₹)', 'Approval limit (₹)'), initial: '${(fleet['approval_limit_paise'] as num) ~/ 100}', number: true);
    final paise = text == null ? null : parseRupees(text);
    if (paise == null) return;
    try {
      await session.api.put('/fleet', {'name': fleet['name'], 'approvalLimitPaise': paise});
      await session.refresh();
    } catch (error) {
      if (context.mounted) showMessage(context, errorText(error));
    }
  }

  Future<String?> _ask(BuildContext context, String title, {String? initial, bool number = false}) {
    final controller = TextEditingController(text: initial);
    return showModalBottomSheet<String>(context: context, isScrollControlled: true, builder: (sheet) => Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 20 + MediaQuery.viewInsetsOf(sheet).bottom),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(title, style: textOf(context).titleLarge), const SizedBox(height: 14),
        TextField(controller: controller, autofocus: true, keyboardType: number ? TextInputType.number : TextInputType.text), const SizedBox(height: 14),
        FilledButton(onPressed: () => Navigator.pop(sheet, controller.text), child: Text(tr('सेव करें', 'Save'))),
      ]),
    ));
  }
}

/// Mechanics the owner trusts are alerted first. Any mechanic from a past job can be added.
class PreferredScreen extends StatelessWidget {
  const PreferredScreen({super.key});
  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/fleet') as Json,
        builder: (context, fleet, reload) {
          final preferred = (fleet['preferred'] as List).cast<Json>();
          final past = (fleet['past_mechanics'] as List).cast<Json>().where((m) => !preferred.any((p) => p['id'] == m['id'])).toList();
          Widget row(Json m, bool on) => Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(padding: const EdgeInsets.fromLTRB(14, 10, 6, 10), child: Row(children: [
            const CircleAvatar(radius: 24, backgroundColor: MdColors.greenSoft, child: Icon(Icons.engineering_rounded, color: MdColors.green)), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(m['name'] as String? ?? '', style: textOf(context).titleMedium),
              Text('${m['garage_name'] ?? ''} · ★ ${m['rating_avg']}', style: textOf(context).bodySmall),
            ])),
            IconButton(tooltip: on ? tr('हटाएं', 'Remove') : tr('पसंद करें', 'Prefer'), iconSize: 30, icon: Icon(on ? Icons.favorite_rounded : Icons.favorite_border_rounded, color: MdColors.red), onPressed: () async {
              try {
                await session.api.put('/fleet/preferred/${m['id']}', {'preferred': !on});
              } catch (error) {
                if (context.mounted) showMessage(context, errorText(error));
              }
              await reload();
            }),
          ])));
          return MdPage(title: tr('पसंदीदा मैकेनिक', 'Preferred mechanics'), children: [
            Notice(tr('आपके ट्रक के लिए पहले इन्हें खबर जाएगी।', 'These mechanics are alerted first for your trucks.')),
            const SizedBox(height: 14),
            for (final m in preferred) row(m, true),
            if (past.isNotEmpty) ...[Heading(tr('पहले काम कर चुके', 'From past jobs')), for (final m in past) row(m, false)],
            if (preferred.isEmpty && past.isEmpty) Empty(icon: Icons.favorite_rounded, title: tr('अभी कोई नहीं', 'Nobody yet'), text: tr('पहले काम के बाद मैकेनिक यहां दिखेंगे।', 'Mechanics appear here after your first job.')),
          ]);
        },
      );
}
