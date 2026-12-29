import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';
import 'package:url_launcher/url_launcher.dart';

import 'bill_form.dart';
import 'estimate.dart';

/// What the mechanic has to do next, used on the home card and the job page.
String jobStep(String status) => switch (status) {
      'accepted' => tr('अभी निकलें', 'Set off now'),
      'en_route' => tr('ट्रक की ओर जा रहे हैं', 'On the way to the truck'),
      'arrived' => tr('खराबी जांचें', 'Check the fault'),
      'estimate_sent' => tr('मंज़ूरी का इंतज़ार', 'Waiting for approval'),
      'estimate_approved' => tr('काम शुरू करें', 'Start the repair'),
      'repairing' => tr('मरम्मत करें', 'Repair the truck'),
      'work_done' => tr('ग्राहक ट्रक देख रहा है', 'Customer is checking'),
      'completed' => tr('पैसे लें', 'Collect the payment'),
      _ => statusName(status),
    };

/// One job, from accepting it to being paid.
class JobScreen extends StatelessWidget {
  const JobScreen(this.id, {super.key});
  final String id;
  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/jobs/$id') as Json,
        every: const Duration(seconds: 5),
        builder: (context, data, reload) {
          final view = _JobView(Job(data), reload);
          return view.job.travelling ? view.travel(context) : view.details(context);
        },
      );
}

class _JobView {
  const _JobView(this.job, this.reload);
  final Job job;
  final Future<void> Function() reload;

  Future<void> act(String name, [Object? body]) async {
    try {
      await session.api.post('/jobs/${job.id}/$name', body);
    } finally {
      await reload();
    }
  }

  Future<void> _add(PickedFile f, String kind) async {
    await session.api.upload(f.bytes, f.type, kind, jobId: job.id);
    await reload();
  }

  Future<void> _leave(BuildContext context) async {
    final reason = await askReason(context, title: tr('काम क्यों छोड़ रहे हैं?', 'Why are you leaving the job?'),
        note: tr('ट्रक फंसा है। हम तुरंत दूसरा मैकेनिक ढूंढेंगे।', 'The truck is stuck. We will look for another mechanic at once.'),
        reasons: [tr('मेरी गाड़ी खराब हो गई', 'My own vehicle broke down'), tr('तबीयत ठीक नहीं', 'I am not well'), tr('यह काम मुझसे नहीं होगा', 'I cannot do this repair'), tr('पार्ट नहीं मिल रहा', 'The part is not available')]);
    if (reason == null || !context.mounted) return;
    try {
      await session.api.post('/jobs/${job.id}/cancel', {'reason': reason});
      if (context.mounted) Navigator.pop(context);
    } catch (error) {
      if (context.mounted) showMessage(context, errorText(error));
    }
  }

  Future<void> _navigate(BuildContext context) async {
    final to = '${job.lat},${job.lng}';
    final web = Uri.https('www.google.com', '/maps/dir/', {'api': '1', 'destination': to, 'travelmode': 'driving'});
    final opened = await launchUrl(web, mode: LaunchMode.externalApplication).catchError((_) => false);
    if (!opened && context.mounted) showMessage(context, tr('नक्शा नहीं खुला।', 'Could not open maps.'));
  }

  Widget travel(BuildContext context) {
    final p = job.position;
    final going = job.status == 'en_route';
    return MapSheetPage(
      sheetSize: .58,
      map: JobMap(truck: LatLng(job.lat, job.lng), mechanic: p == null ? null : LatLng((p['lat'] as num).toDouble(), (p['lng'] as num).toDouble())),
      sheet: Column(children: [
        Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 12), children: [
          Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(jobStep(job.status), style: textOf(context).titleLarge),
              Text('${km(job.data['distance_m'] as num)} · ${minutes(job.data['eta_minutes'] as num)}', style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted)),
            ])),
            FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size(0, 52), backgroundColor: MdColors.ink), onPressed: () => _navigate(context), icon: const Icon(Icons.navigation_rounded), label: Text(tr('रास्ता', 'Directions'))),
          ]),
          const SizedBox(height: 14),
          if (job.data['free_repair'] == true) ...[_warranty(), const SizedBox(height: 12)],
          _truck(context),
          const SizedBox(height: 12),
          _customer(context),
          if (job.data['hazardous'] == true) ...[const SizedBox(height: 12), Notice(tr('आग और चिंगारी से बचें।', 'Avoid flames and sparks.'), title: tr('खतरनाक माल', 'Dangerous goods'), danger: true, icon: Icons.warning_rounded)],
          const SizedBox(height: 12),
          _Safety(job: job, reload: reload),
          TextButton(onPressed: () => _leave(context), style: TextButton.styleFrom(foregroundColor: MdColors.red), child: Text(tr('काम छोड़ें', 'Leave this job'))),
        ])),
        BottomBar(child: going
            ? ActionButton(label: tr('मैं पहुंच गया', 'I have arrived'), icon: Icons.where_to_vote_rounded, action: () async => push<void>(context, ArrivalScreen(job: job)).then((_) => reload()))
            : ActionButton(label: tr('मैं निकल गया', 'I have set off'), icon: Icons.two_wheeler_rounded, action: () => act('travel'))),
      ]),
    );
  }

  Widget _warranty() => Notice(tr('यह आपकी पिछली मरम्मत की वारंटी है। मज़दूरी और आने का खर्च नहीं लगेगा, सिर्फ नए पार्ट्स का।', 'This is under the warranty you gave. Labour and visit are free; only new parts are charged.'), title: tr('वारंटी का काम', 'Warranty job'), icon: Icons.verified_rounded);

  Widget _truck(BuildContext context) {
    final v = job.vehicle, media = job.media({'fault_photo', 'voice_note'});
    return Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        FaultArt(job.fault, size: 54), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(faultName(job.fault), style: textOf(context).titleMedium),
          Text('${plate(v['registration'] as String)} · ${v['make']} ${v['model'] ?? ''}', style: textOf(context).bodyMedium),
          if (job.data['landmark'] != null) Text(job.data['landmark'] as String, style: textOf(context).bodySmall),
        ])),
      ]),
      if (job.data['note'] != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(job.data['note'] as String, style: textOf(context).bodyLarge)),
      if (media.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: MediaStrip(items: media)),
    ]));
  }

  Widget _customer(BuildContext context) {
    final name = job.driver?['name'] as String? ?? tr('ड्राइवर', 'Driver');
    return Panel(child: Column(children: [
      Row(children: [const CircleAvatar(radius: 22, backgroundColor: MdColors.greenSoft, child: Icon(Icons.person_rounded, color: MdColors.green)), const SizedBox(width: 12), Expanded(child: Text(name, style: textOf(context).titleMedium))]),
      const SizedBox(height: 12),
      ContactButtons(job: job, name: name),
    ]));
  }

  Widget details(BuildContext context) {
    final e = job.estimate, status = job.status;
    final before = job.media({'before', 'diagnosis'}), after = job.media({'after', 'old_part'});
    final fee = job.payment('visit_fee');
    final parts = ((e?['parts'] ?? const []) as List).cast<Json>();
    final proofMissing = parts.any((p) => p['photo_id'] == null || p['bill_id'] == null);
    final hasAfter = after.any((m) => m['kind'] == 'after');
    final editable = const {'arrived', 'estimate_sent', 'estimate_approved', 'repairing'}.contains(status);
    Future<void> estimate() => push<void>(context, EstimateScreen(job: job)).then((_) => reload());
    Future<void> bill() => push<void>(context, JobBillForm(job)).then((_) => reload());
    return MdPage(
      title: tr('काम ${job.number}', 'Job ${job.number}'), onRefresh: reload,
      actions: [if (!job.finished) IconButton(tooltip: '112', onPressed: () => dial('112'), icon: const Icon(Icons.emergency_rounded, color: MdColors.red))],
      bottom: switch (status) {
        'arrived' => ActionButton(label: e == null ? tr('अनुमान बनाएं', 'Make the estimate') : tr('नया अनुमान बनाएं', 'Make a new estimate'), icon: Icons.receipt_long_rounded, action: before.isEmpty ? null : estimate),
        'estimate_approved' => ActionButton(label: tr('काम शुरू करें', 'Start the repair'), icon: Icons.build_rounded, action: () => act('repair')),
        'repairing' => ActionButton(label: tr('काम पूरा हुआ', 'The repair is done'), icon: Icons.task_alt_rounded, action: hasAfter && !proofMissing ? () => act('finish') : null),
        'work_done' => ActionButton(label: job.invoice == null ? tr('बिल बनाएं', 'Make the bill') : tr('बिल बदलें', 'Change the bill'), icon: Icons.receipt_long_rounded, outlined: job.invoice != null, action: bill),
        'completed' => ActionButton(label: tr('पैसे लें', 'Collect the payment'), icon: Icons.currency_rupee_rounded, action: () async => push<void>(context, CollectScreen(job)).then((_) => reload())),
        'cancelled' when fee != null && fee['mechanic_confirmed_at'] == null => ActionButton(label: tr('${money(fee['amount_paise'] as num)} आने का खर्च मिला', 'Visit fee ${money(fee['amount_paise'] as num)} received'), icon: Icons.currency_rupee_rounded, action: () async => push<void>(context, CollectScreen(job)).then((_) => reload())),
        'paid' || 'closed' when !job.ratedBy(session.me!['id'] as String) => ActionButton(label: tr('ग्राहक को रेटिंग दें', 'Rate the customer'), icon: Icons.star_rounded, action: () async {
            await push<bool>(context, RatingScreen(jobId: job.id, title: tr('ग्राहक कैसा रहा?', 'How was the customer?'), details: {'payment': tr('समय पर पैसे', 'Paid on time'), 'behaviour': tr('व्यवहार', 'Behaviour'), 'location': tr('सही लोकेशन', 'Right location')}));
            await reload();
          }),
        _ => null,
      },
      children: [
        _headline(context),
        if (job.data['free_repair'] == true && !job.finished) ...[const SizedBox(height: 14), _warranty()],
        if (status == 'repairing' && !(hasAfter && !proofMissing)) ...[
          const SizedBox(height: 14),
          Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('पूरा करने से पहले', 'Before you finish'), style: textOf(context).titleMedium),
            const SizedBox(height: 6),
            _Todo(done: hasAfter, text: tr('ठीक हुए काम की फोटो', 'Photo of the finished work')),
            if (parts.isNotEmpty) _Todo(done: !proofMissing, text: tr('हर पार्ट की फोटो और बिल', 'Photo and bill for every part')),
          ])),
        ],
        if (editable || before.isNotEmpty) ...[
          Heading(tr('खराबी की फोटो', 'Photos of the fault')),
          MediaStrip(items: before, trailing: editable ? PhotoAdder(label: tr('फोटो', 'Photo'), onPicked: (f) => _add(f, 'before')) : null),
          if (editable) Padding(padding: const EdgeInsets.only(top: 10), child: VoiceRecorder(onRecorded: (f) => _add(f, 'diagnosis'))),
        ],
        if (status == 'repairing' || after.isNotEmpty) ...[
          Heading(tr('काम के बाद', 'After the repair')),
          MediaStrip(items: after, trailing: status == 'repairing' ? Wrap(spacing: 10, children: [
            PhotoAdder(label: tr('ठीक हुआ', 'Finished'), onPicked: (f) => _add(f, 'after')),
            if (parts.isNotEmpty) PhotoAdder(label: tr('पुराना पार्ट', 'Old part'), onPicked: (f) => _add(f, 'old_part')),
          ]) : null),
        ],
        if (parts.isNotEmpty && (editable || status == 'work_done')) ...[
          Heading(tr('पार्ट्स और बिल', 'Parts and bills')),
          for (final p in parts) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(p['name'] as String, style: textOf(context).titleMedium), Text('${money(p['unit_paise'] as num)} × ${p['quantity']}', style: textOf(context).bodySmall)])),
            for (final (key, label, kind, field) in [('photo_id', tr('पार्ट', 'Part'), 'part', 'photoId'), ('bill_id', tr('बिल', 'Bill'), 'part_bill', 'billId')]) Padding(padding: const EdgeInsets.only(left: 8), child: PartPhoto(id: p[key] as String?, label: label, onPicked: (f) async {
              final id = await session.api.upload(f.bytes, f.type, kind, jobId: job.id);
              await act('part-proof', {'partId': p['id'], field: id});
            })),
          ]))),
        ],
        if (job.invoice case final Json invoice) ...[
          Heading(tr('बिल', 'Bill'), trailing: status == 'completed' && job.payment('job') == null ? TextButton.icon(onPressed: bill, icon: const Icon(Icons.edit_rounded, size: 20), label: Text(tr('बदलें', 'Change'))) : null),
          BillCard(invoice),
        ] else if (e != null) ...[
          Heading(tr('खर्च का अनुमान', 'Estimate'), trailing: const {'estimate_sent', 'estimate_approved', 'repairing'}.contains(status) ? TextButton.icon(onPressed: estimate, icon: const Icon(Icons.edit_rounded, size: 20), label: Text(tr('बदलें', 'Change'))) : null),
          EstimateCard(e),
        ],
        Heading(tr('ट्रक', 'Truck')),
        _truck(context),
        const SizedBox(height: 12),
        _customer(context),
        if (!job.finished) ...[const SizedBox(height: 12), _Safety(job: job, reload: reload)],
        Heading(tr('अब तक', 'Timeline')),
        Timeline(job),
        if (const {'completed', 'paid', 'closed', 'cancelled'}.contains(status) && (job.data['dispute'] as Json?)?['status'] != 'open')
          TextButton.icon(onPressed: () => push<bool>(context, DisputeScreen(job: job)).then((_) => reload()), icon: const Icon(Icons.flag_outlined), label: Text(tr('शिकायत करें', 'Report a problem'))),
        if (status == 'arrived' || status == 'estimate_sent') TextButton(onPressed: () => _leave(context), style: TextButton.styleFrom(foregroundColor: MdColors.red), child: Text(tr('काम छोड़ें', 'Leave this job'))),
      ],
    );
  }

  Widget _headline(BuildContext context) {
    final sent = job.payment('job')?['payer_confirmed_at'] != null;
    final (text, icon) = switch (job.status) {
      'arrived' => (job.estimate?['status'] == 'rejected' ? tr('ग्राहक ने अनुमान नहीं माना। बात करके नया भेजें।', 'The customer did not accept the estimate. Talk to them and send a new one.') : tr('खराबी की फोटो लें, फिर अनुमान भेजें।', 'Take photos of the fault, then send the estimate.'), Icons.search_rounded),
      'estimate_sent' => (tr('मंज़ूरी मिलने तक काम शुरू न करें।', 'Do not start work until it is approved.'), Icons.hourglass_top_rounded),
      'estimate_approved' => (tr('ग्राहक ने अनुमान मान लिया।', 'The customer approved the estimate.'), Icons.thumb_up_rounded),
      'repairing' => (tr('खर्च बढ़े तो पहले नया अनुमान भेजें।', 'If the cost goes up, send a new estimate first.'), Icons.build_rounded),
      'work_done' => (tr('ट्रक चालू करके दिखाएं।', 'Start the truck and show that it runs.'), Icons.fact_check_rounded),
      'completed' => (sent ? tr('ग्राहक ने भेज दिया है। जांचकर पुष्टि करें।', 'The customer says it is sent. Check and confirm.') : tr('काम की पुष्टि हो गई।', 'The customer confirmed the work.'), Icons.currency_rupee_rounded),
      'cancelled' => (tr('ग्राहक ने काम रद्द किया।', 'The customer cancelled this job.'), Icons.cancel_rounded),
      _ => (tr('शाबाश! काम पूरा हुआ।', 'Well done. The job is complete.'), Icons.check_circle_rounded),
    };
    return Panel(color: MdColors.greenDark, border: false, child: Row(children: [
      Icon(icon, color: MdColors.marigold, size: 38), const SizedBox(width: 14),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(jobStep(job.status), style: textOf(context).titleLarge?.copyWith(color: Colors.white)), Text(text, style: textOf(context).bodyMedium?.copyWith(color: Colors.white))])),
    ]));
  }
}

class _Todo extends StatelessWidget {
  const _Todo({required this.done, required this.text});
  final bool done;
  final String text;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.symmetric(vertical: 5), child: Row(children: [
        Icon(done ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, color: done ? MdColors.green : MdColors.muted), const SizedBox(width: 12), Expanded(child: Text(text, style: textOf(context).bodyLarge)),
      ]));
}

/// Check-in and emergency. The check-in is asked for at night, when mechanics work alone on the road.
class _Safety extends StatelessWidget {
  const _Safety({required this.job, required this.reload});
  final Job job;
  final Future<void> Function() reload;
  @override
  Widget build(BuildContext context) {
    final last = job.list('events').where((e) => e['type'] == 'check_in').lastOrNull;
    return Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [const Icon(Icons.health_and_safety_rounded, color: MdColors.green), const SizedBox(width: 10), Expanded(child: Text(tr('आप सुरक्षित हैं?', 'Are you safe?'), style: textOf(context).titleMedium)), if (last != null) Text(clock(parseTime(last['created_at'])!), style: textOf(context).bodySmall)]),
      const SizedBox(height: 12),
      Row(children: [
        Expanded(child: ActionButton(outlined: true, label: tr('हां, ठीक हूं', 'Yes, I am'), action: () async {
          await session.api.post('/jobs/${job.id}/check-in', {'safe': true});
          await reload();
        })),
        const SizedBox(width: 10),
        Expanded(child: ActionButton(label: tr('आपातकाल', 'Emergency'), color: MdColors.red, action: () async {
          // The call must open even when our server cannot be reached.
          final told = session.api.post('/jobs/${job.id}/check-in', {'safe': false}).then((_) => true, onError: (_) => false);
          await dial('112');
          if (await told && context.mounted) showMessage(context, tr('हमारी टीम को खबर दे दी है।', 'Our team has been told.'));
        })),
      ]),
    ]));
  }
}

/// The driver reads out a four-digit code, which proves the mechanic is at the truck.
class ArrivalScreen extends StatefulWidget {
  const ArrivalScreen({super.key, required this.job});
  final Job job;
  @override
  State<ArrivalScreen> createState() => _ArrivalScreenState();
}

class _ArrivalScreenState extends State<ArrivalScreen> {
  final _code = TextEditingController();
  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MdPage(
        title: tr('पहुंचने का कोड', 'Arrival code'),
        bottom: ActionButton(label: tr('पक्का करें', 'Confirm'), action: _code.text.length != 4 ? null : () async {
          await session.api.post('/jobs/${widget.job.id}/arrive', {'code': _code.text});
          if (context.mounted) Navigator.pop(context);
        }),
        children: [
          const SizedBox(height: 12),
          Text(tr('ड्राइवर से 4 अंकों का कोड पूछें', 'Ask the driver for the 4-digit code'), textAlign: TextAlign.center, style: textOf(context).titleLarge),
          const SizedBox(height: 4),
          Text(tr('कोड उनके ऐप में दिख रहा है।', 'It is showing in their app.'), textAlign: TextAlign.center, style: textOf(context).bodyLarge?.copyWith(color: MdColors.muted)),
          const SizedBox(height: 24),
          TextField(controller: _code, autofocus: true, keyboardType: TextInputType.number, textAlign: TextAlign.center, maxLength: 4, onChanged: (_) => setState(() {}),
              style: textOf(context).displaySmall?.copyWith(letterSpacing: 18, fontSize: 40), decoration: const InputDecoration(hintText: '••••', counterText: '')),
          const SizedBox(height: 20),
          Notice(tr('कोड न मिले तो ड्राइवर को कॉल करें या हेल्पलाइन से बात करें।', 'If the driver has no code, call them or the helpline.')),
        ],
      );
}

/// Shows the QR for the customer to scan, then the mechanic confirms the money.
class CollectScreen extends StatelessWidget {
  const CollectScreen(this.job, {super.key});
  final Job job;
  /// While the customer pays online, this screen keeps looking and says so as soon as the money is in.
  @override
  Widget build(BuildContext context) => job.status == 'completed' && job.invoice?['online'] == true
      ? Loader<Job>(every: const Duration(seconds: 4), load: () async => Job(await session.api.get('/jobs/${job.id}') as Json), builder: (context, now, _) => now.status == 'completed' ? _collect(context, now) : _paid(context, now))
      : _collect(context, job);

  Widget _paid(BuildContext context, Job job) => MdPage(
        title: tr('पैसे लें', 'Collect the payment'),
        bottom: ActionButton(label: tr('ठीक है', 'Done'), action: () async => Navigator.pop(context)),
        children: [Empty(icon: Icons.check_circle_rounded, title: tr('${money(job.amount)} का भुगतान हो गया', '${money(job.amount)} paid'), text: tr('नकद न लें। ट्रक जा सकता है।', 'Do not take cash. The truck can go.'))],
      );

  Widget _collect(BuildContext context, Job job) {
    final fee = job.status == 'cancelled' ? job.payment('visit_fee') : null;
    final amount = fee?['amount_paise'] as int? ?? job.amount;
    final payment = fee ?? job.payment('job');
    final hasUpi = job.mechanic?['upi_id'] != null, online = fee == null && job.invoice?['online'] == true;
    Future<void> received(String method) async {
      if (!await confirm(context, tr('${money(amount)} मिल गए?', 'Received ${money(amount)}?'), tr('अपने बैंक या UPI ऐप में देख लें। इसके बाद काम बंद हो जाएगा।', 'Check your bank or UPI app first. This closes the job.'), tr('हां, मिल गए', 'Yes, received'))) return;
      await session.api.post('/jobs/${job.id}/pay', {'method': method});
      if (context.mounted) Navigator.pop(context);
    }
    return MdPage(
      title: tr('पैसे लें', 'Collect the payment'),
      bottom: Row(children: [
        Expanded(child: ActionButton(outlined: true, label: tr('नकद मिला', 'Got cash'), icon: Icons.payments_rounded, action: () => received('cash'))),
        if (!online) const SizedBox(width: 10),
        if (!online) Expanded(child: ActionButton(label: tr('UPI मिला', 'Got UPI'), icon: Icons.check_circle_rounded, action: () => received('upi'))),
      ]),
      children: [
        Center(child: Text(money(amount), style: textOf(context).displaySmall?.copyWith(fontSize: 44))),
        const SizedBox(height: 12),
        if (payment?['payer_confirmed_at'] != null) ...[Notice(payment!['method'] == 'cash' ? tr('नकद दिया है', 'Paid in cash') : tr('UPI से भेजा है', 'Sent by UPI'), title: tr('ग्राहक ने बताया', 'The customer says'), icon: Icons.info_rounded), const SizedBox(height: 14)],
        if (online) ...[
          Panel(child: Column(children: [Text(tr('ग्राहक यह QR स्कैन करे', 'The customer scans this code'), style: textOf(context).titleMedium), const SizedBox(height: 12), BillQr(job.invoice!), const SizedBox(height: 8), Text(tr('UPI, कार्ड या नेट बैंकिंग', 'UPI, card or net banking'), style: textOf(context).bodySmall)])),
          const SizedBox(height: 12),
          Notice(tr('पैसा कंपनी के पास आता है और कमीशन काटकर आपको मिलता है। भुगतान होते ही यहां और नोटिफिकेशन में खबर मिलेगी। उससे पहले ट्रक न छोड़ें।', 'The money comes to the company, and you get it less commission. You are told here and by notification once it is paid. Do not let the truck go before that.'), title: tr('ऑनलाइन भुगतान', 'Online payment'), icon: Icons.verified_user_rounded),
        ] else if (hasUpi) Panel(child: Column(children: [Text(tr('ग्राहक यह QR स्कैन करे', 'The customer scans this code'), style: textOf(context).titleMedium), const SizedBox(height: 12), UpiQr(job: job, amount: amount)]))
        else Notice(tr('प्रोफाइल में UPI आईडी जोड़ें, तो यहां QR दिखेगा।', 'Add your UPI ID in Profile to show a QR code here.')),
      ],
    );
  }
}
