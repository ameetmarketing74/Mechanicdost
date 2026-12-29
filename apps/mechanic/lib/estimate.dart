import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

class _Part {
  _Part({String name = '', String price = '', this.quantity = 1, this.photoId, this.billId})
      : name = TextEditingController(text: name), price = TextEditingController(text: price);
  final TextEditingController name, price;
  int quantity;
  String? photoId, billId;
  bool get valid => name.text.trim().isNotEmpty && parseRupees(price.text) != null;
  int get total => (parseRupees(price.text) ?? 0) * quantity;
  void dispose() {
    name.dispose();
    price.dispose();
  }
}

/// Labour and parts. The visit and night fees come from the server's rate card.
class EstimateScreen extends StatefulWidget {
  const EstimateScreen({super.key, required this.job});
  final Job job;
  @override
  State<EstimateScreen> createState() => _EstimateScreenState();
}

class _EstimateScreenState extends State<EstimateScreen> {
  late final _old = widget.job.estimate;
  late final _labour = TextEditingController(text: _old == null ? '' : rupeesText(_old['labour_paise'] as int));
  late final _note = TextEditingController(text: _old?['note'] as String?);
  late final List<_Part> _parts = [
    for (final p in ((_old?['parts'] ?? const []) as List).cast<Json>())
      _Part(name: p['name'] as String, price: rupeesText(p['unit_paise'] as int), quantity: p['quantity'] as int, photoId: p['photo_id'] as String?, billId: p['bill_id'] as String?),
  ];

  late final _free = widget.job.data['free_repair'] == true;
  List<Json> _saved = const [];

  @override
  void initState() {
    super.initState();
    if (_free) _labour.text = '0';
    session.api.get('/mechanic/parts').then((v) { if (mounted) setState(() => _saved = (v as List).cast<Json>()); }, onError: (_) {});
  }

  @override
  void dispose() {
    _labour.dispose();
    _note.dispose();
    for (final p in _parts) {
      p.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final job = widget.job;
    final fees = (job.data['visit_fee_paise'] as int) + (job.data['night_fee_paise'] as int);
    final labour = parseRupees(_labour.text);
    final total = (labour ?? 0) + _parts.fold(0, (sum, p) => sum + p.total) + fees;
    final ready = labour != null && _parts.every((p) => p.valid);
    Future<String> upload(PickedFile f, String kind) => session.api.upload(f.bytes, f.type, kind, jobId: job.id);

    return MdPage(
      title: _old == null ? tr('खर्च का अनुमान', 'Estimate') : tr('नया अनुमान', 'New estimate'),
      bottom: Column(mainAxisSize: MainAxisSize.min, children: [
        DetailRow(tr('कुल', 'Total'), money(total), strong: true),
        const SizedBox(height: 8),
        ActionButton(label: tr('मंज़ूरी के लिए भेजें', 'Send for approval'), icon: Icons.send_rounded, action: !ready ? null : () async {
          await session.api.post('/jobs/${job.id}/estimate', {
            'labourPaise': labour, if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
            'parts': [for (final p in _parts) {'name': p.name.text.trim(), 'quantity': p.quantity, 'unitPaise': parseRupees(p.price.text), 'photoId': ?p.photoId, 'billId': ?p.billId}],
          });
          if (context.mounted) Navigator.pop(context);
        }),
      ]),
      children: [
        if (_old != null) ...[Notice(tr('खर्च ज़्यादा बढ़ने पर ग्राहक की नई मंज़ूरी लगेगी।', 'A large increase needs the customer\'s approval again.')), const SizedBox(height: 14)],
        if (_free) Notice(tr('वारंटी में मज़दूरी और आने का खर्च नहीं लगता। सिर्फ नए पार्ट्स जोड़ें।', 'Labour and visit are free under your warranty. Add only new parts.'), title: tr('वारंटी का काम', 'Warranty job'), icon: Icons.verified_rounded)
        else TextField(controller: _labour, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), style: textOf(context).headlineMedium, decoration: InputDecoration(labelText: tr('मज़दूरी', 'Labour'), prefixText: '₹ ')),
        if (!_free && job.data['labour_min_paise'] != null) Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 0), child: Text(tr('आम तौर पर ${money(job.data['labour_min_paise'] as num)} – ${money(job.data['labour_max_paise'] as num)}', 'Usually ${money(job.data['labour_min_paise'] as num)} – ${money(job.data['labour_max_paise'] as num)}'), style: textOf(context).bodySmall)),
        Heading(tr('पार्ट्स', 'Parts'), trailing: TextButton.icon(onPressed: () => setState(() => _parts.add(_Part())), icon: const Icon(Icons.add_rounded), label: Text(tr('जोड़ें', 'Add')))),
        if (_parts.isEmpty) Text(tr('पार्ट लगे तो यहां जोड़ें। फोटो और बिल बाद में भी डाल सकते हैं।', 'Add any parts here. You can add the photo and bill later.'), style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted)),
        SavedParts(_saved, skip: {for (final p in _parts) p.name.text.trim().toLowerCase()}, onPick: (p) => setState(() => _parts.add(_Part(name: p['name'] as String, price: rupeesText(p['unit_paise'] as int))))),
        for (final (i, p) in _parts.indexed) Padding(key: ObjectKey(p), padding: const EdgeInsets.only(bottom: 12), child: Panel(child: Column(children: [
          Row(children: [
            Expanded(child: TextField(controller: p.name, maxLength: 80, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('पार्ट का नाम', 'Part name'), counterText: ''))),
            IconButton(tooltip: tr('हटाएं', 'Remove'), onPressed: () { setState(() => _parts.removeAt(i)); WidgetsBinding.instance.addPostFrameCallback((_) => p.dispose()); }, icon: const Icon(Icons.close_rounded)),
          ]),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(child: TextField(controller: p.price, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('एक का दाम', 'Price each'), prefixText: '₹ '))),
            IconButton(tooltip: tr('कम करें', 'Fewer'), onPressed: p.quantity > 1 ? () => setState(() => p.quantity--) : null, icon: const Icon(Icons.remove_circle_outline_rounded)),
            Text('${p.quantity}', style: textOf(context).titleLarge),
            IconButton(tooltip: tr('बढ़ाएं', 'More'), onPressed: p.quantity < 99 ? () => setState(() => p.quantity++) : null, icon: const Icon(Icons.add_circle_outline_rounded)),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            PartPhoto(id: p.photoId, label: tr('पार्ट', 'Part'), onPicked: (f) async { final id = await upload(f, 'part'); if (mounted) setState(() => p.photoId = id); }), const SizedBox(width: 10),
            PartPhoto(id: p.billId, label: tr('बिल', 'Bill'), onPicked: (f) async { final id = await upload(f, 'part_bill'); if (mounted) setState(() => p.billId = id); }),
            const Spacer(), Text(money(p.total), style: textOf(context).titleLarge),
          ]),
        ]))),
        Heading(tr('ऐप से जुड़ने वाला खर्च', 'Added by the app')),
        Panel(child: Column(children: [
          DetailRow(tr('आने का खर्च', 'Visit fee'), money(job.data['visit_fee_paise'] as num)),
          if (job.data['night_fee_paise'] != 0) DetailRow(tr('रात का खर्च', 'Night fee'), money(job.data['night_fee_paise'] as num)),
        ])),
        const SizedBox(height: 16),
        TextField(controller: _note, minLines: 2, maxLines: 5, maxLength: 1000, decoration: InputDecoration(labelText: tr('ग्राहक के लिए नोट', 'Note for the customer'), counterText: '')),
      ],
    );
  }
}

class PartPhoto extends StatelessWidget {
  const PartPhoto({super.key, required this.id, required this.label, required this.onPicked});
  final String? id;
  final String label;
  final Future<void> Function(PickedFile) onPicked;
  @override
  Widget build(BuildContext context) => id != null ? ServerImage(id!, size: 72) : PhotoAdder(label: label, size: 72, onPicked: onPicked);
}

/// An amount for a text box: 450, or 450.50 when there are paise.
String rupeesText(int paise) => paise % 100 == 0 ? '${paise ~/ 100}' : (paise / 100).toStringAsFixed(2);

/// Parts used before, with their last price. One tap adds them.
class SavedParts extends StatelessWidget {
  const SavedParts(this.parts, {super.key, required this.onPick, this.skip = const {}});
  final List<Json> parts;
  final Set<String> skip;
  final ValueChanged<Json> onPick;
  @override
  Widget build(BuildContext context) {
    final left = parts.where((p) => !skip.contains((p['name'] as String).toLowerCase())).take(6).toList();
    return left.isEmpty ? const SizedBox.shrink() : Padding(padding: const EdgeInsets.only(top: 6, bottom: 14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(tr('पहले लगाए पार्ट्स', 'Parts you used before'), style: textOf(context).bodySmall), const SizedBox(height: 8),
      Wrap(spacing: 8, runSpacing: 8, children: [for (final p in left) ActionChip(avatar: const Icon(Icons.add_rounded, size: 18, color: MdColors.green), label: Text('${p['name']} · ${money(p['unit_paise'] as num)}'), onPressed: () => onPick(p))]),
    ]));
  }
}
