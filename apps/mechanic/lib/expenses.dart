import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

final _kinds = <(String, IconData, String Function())>[
  ('parts', Icons.settings_rounded, () => tr('पार्ट्स खरीदे', 'Parts bought')), ('fuel', Icons.local_gas_station_rounded, () => tr('पेट्रोल', 'Fuel')),
  ('tools', Icons.handyman_rounded, () => tr('औज़ार', 'Tools')), ('food', Icons.restaurant_rounded, () => tr('खाना-चाय', 'Food and tea')),
  ('rent', Icons.store_rounded, () => tr('दुकान का किराया', 'Shop rent')), ('other', Icons.more_horiz_rounded, () => tr('दूसरा', 'Other')),
];

/// What came in and went out this month, and what is left.
class MonthAccount extends StatelessWidget {
  const MonthAccount(this.account, this.expenses, {super.key, required this.reload});
  final Json account;
  final List<Json> expenses;
  final Future<void> Function() reload;
  @override
  Widget build(BuildContext context) {
    num v(String key) => account['${key}_paise'] as num;
    final left = v('app') + v('own') - v('commission') - v('expense');
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Heading(tr('इस महीने का हिसाब', 'This month\'s account'), trailing: TextButton.icon(onPressed: () async { if (await push<bool>(context, const ExpenseForm()) ?? false) await reload(); }, icon: const Icon(Icons.add_rounded), label: Text(tr('खर्च जोड़ें', 'Add expense')))),
      Panel(child: Column(children: [
        DetailRow(tr('ऐप के काम', 'App jobs'), money(v('app'))), DetailRow(tr('अपने ग्राहक', 'Own customers'), money(v('own'))),
        DetailRow(tr('कमीशन', 'Commission'), money(-v('commission'))), DetailRow(tr('खर्च', 'Expenses'), money(-v('expense'))),
        const Padding(padding: EdgeInsets.symmetric(vertical: 6), child: Divider()),
        DetailRow(tr('बचा', 'Left with you'), money(left), strong: true),
      ])),
      if (expenses.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Panel(padding: const EdgeInsets.fromLTRB(16, 4, 4, 4), child: Column(children: [
        for (final (i, e) in expenses.take(8).indexed) ...[
          if (i > 0) const Divider(),
          Row(children: [
            Icon(_kinds.firstWhere((k) => k.$1 == e['kind']).$2, color: MdColors.green, size: 22), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(_kinds.firstWhere((k) => k.$1 == e['kind']).$3(), style: textOf(context).bodyLarge),
              Text([shortDate(DateTime.parse(e['spent_on'] as String)), if (e['note'] != null) e['note']].join(' · '), style: textOf(context).bodySmall),
            ])),
            Text(money(e['amount_paise'] as num), style: textOf(context).titleMedium),
            IconButton(tooltip: tr('हटाएं', 'Remove'), icon: const Icon(Icons.close_rounded, size: 20), onPressed: () async {
              if (!await confirm(context, tr('यह खर्च हटाएं?', 'Remove this expense?'), money(e['amount_paise'] as num), tr('हटाएं', 'Remove'), danger: true)) return;
              try { await session.api.delete('/mechanic/expenses/${e['id']}'); } catch (error) { if (context.mounted) showMessage(context, errorText(error)); }
              await reload();
            }),
          ]),
        ],
      ]))),
    ]);
  }
}

class ExpenseForm extends StatefulWidget {
  const ExpenseForm({super.key});
  @override
  State<ExpenseForm> createState() => _ExpenseFormState();
}

class _ExpenseFormState extends State<ExpenseForm> {
  final _amount = TextEditingController(), _note = TextEditingController();
  String _kind = 'parts';
  DateTime _on = DateTime.now();
  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final paise = parseRupees(_amount.text) ?? 0;
    return MdPage(
      title: tr('खर्च जोड़ें', 'Add an expense'),
      bottom: ActionButton(label: tr('सेव करें', 'Save'), action: paise <= 0 ? null : () async {
        await session.api.post('/mechanic/expenses', {'kind': _kind, 'amountPaise': paise, 'spentOn': isoDay(_on), if (_note.text.trim().isNotEmpty) 'note': _note.text.trim()});
        if (context.mounted) Navigator.pop(context, true);
      }),
      children: [
        TextField(controller: _amount, autofocus: true, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), style: textOf(context).headlineMedium, decoration: InputDecoration(labelText: tr('रकम', 'Amount'), prefixText: '₹ ')),
        Heading(tr('किस पर?', 'What for?')),
        Pills<String>(value: _kind, onChanged: (v) => setState(() => _kind = v), options: [for (final (kind, _, name) in _kinds) (kind, name())]),
        const SizedBox(height: 16),
        DateField(label: tr('कब', 'When'), value: _on, first: DateTime(DateTime.now().year - 1), last: DateTime.now(), onChanged: (d) => setState(() => _on = d)),
        const SizedBox(height: 14),
        TextField(controller: _note, maxLength: 200, decoration: InputDecoration(labelText: tr('नोट (वैकल्पिक)', 'Note (optional)'), counterText: '')),
      ],
    );
  }
}
