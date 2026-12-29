import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'bill_form.dart';

/// Every bill the mechanic has made, from the app and for their own customers, with what is still owed.
class BillBook extends StatefulWidget {
  const BillBook({super.key});
  @override
  State<BillBook> createState() => _BillBookState();
}

class _BillBookState extends State<BillBook> {
  bool _due = false;

  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () async => await session.api.get('/mechanic/bills') as List<dynamic>,
        builder: (context, data, reload) {
          final bills = data.cast<Json>();
          final open = bills.where((b) => b['paid'] != true && b['void'] != true).toList();
          final owed = open.fold<num>(0, (sum, b) => sum + (b['total_paise'] as num));
          final now = DateTime.now();
          final month = bills.where((b) { final d = parseTime(b['issued_at'])!; return b['void'] != true && d.year == now.year && d.month == now.month; }).fold<num>(0, (sum, b) => sum + (b['total_paise'] as num));
          final shown = _due ? open : bills;
          return MdPage(
            title: tr('बिल बुक', 'Bill book'), onRefresh: reload,
            bottom: ActionButton(label: tr('नया बिल बनाएं', 'Make a new bill'), icon: Icons.add_rounded, action: () async {
              if (await push<bool>(context, const OwnBillForm()) ?? false) await reload();
            }),
            children: [
              Panel(color: MdColors.greenDark, border: false, child: Row(children: [
                for (final (label, value) in [(tr('लेना बाकी', 'Still to collect'), owed), (tr('इस महीने के बिल', 'Billed this month'), month)])
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: textOf(context).bodyMedium?.copyWith(color: Colors.white)), Text(money(value), style: textOf(context).headlineMedium?.copyWith(color: Colors.white))])),
              ])),
              const SizedBox(height: 14),
              Pills<bool>(value: _due, onChanged: (v) => setState(() => _due = v), options: [(false, tr('सभी', 'All')), (true, tr('बाकी (${open.length})', 'Due (${open.length})'))]),
              const SizedBox(height: 14),
              if (shown.isEmpty) Empty(icon: Icons.receipt_long_rounded, title: _due ? tr('कुछ बाकी नहीं', 'Nothing is due') : tr('अभी कोई बिल नहीं', 'No bills yet'), text: tr('दुकान पर आए ग्राहक का बिल भी यहीं बनाएं और WhatsApp पर भेजें।', 'Make bills for customers at your shop too, and send them on WhatsApp.')),
              for (final b in shown) Padding(padding: const EdgeInsets.only(bottom: 10), child: _Tile(b, onTap: () => push<bool>(context, _BillPage(b)).then((changed) async { if (changed ?? false) await reload(); }))),
            ],
          );
        },
      );
}

class _Tile extends StatelessWidget {
  const _Tile(this.bill, {required this.onTap});
  final Json bill;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Panel(padding: const EdgeInsets.all(14), onTap: onTap, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Expanded(child: Text('${(bill['buyer'] as Json)['name'] ?? tr('ग्राहक', 'Customer')}', style: textOf(context).titleMedium)), Text(money(bill['total_paise'] as num), style: textOf(context).titleMedium)]),
        Text([bill['number'], if (bill['registration'] != null) plate(bill['registration'] as String), shortDate(parseTime(bill['issued_at'])!)].join(' · '), style: textOf(context).bodySmall),
        const SizedBox(height: 8),
        Wrap(spacing: 6, runSpacing: 6, children: [
          if (bill['void'] == true) Tag.quiet(tr('रद्द', 'Cancelled')) else if (bill['refunded'] == true) Tag.quiet(tr('लौटाया गया', 'Refunded')) else if (bill['paid'] == true) Tag(bill['paid_method'] == 'cash' ? tr('नकद मिला', 'Paid in cash') : bill['paid_method'] == 'online' ? tr('ऑनलाइन मिला', 'Paid online') : bill['paid_method'] == 'upi' ? tr('UPI मिला', 'Paid by UPI') : tr('पूरा', 'Settled'), icon: Icons.check_rounded) else Tag.warn(tr('पैसे बाकी', 'Payment due')),
          if (bill['job_id'] != null) Tag.quiet(tr('ऐप का काम', 'App job')),
        ]),
      ]));
}

class _BillPage extends StatelessWidget {
  const _BillPage(this.bill);
  final Json bill;
  @override
  Widget build(BuildContext context) {
    final own = bill['job_id'] == null, open = bill['paid'] != true && bill['void'] != true;
    final phone = bill['buyer_phone'] as String?;
    Future<void> change(Json body) async {
      await session.api.patch('/mechanic/bills/${bill['id']}', body);
      if (context.mounted) Navigator.pop(context, true);
    }
    return BillScreen(
      bill,
      bottom: own && open ? Row(children: [
        Expanded(child: ActionButton(outlined: true, icon: Icons.payments_rounded, label: tr('नकद मिला', 'Got cash'), action: () => change({'paid': 'cash'}))), const SizedBox(width: 10),
        Expanded(child: ActionButton(icon: Icons.check_circle_rounded, label: tr('UPI मिला', 'Got UPI'), action: () => change({'paid': 'upi'}))),
      ]) : null,
      children: [
        if (own && open && phone != null) Padding(padding: const EdgeInsets.only(top: 10), child: ActionButton(outlined: true, icon: Icons.chat_rounded, color: MdColors.green, label: tr('WhatsApp पर याद दिलाएं', 'Remind on WhatsApp'), action: () async {
          final opened = await whatsApp(phone, billMessage(bill));
          if (!opened && context.mounted) showMessage(context, tr('WhatsApp नहीं खुला।', 'Could not open WhatsApp.'));
        })),
        if (own && bill['void'] != true) TextButton(style: TextButton.styleFrom(foregroundColor: MdColors.red), onPressed: () async {
          if (!await confirm(context, tr('यह बिल रद्द करें?', 'Cancel this bill?'), tr('यह बिल बुक में "रद्द" लिखकर बना रहेगा।', 'It stays in your bill book, marked as cancelled.'), tr('बिल रद्द करें', 'Cancel the bill'), danger: true)) return;
          try {
            await change({'void': true});
          } catch (error) {
            if (context.mounted) showMessage(context, errorText(error));
          }
        }, child: Text(tr('बिल रद्द करें', 'Cancel the bill'))),
      ],
    );
  }
}
