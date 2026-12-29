import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'estimate.dart';

final gstinPattern = RegExp(r'^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$');
String cleanGstin(String text) => text.toUpperCase().replaceAll(RegExp('[^A-Z0-9]'), '');

/// Discount, warranty, GST and note: the same on every bill.
class _Extras extends ChangeNotifier {
  _Extras({Json? bill})
      : discount = TextEditingController(text: bill == null || bill['discount_paise'] == 0 ? '' : rupeesText(bill['discount_paise'] as int)),
        note = TextEditingController(text: bill?['note'] as String?),
        buyerGstin = TextEditingController(text: (bill?['buyer'] as Json?)?['gstin'] as String?),
        warranty = bill?['warranty_days'] as int? ?? 0,
        gst = bill?['gst_bps'] as int? ?? 0;
  final TextEditingController discount, note, buyerGstin;
  int warranty, gst;
  String? gstin;

  int get discountPaise => discount.text.trim().isEmpty ? 0 : parseRupees(discount.text) ?? -1;
  bool get valid => discountPaise >= 0 && (gst == 0 || buyerGstin.text.trim().isEmpty || gstinPattern.hasMatch(cleanGstin(buyerGstin.text)));
  Json get body => {
        'discountPaise': discountPaise, 'warrantyDays': warranty, 'gstBps': gst,
        if (gst > 0 && buyerGstin.text.trim().isNotEmpty) 'buyerGstin': cleanGstin(buyerGstin.text), if (note.text.trim().isNotEmpty) 'note': note.text.trim(),
      };
  void change(VoidCallback edit) {
    edit();
    notifyListeners();
  }

  Future<void> loadGstin() async {
    try {
      final profile = await session.api.get('/mechanic/profile') as Json;
      change(() => gstin = profile['gstin'] as String?);
    } catch (_) {
      // Without it the GST choice stays hidden, which is right for most mechanics.
    }
  }

  @override
  void dispose() {
    discount.dispose();
    note.dispose();
    buyerGstin.dispose();
    super.dispose();
  }

  List<Widget> fields(BuildContext context) => [
        Heading(tr('छूट (वैकल्पिक)', 'Discount (optional)')),
        TextField(controller: discount, keyboardType: TextInputType.number, onChanged: (_) => change(() {}), decoration: InputDecoration(labelText: tr('छूट', 'Discount'), prefixText: '₹ ')),
        Heading(tr('मरम्मत की वारंटी', 'Repair warranty')),
        Pills<int>(value: warranty, onChanged: (v) => change(() => warranty = v), options: [(0, tr('नहीं', 'None')), for (final d in const [7, 15, 30, 90]) (d, tr('$d दिन', '$d days'))]),
        Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 0), child: Text(tr('वारंटी में वही खराबी फिर आए तो मज़दूरी मुफ्त होगी।', 'If the same fault comes back in this time, your labour is free.'), style: textOf(context).bodySmall)),
        if (gstin != null) ...[
          Heading(tr('GST (दाम में शामिल)', 'GST (inside the prices)')),
          Pills<int>(value: gst, onChanged: (v) => change(() => gst = v), options: [(0, tr('GST नहीं', 'No GST')), (500, '5%'), (1800, '18%')]),
          if (gst > 0) Padding(padding: const EdgeInsets.only(top: 12), child: TextField(controller: buyerGstin, maxLength: 20, textCapitalization: TextCapitalization.characters, onChanged: (_) => change(() {}), decoration: InputDecoration(labelText: tr('ग्राहक का GSTIN (वैकल्पिक)', 'Customer GSTIN (optional)'), counterText: ''))),
        ],
        const SizedBox(height: 20),
        TextField(controller: note, minLines: 2, maxLines: 4, maxLength: 500, decoration: InputDecoration(labelText: tr('बिल पर नोट', 'Note on the bill'), counterText: '')),
      ];
}

/// The bill for an app job. Lines come from the approved estimate; the mechanic can only bring the total down.
class JobBillForm extends StatefulWidget {
  const JobBillForm(this.job, {super.key});
  final Job job;
  @override
  State<JobBillForm> createState() => _JobBillFormState();
}

class _JobBillFormState extends State<JobBillForm> {
  late final _extras = _Extras(bill: widget.job.invoice)..loadGstin();
  @override
  void dispose() {
    _extras.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: _extras, builder: (context, _) {
        final e = widget.job.estimate!;
        final total = (e['total_paise'] as int) - (_extras.discountPaise < 0 ? 0 : _extras.discountPaise);
        return MdPage(
          title: widget.job.invoice == null ? tr('बिल बनाएं', 'Make the bill') : tr('बिल बदलें', 'Change the bill'),
          bottom: Column(mainAxisSize: MainAxisSize.min, children: [
            DetailRow(tr('बिल की रकम', 'Bill total'), money(total), strong: true),
            const SizedBox(height: 8),
            ActionButton(label: tr('बिल भेजें', 'Send the bill'), icon: Icons.send_rounded, action: !_extras.valid || total < 0 ? null : () async {
              await session.api.post('/jobs/${widget.job.id}/bill', _extras.body);
              if (context.mounted) Navigator.pop(context);
            }),
          ]),
          children: [
            Text(tr('मंज़ूर हुआ खर्च', 'Approved cost'), style: textOf(context).titleMedium), const SizedBox(height: 10),
            EstimateCard(e),
            const SizedBox(height: 10),
            Notice(tr('इससे ज़्यादा लेने के लिए नया अनुमान और ग्राहक की मंज़ूरी चाहिए।', 'To charge more than this you need a new estimate and the customer\'s approval.')),
            ..._extras.fields(context),
          ],
        );
      });
}

class _Line {
  _Line({this.labour = false, String name = '', String price = ''}) : name = TextEditingController(text: name), price = TextEditingController(text: price);
  final bool labour;
  final TextEditingController name, price;
  int quantity = 1;
  int get total => (parseRupees(price.text) ?? 0) * quantity;
  bool get valid => name.text.trim().isNotEmpty && parseRupees(price.text) != null;
  void dispose() {
    name.dispose();
    price.dispose();
  }
}

/// A bill for the mechanic's own customer, who did not come through the app.
class OwnBillForm extends StatefulWidget {
  const OwnBillForm({super.key});
  @override
  State<OwnBillForm> createState() => _OwnBillFormState();
}

class _OwnBillFormState extends State<OwnBillForm> {
  final _name = TextEditingController(), _phone = TextEditingController(), _truck = TextEditingController();
  final _extras = _Extras()..loadGstin();
  late final _lines = [_Line(labour: true, name: tr('मज़दूरी', 'Labour'))];
  List<Json> _saved = const [];
  String? _paid;

  @override
  void initState() {
    super.initState();
    _extras.addListener(() { if (mounted) setState(() {}); });
    session.api.get('/mechanic/parts').then((v) { if (mounted) setState(() => _saved = (v as List).cast<Json>()); }, onError: (_) {});
  }

  @override
  void dispose() {
    for (final c in [_name, _phone, _truck]) {
      c.dispose();
    }
    for (final l in _lines) {
      l.dispose();
    }
    _extras.dispose();
    super.dispose();
  }

  void _add(_Line line) => setState(() => _lines.add(line));

  @override
  Widget build(BuildContext context) {
    final used = _lines.where((l) => l.price.text.trim().isNotEmpty || !l.labour).toList();
    final total = used.fold(0, (sum, l) => sum + l.total) - (_extras.discountPaise < 0 ? 0 : _extras.discountPaise);
    final phoneOk = _phone.text.isEmpty || RegExp(r'^[6-9]\d{9}$').hasMatch(_phone.text);
    final ready = _name.text.trim().isNotEmpty && phoneOk && used.isNotEmpty && used.every((l) => l.valid) && _extras.valid && total > 0;
    return MdPage(
      title: tr('नया बिल', 'New bill'),
      bottom: Column(mainAxisSize: MainAxisSize.min, children: [
        DetailRow(tr('कुल', 'Total'), money(total < 0 ? 0 : total), strong: true), const SizedBox(height: 8),
        ActionButton(label: tr('बिल बनाएं', 'Make the bill'), icon: Icons.receipt_long_rounded, action: !ready ? null : () async {
          await session.api.post('/mechanic/bills', {
            'buyerName': _name.text.trim(), if (_phone.text.isNotEmpty) 'buyerPhone': _phone.text, if (_truck.text.trim().isNotEmpty) 'registration': _truck.text.toUpperCase().replaceAll(RegExp('[^A-Z0-9]'), ''),
            'items': [for (final l in used) {'name': l.name.text.trim(), 'quantity': l.quantity, 'unitPaise': parseRupees(l.price.text), 'labour': l.labour}], 'paid': ?_paid, ..._extras.body,
          });
          if (context.mounted) Navigator.pop(context, true);
        }),
      ]),
      children: [
        TextField(controller: _name, maxLength: 100, textCapitalization: TextCapitalization.words, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('ग्राहक का नाम', 'Customer name'), counterText: '')),
        const SizedBox(height: 12),
        TextField(controller: _phone, keyboardType: TextInputType.phone, maxLength: 10, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('मोबाइल (वैकल्पिक)', 'Mobile (optional)'), prefixText: '+91  ', counterText: '')),
        const SizedBox(height: 12),
        TextField(controller: _truck, maxLength: 14, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: tr('गाड़ी नंबर (वैकल्पिक)', 'Vehicle number (optional)'), counterText: '')),
        Heading(tr('काम और पार्ट्स', 'Work and parts')),
        for (final (i, l) in _lines.indexed) Padding(key: ObjectKey(l), padding: const EdgeInsets.only(bottom: 10), child: Panel(padding: const EdgeInsets.all(12), child: Column(children: [
          Row(children: [
            Expanded(child: TextField(controller: l.name, maxLength: 80, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: l.labour ? tr('काम', 'Work') : tr('पार्ट का नाम', 'Part name'), counterText: ''))),
            IconButton(tooltip: tr('हटाएं', 'Remove'), onPressed: () { setState(() => _lines.removeAt(i)); WidgetsBinding.instance.addPostFrameCallback((_) => l.dispose()); }, icon: const Icon(Icons.close_rounded)),
          ]),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: TextField(controller: l.price, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: l.labour ? tr('मज़दूरी की रकम', 'Labour amount') : tr('एक का दाम', 'Price each'), prefixText: '₹ '))),
            if (!l.labour) ...[
              IconButton(tooltip: tr('कम करें', 'Fewer'), onPressed: l.quantity > 1 ? () => setState(() => l.quantity--) : null, icon: const Icon(Icons.remove_circle_outline_rounded)),
              Text('${l.quantity}', style: textOf(context).titleLarge),
              IconButton(tooltip: tr('बढ़ाएं', 'More'), onPressed: l.quantity < 99 ? () => setState(() => l.quantity++) : null, icon: const Icon(Icons.add_circle_outline_rounded)),
            ],
          ]),
        ]))),
        SavedParts(_saved, skip: {for (final l in _lines) l.name.text.trim().toLowerCase()}, onPick: (p) => _add(_Line(name: p['name'] as String, price: rupeesText(p['unit_paise'] as int)))),
        Row(children: [
          Expanded(child: OutlinedButton.icon(onPressed: () => _add(_Line()), icon: const Icon(Icons.add_rounded), label: Text(tr('पार्ट जोड़ें', 'Add part')))), const SizedBox(width: 10),
          Expanded(child: OutlinedButton.icon(onPressed: () => _add(_Line(labour: true)), icon: const Icon(Icons.add_rounded), label: Text(tr('काम जोड़ें', 'Add work')))),
        ]),
        Heading(tr('पैसे मिले?', 'Paid?')),
        Pills<String?>(value: _paid, onChanged: (v) => setState(() => _paid = v), options: [(null, tr('बाकी है', 'Not yet')), ('cash', tr('नकद मिला', 'Cash')), ('upi', tr('UPI मिला', 'UPI'))]),
        ..._extras.fields(context),
      ],
    );
  }
}

/// What is printed at the top of every bill.
class BillDetailsScreen extends StatefulWidget {
  const BillDetailsScreen({super.key, required this.profile});
  final Json profile;
  @override
  State<BillDetailsScreen> createState() => _BillDetailsScreenState();
}

class _BillDetailsScreenState extends State<BillDetailsScreen> {
  late final _address = TextEditingController(text: widget.profile['address'] as String?), _gstin = TextEditingController(text: widget.profile['gstin'] as String?);
  @override
  void dispose() {
    _address.dispose();
    _gstin.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final gstin = cleanGstin(_gstin.text);
    return MdPage(
      title: tr('बिल की जानकारी', 'Bill details'),
      bottom: ActionButton(label: tr('सेव करें', 'Save'), action: gstin.isNotEmpty && !gstinPattern.hasMatch(gstin) ? null : () async {
        await session.api.patch('/mechanic/profile', {'address': _address.text.trim().isEmpty ? null : _address.text.trim(), 'gstin': gstin.isEmpty ? null : gstin});
        if (context.mounted) Navigator.pop(context);
      }),
      children: [
        Text(tr('यह जानकारी हर बिल के ऊपर दिखेगी।', 'This is shown at the top of every bill.'), style: textOf(context).bodyLarge), const SizedBox(height: 18),
        TextField(controller: _address, minLines: 2, maxLines: 3, maxLength: 200, decoration: InputDecoration(labelText: tr('दुकान का पता', 'Shop address'), counterText: '')), const SizedBox(height: 14),
        TextField(controller: _gstin, maxLength: 20, textCapitalization: TextCapitalization.characters, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('GST नंबर (हो तो)', 'GST number (if you have one)'), hintText: '06ABCDE1234F1Z5', counterText: '')), const SizedBox(height: 14),
        Notice(tr('GST नंबर न हो तो खाली छोड़ दें। बिल फिर भी बनेगा।', 'Leave it empty if you are not registered. You can still make bills.')),
      ],
    );
  }
}
