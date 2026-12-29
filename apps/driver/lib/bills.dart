import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';
import 'package:url_launcher/url_launcher.dart';

String _purpose(String value) => switch (value) {
      'pay' => tr('भुगतान करना है', 'To pay'),
      'refund' => tr('ड्राइवर को लौटाना है', 'Pay the driver back'),
      _ => tr('हिसाब के लिए', 'For your records'),
    };

/// The driver sends a finished job's bill to the truck owner and says what it is for.
class SendBillScreen extends StatefulWidget {
  const SendBillScreen(this.job, {super.key});
  final Job job;
  @override
  State<SendBillScreen> createState() => _SendBillScreenState();
}

class _SendBillScreenState extends State<SendBillScreen> {
  late final _unpaid = widget.job.status == 'completed' && widget.job.payment('job') == null;
  late String _for = _unpaid ? 'pay' : 'refund';
  late final _hasOwner = widget.job.data['fleet_id'] != null;
  final _phone = TextEditingController(text: session.prefs.getString('owner_phone')), _note = TextEditingController();
  @override
  void dispose() {
    _phone.dispose();
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final bill = widget.job.invoice!;
    final ready = _hasOwner || RegExp(r'^[6-9]\d{9}$').hasMatch(_phone.text);
    final note = _note.text.trim();
    Future<void> send() async {
      await session.api.post('/jobs/${widget.job.id}/send-bill', {'purpose': _for, if (!_hasOwner) 'phone': _phone.text, if (note.isNotEmpty) 'note': note});
      if (!_hasOwner) {
        await session.prefs.setString('owner_phone', _phone.text);
        final ask = switch (_for) {
          'pay' => tr('कृपया इस बिल का भुगतान करें।', 'Please pay this bill.'),
          'refund' => tr('मैंने यह बिल भर दिया है। कृपया पैसे लौटा दें।', 'I have paid this bill. Please pay me back.'),
          _ => tr('मरम्मत का बिल, हिसाब के लिए।', 'The repair bill, for your records.'),
        };
        final opened = await whatsApp('91${_phone.text}', '$ask ${plate(bill['registration'] as String?)}\n${billMessage(bill)}${note.isEmpty ? '' : '\n$note'}');
        if (!opened && context.mounted) showMessage(context, tr('WhatsApp नहीं खुला। बिल के पेज से शेयर करें।', 'WhatsApp did not open. Share it from the bill page.'));
      }
      if (context.mounted) Navigator.pop(context, true);
    }
    return MdPage(
      title: tr('मालिक को बिल भेजें', 'Send the bill to the owner'),
      bottom: ActionButton(label: _hasOwner ? tr('मालिक को भेजें', 'Send to the owner') : tr('WhatsApp पर भेजें', 'Send on WhatsApp'), icon: Icons.send_rounded, action: ready ? send : null),
      children: [
        Panel(child: Row(children: [
          const CircleAvatar(radius: 24, backgroundColor: MdColors.greenSoft, child: Icon(Icons.receipt_long_rounded, color: MdColors.green)), const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${bill['number']}', style: textOf(context).titleMedium), Text(plate(bill['registration'] as String?), style: textOf(context).bodySmall)])),
          Text(money(bill['total_paise'] as num), style: textOf(context).titleLarge),
        ])),
        Heading(tr('मालिक को क्या करना है?', 'What should the owner do?')),
        for (final (value, icon, title, text) in [
          if (_unpaid) ('pay', Icons.currency_rupee_rounded, tr('मैकेनिक को पैसे दें', 'Pay the mechanic'), tr('मालिक ऑनलाइन, UPI या नकद से देंगे', 'The owner pays online, by UPI or in cash')),
          ('refund', Icons.undo_rounded, tr('मुझे पैसे लौटाएं', 'Pay me back'), tr('मैंने अपनी जेब से दिए हैं', 'I paid from my own pocket')),
          ('record', Icons.folder_rounded, tr('सिर्फ हिसाब के लिए', 'Only for the records'), tr('कुछ देना नहीं है', 'Nothing to pay')),
        ]) Padding(padding: const EdgeInsets.only(bottom: 10), child: Choice(selected: _for == value, onTap: () => setState(() => _for = value), child: Row(children: [
          Icon(icon, color: MdColors.green), const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: textOf(context).titleMedium), Text(text, style: textOf(context).bodySmall)])),
        ]))),
        const SizedBox(height: 8),
        if (!_hasOwner) ...[
          TextField(controller: _phone, keyboardType: TextInputType.phone, maxLength: 10, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('मालिक का मोबाइल नंबर', 'Owner\'s mobile number'), prefixText: '+91  ', counterText: '')),
          const SizedBox(height: 12),
        ],
        TextField(controller: _note, minLines: 1, maxLines: 3, maxLength: 300, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('मालिक के लिए नोट (वैकल्पिक)', 'Note for the owner (optional)'), counterText: '')),
        const SizedBox(height: 14),
        Notice(_hasOwner ? tr('मालिक को ऐप में और SMS से खबर मिलेगी।', 'The owner is told in the app and by SMS.') : tr('बिल का लिंक आपके WhatsApp से जाएगा। मालिक को ऐप की ज़रूरत नहीं।', 'The link goes from your own WhatsApp. The owner does not need the app.')),
      ],
    );
  }
}

/// Under the bill on the job page: send it, or see what the owner has done with it.
class SendBillCard extends StatelessWidget {
  const SendBillCard(this.job, {super.key, required this.reload});
  final Job job;
  final Future<void> Function() reload;
  @override
  Widget build(BuildContext context) {
    final share = job.data['bill_share'] as Json?;
    Future<void> send() async { await push<bool>(context, SendBillScreen(job)); await reload(); }
    if (share == null) return ActionButton(outlined: true, icon: Icons.forward_to_inbox_rounded, label: tr('मालिक को बिल भेजें', 'Send the bill to the owner'), color: MdColors.green, action: send);
    final refund = share['purpose'] == 'refund';
    final (text, icon) = share['settled_at'] != null
        ? (refund ? tr('मालिक ने पैसे लौटा दिए', 'The owner has paid you back') : tr('मालिक ने भुगतान कर दिया', 'The owner has paid'), Icons.check_circle_rounded)
        : share['seen_at'] != null ? (tr('मालिक ने बिल देख लिया', 'The owner has seen the bill'), Icons.visibility_rounded) : (tr('बिल मालिक को भेज दिया', 'Bill sent to the owner'), Icons.forward_to_inbox_rounded);
    return Panel(color: MdColors.greenSoft, border: false, padding: const EdgeInsets.fromLTRB(16, 10, 8, 10), child: Row(children: [
      Icon(icon, color: MdColors.green), const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(text, style: textOf(context).titleMedium), Text('${_purpose(share['purpose'] as String)} · ${dateTime(parseTime(share['created_at'])!)}', style: textOf(context).bodySmall)])),
      if (share['settled_at'] == null) TextButton(onPressed: send, child: Text(tr('फिर भेजें', 'Resend'))),
    ]));
  }
}

bool _waiting(Json s) => s['settled_at'] == null && s['purpose'] != 'record' && !(s['purpose'] == 'pay' && (s['bill']['paid'] == true || s['bill']['payer_confirmed'] == true));

/// Bills that drivers have sent. The home screen shows only the ones that still need something.
class ReceivedBills extends StatefulWidget {
  const ReceivedBills({super.key, required this.all});
  final bool all;
  @override
  State<ReceivedBills> createState() => _ReceivedBillsState();
}

class _ReceivedBillsState extends State<ReceivedBills> {
  List<Json>? _bills;
  Object? _error;
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final all = (await session.api.get('/bills/inbox') as List).cast<Json>();
      if (mounted) setState(() { _bills = all; _error = null; });
    } catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  @override
  Widget build(BuildContext context) {
    final all = _bills;
    if (!widget.all) {
      final open = (all ?? const <Json>[]).where((s) => _waiting(s) || s['seen_at'] == null).toList();
      return open.isEmpty ? const SizedBox.shrink() : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Heading(tr('ड्राइवर के भेजे बिल', 'Bills from drivers')), for (final s in open.take(5)) _tile(s)]);
    }
    if (all == null) return _error == null ? const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator())) : Notice(errorText(_error!));
    if (all.isEmpty) return Empty(icon: Icons.receipt_long_rounded, title: tr('अभी कोई बिल नहीं', 'No bills yet'), text: tr('ड्राइवर का भेजा हुआ बिल यहां दिखेगा।', 'Bills your drivers send appear here.'));
    return Column(children: [for (final s in all) _tile(s)]);
  }

  Widget _tile(Json s) {
    final bill = s['bill'] as Json;
    return Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(
      padding: const EdgeInsets.all(14), color: _waiting(s) ? MdColors.marigoldSoft : MdColors.surface, border: !_waiting(s),
      onTap: () => push<void>(context, _ReceivedBill(s)).then((_) => _load()),
      child: Row(children: [
        const CircleAvatar(radius: 22, backgroundColor: Colors.white, child: Icon(Icons.receipt_long_rounded, color: MdColors.green)), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${plate(bill['registration'] as String?)} · ${s['driver_name'] ?? ''}', style: textOf(context).titleMedium),
          Text(s['settled_at'] != null ? tr('हो गया', 'Done') : _purpose(s['purpose'] as String), style: textOf(context).bodySmall?.copyWith(color: MdColors.ink)),
        ])),
        const SizedBox(width: 10), Text(money(bill['total_paise'] as num), style: textOf(context).titleMedium), const Icon(Icons.chevron_right_rounded),
      ]),
    ));
  }
}

class ReceivedBillsScreen extends StatelessWidget {
  const ReceivedBillsScreen({super.key});
  @override
  Widget build(BuildContext context) => MdPage(title: tr('मिले हुए बिल', 'Bills sent to me'), children: const [ReceivedBills(all: true)]);
}

class _ReceivedBill extends StatefulWidget {
  const _ReceivedBill(this.share);
  final Json share;
  @override
  State<_ReceivedBill> createState() => _ReceivedBillState();
}

class _ReceivedBillState extends State<_ReceivedBill> {
  @override
  void initState() {
    super.initState();
    if (widget.share['seen_at'] == null) session.api.post('/bills/inbox/${widget.share['share_id']}').then((_) {}, onError: (_) {});
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.share, bill = s['bill'] as Json;
    final refund = s['purpose'] == 'refund', upi = bill['upi_id'] != null;
    Future<void> paid(String method) async {
      final text = refund ? tr('पैसे ${s['driver_name']} को पहुंच गए हों, तभी आगे बढ़ें।', 'Continue only if ${s['driver_name']} has the money.') : tr('पैसे मैकेनिक को भेज दिए हों, तभी आगे बढ़ें।', 'Continue only if you have sent the money to the mechanic.');
      if (!await confirm(context, tr('${money(bill['total_paise'] as num)} दे दिए?', 'Paid ${money(bill['total_paise'] as num)}?'), text, tr('हां, दे दिए', 'Yes, paid'))) return;
      await session.api.post('/bills/inbox/${s['share_id']}', {'paid': method});
      if (context.mounted) Navigator.pop(context);
    }
    return BillScreen(
      bill,
      bottom: !_waiting(s) ? null : Column(mainAxisSize: MainAxisSize.min, children: [
        if (!refund && bill['online'] == true) ...[
          ActionButton(label: tr('${money(bill['total_paise'] as num)} ऑनलाइन दें', 'Pay ${money(bill['total_paise'] as num)} online'), icon: Icons.lock_rounded, action: () async {
            final opened = await payOnline(bill);
            if (!context.mounted) return;
            if (opened) { Navigator.pop(context); } else { showMessage(context, tr('ब्राउज़र नहीं खुला।', 'The browser did not open.')); }
          }),
          const SizedBox(height: 8),
        ] else if (!refund && upi) ...[
          ActionButton(label: tr('UPI से ${money(bill['total_paise'] as num)} दें', 'Pay ${money(bill['total_paise'] as num)} by UPI'), icon: Icons.open_in_new_rounded, action: () async {
            final opened = await launchUrl(billUpi(bill), mode: LaunchMode.externalApplication).catchError((_) => false);
            if (!opened && context.mounted) showMessage(context, tr('UPI ऐप नहीं मिला। मैकेनिक की आईडी: ${bill['upi_id']}', 'No UPI app found. The mechanic\'s ID is ${bill['upi_id']}'));
          }),
          const SizedBox(height: 8),
        ],
        Row(children: [
          Expanded(child: ActionButton(outlined: true, label: tr('नकद दे दिए', 'Paid in cash'), action: () => paid('cash'))),
          if (refund || bill['online'] != true) const SizedBox(width: 10),
          if (refund || bill['online'] != true) Expanded(child: ActionButton(outlined: true, label: tr('UPI कर दिया', 'Paid by UPI'), action: () => paid('upi'))),
        ]),
      ]),
      children: [
        const SizedBox(height: 14),
        Notice([if (s['message'] != null) '${s['message']}', dateTime(parseTime(s['sent_at'])!)].join('\n'), title: '${s['driver_name'] ?? tr('ड्राइवर', 'Driver')}: ${_purpose(s['purpose'] as String)}', icon: Icons.person_rounded),
      ],
    );
  }
}
