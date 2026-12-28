import 'dart:async';

import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'home.dart';
import 'sos_flow.dart';

const websiteUrl = String.fromEnvironment('WEBSITE_URL', defaultValue: 'http://localhost:3000');

/// One job from search to receipt. The body follows the job's status.
class JobScreen extends StatelessWidget {
  const JobScreen(this.id, {super.key});
  final String id;

  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/jobs/$id') as Json,
        every: const Duration(seconds: 4),
        builder: (context, data, reload) {
          final view = _JobView(job: Job(data), reload: reload);
          return switch (data['status']) {
            'matching' => view.searching(context),
            'no_supply' => view.noSupply(context),
            'accepted' || 'en_route' => view.travelling(context),
            _ => view.details(context),
          };
        },
      );
}

class _JobView {
  const _JobView({required this.job, required this.reload});
  final Job job;
  final Future<void> Function() reload;

  bool get owner => job.viewer == 'owner';
  LatLng get truck => LatLng(job.lat, job.lng);

  Future<void> act(String name, [Object? body]) async {
    try {
      await session.api.post('/jobs/${job.id}/$name', body);
    } finally {
      await reload();
    }
  }

  Future<void> cancel(BuildContext context) async {
    final reason = await askReason(context,
        title: tr('रद्द क्यों करना है?', 'Why cancel?'),
        note: job.cancelFee > 0 ? tr('मैकेनिक निकल चुका है। ${money(job.cancelFee)} आने का खर्च लगेगा।', 'The mechanic has set off. A visit fee of ${money(job.cancelFee)} applies.') : null,
        reasons: [tr('ट्रक ठीक हो गया', 'The truck is working again'), tr('दूसरा मैकेनिक मिल गया', 'Found another mechanic'), tr('बहुत देर लग रही है', 'It is taking too long'), tr('गलती से दबाया', 'Pressed by mistake')]);
    if (reason == null) return;
    try {
      await act('cancel', {'reason': reason});
    } catch (error) {
      if (context.mounted) showMessage(context, errorText(error));
    }
  }

  void share() {
    final link = '$websiteUrl/t/${job.data['share_token']}';
    SharePlus.instance.share(ShareParams(text: tr('मेरे ट्रक ${plate(job.vehicle['registration'] as String)} की लाइव जानकारी: $link', 'Live status of my truck ${plate(job.vehicle['registration'] as String)}: $link')));
  }

  Widget _mapPage(BuildContext context, {required Widget map, required Widget sheet, required double sheetSize}) => Scaffold(
        body: Stack(children: [
          Positioned.fill(bottom: MediaQuery.sizeOf(context).height * (sheetSize - .04), child: map),
          SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(12, 16, 12, 0), child: Row(children: [
            _RoundButton(icon: Icons.arrow_back_rounded, label: tr('वापस', 'Back'), onTap: () => Navigator.pop(context)), const Spacer(),
            _RoundButton(icon: Icons.share_rounded, label: tr('शेयर करें', 'Share'), onTap: share), const SizedBox(width: 10),
            _RoundButton(icon: Icons.emergency_rounded, label: '112', color: MdColors.red, onTap: () => dial('112')),
          ]))),
          Align(alignment: Alignment.bottomCenter, child: Container(
            height: MediaQuery.sizeOf(context).height * sheetSize, width: double.infinity,
            decoration: const BoxDecoration(color: MdColors.surface, borderRadius: BorderRadius.vertical(top: Radius.circular(24)), boxShadow: [BoxShadow(color: Color(0x1F000000), blurRadius: 16)]),
            clipBehavior: Clip.antiAlias, child: sheet,
          )),
        ]),
      );

  Widget searching(BuildContext context) {
    final radius = (job.data['radius_km'] as num).toDouble();
    return _mapPage(context, sheetSize: .5, map: JobMap(truck: truck, radiusKm: radius), sheet: ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 16), children: [
      Row(children: [
        const SizedBox.square(dimension: 44, child: CircularProgressIndicator(strokeWidth: 4)), const SizedBox(width: 16),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('मैकेनिक खोज रहे हैं', 'Finding a mechanic'), style: textOf(context).titleLarge),
          Text(tr('${radius.round()} किमी के अंदर पूछ रहे हैं', 'Asking within ${radius.round()} km'), style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted)),
        ])),
        _Elapsed(parseTime(job.data['created_at'])!),
      ]),
      const SizedBox(height: 16),
      Row(children: [for (var i = 0; i < (job.data['wave_count'] as int); i++) Expanded(child: Container(margin: const EdgeInsets.only(right: 6), height: 6, decoration: BoxDecoration(color: i < (job.data['wave'] as int) ? MdColors.green : MdColors.line, borderRadius: BorderRadius.circular(3))))]),
      const SizedBox(height: 16),
      if (job.data['injury'] == true) ...[Notice(tr('चोट लगी है तो पहले 112 पर कॉल करें।', 'If someone is hurt, call 112 first.'), danger: true, icon: Icons.personal_injury_rounded), const SizedBox(height: 12)],
      _faultInfo(context, editable: true),
      const SizedBox(height: 12),
      const SafetyTips(),
      const SizedBox(height: 12),
      TextButton(onPressed: () => cancel(context), style: TextButton.styleFrom(foregroundColor: MdColors.red), child: Text(tr('रद्द करें', 'Cancel request'))),
    ]));
  }

  Widget noSupply(BuildContext context) => MdPage(title: tr('मैकेनिक नहीं मिला', 'No mechanic found'), onRefresh: reload, children: [
        Notice(tr('आसपास का कोई मैकेनिक अभी खाली नहीं है। हमारी टीम फोन करके ढूंढ रही है।', 'No mechanic nearby is free right now. Our team is calling others by phone.'), title: tr('हम कोशिश कर रहे हैं', 'We are still trying'), icon: Icons.support_agent_rounded),
        const SizedBox(height: 20),
        Text(tr('आप क्या करना चाहेंगे?', 'What would you like to do?'), style: textOf(context).titleLarge),
        const SizedBox(height: 12),
        _option(context, Icons.refresh_rounded, tr('फिर से खोजें', 'Search again'), tr('सभी पास के मैकेनिक से दोबारा पूछेंगे', 'We ask every nearby mechanic again'), () => act('search-again')),
        _option(context, Icons.car_crash_rounded, tr('टो ट्रक चाहिए', 'I need a tow'), tr('टीम फोन करके टो का इंतज़ाम बताएगी', 'Our team will call you about a tow'), () async {
          if (await confirm(context, tr('टो ट्रक चुनें?', 'Choose a tow?'), tr('मैकेनिक की खोज बंद हो जाएगी।', 'The search for a mechanic will stop.'), tr('हां, टो चाहिए', 'Yes, I need a tow'))) await act('tow');
        }),
        _option(context, Icons.swap_horiz_rounded, tr('दूसरे ट्रक में माल भेजें', 'Move the load to another truck'), tr('यह मांग बंद करके अपना इंतज़ाम करें', 'Close this request and arrange your own truck'), () async {
          if (await confirm(context, tr('यह मांग बंद करें?', 'Close this request?'), tr('मैकेनिक की खोज बंद हो जाएगी।', 'The search for a mechanic will stop.'), tr('बंद करें', 'Close request'))) await act('cancel', {'reason': 'Load moved to another truck'});
        }),
        if (session.helpline.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: FilledButton.icon(onPressed: () => dial(session.helpline), icon: const Icon(Icons.call_rounded), label: Text(tr('टीम से बात करें', 'Talk to our team')))),
        const SizedBox(height: 16),
        _eway(context),
      ]);

  Widget _option(BuildContext context, IconData icon, String title, String text, Future<void> Function() run) => Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(
        onTap: () async { try { await run(); } catch (e) { if (context.mounted) showMessage(context, errorText(e)); } },
        child: Row(children: [
          CircleAvatar(radius: 24, backgroundColor: MdColors.greenSoft, child: Icon(icon, color: MdColors.green)), const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: textOf(context).titleMedium), Text(text, style: textOf(context).bodySmall)])),
          const Icon(Icons.chevron_right_rounded),
        ])));

  Widget travelling(BuildContext context) {
    final p = job.position;
    final accepted = parseTime(job.data['accepted_at'])!;
    final left = (job.data['eta_minutes'] as int) - DateTime.now().difference(accepted).inMinutes;
    return _mapPage(context, sheetSize: .56,
      map: JobMap(truck: truck, mechanic: p == null ? null : LatLng((p['lat'] as num).toDouble(), (p['lng'] as num).toDouble())),
      sheet: ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 16), children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(statusName(job.status), style: textOf(context).titleLarge),
            Text(tr('${km(job.data['distance_m'] as num)} दूर से', 'From ${km(job.data['distance_m'] as num)} away'), style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted)),
          ])),
          Container(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8), decoration: BoxDecoration(color: MdColors.green, borderRadius: BorderRadius.circular(14)),
              child: Text(left > 0 ? minutes(left) : tr('देरी हो रही है', 'Running late'), style: textOf(context).titleLarge?.copyWith(color: Colors.white, height: 1.15))),
        ]),
        const SizedBox(height: 14),
        _mechanic(context),
        const SizedBox(height: 12),
        Container(
          padding: const EdgeInsets.all(14), decoration: BoxDecoration(color: MdColors.marigoldSoft, borderRadius: BorderRadius.circular(16)),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('पहुंचने का कोड', 'Arrival code'), style: textOf(context).titleMedium),
              Text(tr('मैकेनिक सामने हो, तभी बताएं', 'Tell the mechanic only in person'), style: textOf(context).bodySmall?.copyWith(color: MdColors.ink)),
            ])),
            Text('${job.data['arrival_code']}', style: textOf(context).displaySmall?.copyWith(letterSpacing: 5)),
          ]),
        ),
        const SizedBox(height: 12),
        _eway(context),
        const SizedBox(height: 12),
        _faultInfo(context, editable: true),
        const SizedBox(height: 8),
        TextButton(onPressed: () => cancel(context), style: TextButton.styleFrom(foregroundColor: MdColors.red), child: Text(tr('रद्द करें', 'Cancel request'))),
      ]));
  }

  Widget _mechanic(BuildContext context) {
    final m = job.mechanic!;
    return Panel(child: Column(children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (m['photo_id'] != null) ServerImage(m['photo_id'] as String, size: 60, radius: 30) else const CircleAvatar(radius: 30, backgroundColor: MdColors.greenSoft, child: Icon(Icons.engineering_rounded, size: 34, color: MdColors.green)),
        const SizedBox(width: 14),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(m['name'] as String? ?? '', style: textOf(context).titleMedium?.copyWith(fontSize: 18)),
          if (m['garage_name'] != null) Text(m['garage_name'] as String, style: textOf(context).bodySmall),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 6, children: [
            if ((m['rating_count'] as int) > 0) Tag.warn('${(m['rating_avg'] as num).toStringAsFixed(1)} (${m['rating_count']})', icon: Icons.star_rounded),
            // Names the check that was done, instead of a general "verified".
            if (m['id_checked'] == true) Tag(tr('पहचान पत्र जांचा', 'ID checked'), icon: Icons.badge_rounded),
            if (m['skill_checked'] == true) Tag(tr('हुनर जांचा', 'Skills checked'), icon: Icons.handyman_rounded),
            if (m['vehicle_number'] != null) Tag.quiet(plate(m['vehicle_number'] as String), icon: Icons.two_wheeler_rounded),
          ]),
        ])),
      ]),
      const SizedBox(height: 14),
      ContactButtons(job: job, name: m['name'] as String? ?? ''),
    ]));
  }

  Widget _faultInfo(BuildContext context, {bool editable = false}) {
    final media = job.media({'fault_photo', 'voice_note'});
    Future<void> add(PickedFile f, String kind) async {
      await session.api.upload(f.bytes, f.type, kind, jobId: job.id);
      await reload();
    }
    return Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        FaultArt(job.fault, size: 48), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(faultName(job.fault), style: textOf(context).titleMedium),
          Text([plate(job.vehicle['registration'] as String), if (job.data['landmark'] != null) job.data['landmark']].join(' · '), style: textOf(context).bodySmall),
        ])),
      ]),
      if (media.isNotEmpty || editable) ...[
        const SizedBox(height: 14),
        MediaStrip(items: media, trailing: editable ? PhotoAdder(label: tr('फोटो', 'Photo'), onPicked: (f) => add(f, 'fault_photo')) : null),
        if (editable) ...[const SizedBox(height: 10), VoiceRecorder(onRecorded: (f) => add(f, 'voice_note'))],
      ],
    ]));
  }

  Widget _eway(BuildContext context) {
    final expires = parseTime(job.data['eway_expires_at']);
    final left = expires?.difference(DateTime.now());
    final urgent = left != null && left.inHours < 6;
    return Panel(
      color: urgent ? MdColors.redSoft : MdColors.surface, border: !urgent, padding: const EdgeInsets.all(14),
      onTap: () async {
        final value = await pickDateTime(context, expires);
        if (value == null) return;
        try {
          await act('eway', {'expiresAt': value.toUtc().toIso8601String()});
        } catch (error) {
          if (context.mounted) showMessage(context, errorText(error));
        }
      },
      child: Row(children: [
        Icon(Icons.description_rounded, color: urgent ? MdColors.red : MdColors.green), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(tr('ई-वे बिल', 'E-way bill'), style: textOf(context).titleMedium),
          Text(expires == null ? tr('खत्म होने का समय जोड़ें, हम याद दिलाएंगे', 'Add the expiry time and we will remind you') : dateTime(expires), style: textOf(context).bodySmall),
        ])),
        if (left != null) Text(left.isNegative ? tr('खत्म', 'Expired') : tr('${left.inHours} घं ${left.inMinutes % 60} मि', '${left.inHours}h ${left.inMinutes % 60}m'), style: textOf(context).titleLarge?.copyWith(color: urgent ? MdColors.red : null)),
      ]),
    );
  }

  /// Arrival onwards: progress, estimate, photos, payment and receipt on one page.
  Widget details(BuildContext context) {
    final estimate = job.estimate;
    final visitFee = job.payment('visit_fee');
    final due = visitFee != null && visitFee['payer_confirmed_at'] == null;
    final rated = job.ratedBy(session.me!['id'] as String);
    final workPhotos = job.media({'diagnosis', 'before', 'after', 'old_part', 'part', 'part_bill'});
    return MdPage(
      title: tr('काम ${job.number}', 'Job ${job.number}'), onRefresh: reload,
      actions: [
        IconButton(tooltip: tr('शेयर करें', 'Share'), onPressed: share, icon: const Icon(Icons.share_rounded)),
        if (!job.finished) IconButton(tooltip: '112', onPressed: () => dial('112'), icon: const Icon(Icons.emergency_rounded, color: MdColors.red)),
      ],
      bottom: switch (job.status) {
        'estimate_sent' when job.canApprove => Row(children: [
            Expanded(child: ActionButton(outlined: true, label: tr('नामंज़ूर', 'Reject'), color: MdColors.red, action: () async {
              if (await confirm(context, tr('अनुमान नामंज़ूर करें?', 'Reject this estimate?'), tr('मैकेनिक नया अनुमान भेज सकता है।', 'The mechanic can send a new one.'), tr('नामंज़ूर करें', 'Reject'), danger: true)) await act('estimate/reject');
            })),
            const SizedBox(width: 10),
            Expanded(flex: 2, child: ActionButton(label: tr('${money(estimate!['total_paise'] as num)} मंज़ूर', 'Approve ${money(estimate['total_paise'] as num)}'), action: () => act('estimate/approve'))),
          ]),
        'work_done' => Column(mainAxisSize: MainAxisSize.min, children: [
            ActionButton(label: tr('हां, ट्रक ठीक है', 'Yes, the truck is fixed'), icon: Icons.check_circle_rounded, action: () => act('confirm')),
            TextButton(onPressed: () => push<bool>(context, DisputeScreen(job: job)).then((_) => reload()), child: Text(tr('अभी ठीक नहीं है', 'It is not fixed yet'))),
          ]),
        'completed' => ActionButton(label: job.payment('job')?['payer_confirmed_at'] == null ? tr('भुगतान करें', 'Pay now') : tr('भुगतान की जानकारी', 'Payment details'), icon: Icons.currency_rupee_rounded, action: () async => push<void>(context, PayScreen(job)).then((_) => reload())),
        'cancelled' when due => ActionButton(label: tr('${money(visitFee['amount_paise'] as num)} आने का खर्च दें', 'Pay visit fee ${money(visitFee['amount_paise'] as num)}'), action: () async => push<void>(context, PayScreen(job)).then((_) => reload())),
        'paid' || 'closed' when !rated => ActionButton(label: tr('मैकेनिक को रेटिंग दें', 'Rate the mechanic'), icon: Icons.star_rounded, action: () => _rate(context)),
        _ => null,
      },
      children: [
        _headline(context),
        if (job.status == 'arrived' || job.status == 'estimate_sent' || job.status == 'estimate_approved' || job.status == 'repairing' || job.status == 'work_done') ...[const SizedBox(height: 16), _Progress(job.status)],
        if (job.data['dispute'] case final Json d) ...[
          const SizedBox(height: 14),
          Notice(d['status'] == 'open' ? tr('हमारी टीम आपकी शिकायत देख रही है।', 'Our team is looking into your complaint.') : d['resolution'] as String,
              title: d['status'] == 'open' ? tr('शिकायत दर्ज है', 'Complaint received') : tr('शिकायत का हल', 'Complaint resolved'), icon: Icons.support_agent_rounded),
        ],
        if (estimate != null) ...[
          Heading(job.data['invoice'] != null ? tr('बिल', 'Bill') : tr('खर्च का अनुमान', 'Estimate'),
              trailing: job.data['invoice'] != null ? Text((job.data['invoice'] as Json)['number'] as String, style: textOf(context).bodySmall) : estimate['version'] as int > 1 ? Tag.quiet(tr('बदला हुआ ${estimate['version']}', 'Revision ${estimate['version']}')) : null),
          if (job.status == 'estimate_sent' && !job.canApprove) ...[Notice(tr('यह रकम ट्रक मालिक की सीमा से ज़्यादा है। उन्हें खबर भेज दी है।', 'This is above the owner\'s limit. We have told them.'), icon: Icons.hourglass_top_rounded), const SizedBox(height: 10)],
          if (job.status == 'estimate_sent' && (estimate['total_paise'] as int) > (job.data['range_max_paise'] as int)) ...[
            Notice(tr('शुरुआती अनुमान ${money(job.data['range_min_paise'] as num)} – ${money(job.data['range_max_paise'] as num)} था, पार्ट्स अलग से।', 'The first range was ${money(job.data['range_min_paise'] as num)} – ${money(job.data['range_max_paise'] as num)}, plus parts.')), const SizedBox(height: 10),
          ],
          EstimateCard(estimate),
        ],
        if (workPhotos.isNotEmpty) ...[Heading(tr('काम की फोटो', 'Photos of the work')), MediaStrip(items: workPhotos)],
        if (job.mechanic != null) ...[Heading(tr('मैकेनिक', 'Mechanic')), _mechanic(context)],
        Heading(tr('खराबी', 'Fault')),
        _faultInfo(context),
        if (!job.finished) ...[const SizedBox(height: 12), _eway(context)],
        Heading(tr('अब तक', 'Timeline')),
        Timeline(job),
        if (const {'completed', 'paid', 'closed'}.contains(job.status) && (job.data['dispute'] as Json?)?['status'] != 'open')
          TextButton.icon(onPressed: () => push<bool>(context, DisputeScreen(job: job)).then((_) => reload()), icon: const Icon(Icons.flag_outlined), label: Text(tr('शिकायत करें', 'Report a problem'))),
        if (const {'arrived', 'estimate_sent'}.contains(job.status))
          TextButton(onPressed: () => cancel(context), style: TextButton.styleFrom(foregroundColor: MdColors.red), child: Text(tr('काम रद्द करें', 'Cancel job'))),
      ],
    );
  }

  Future<void> _rate(BuildContext context) async {
    await push<bool>(context, RatingScreen(jobId: job.id, title: tr('${job.mechanic!['name']} का काम कैसा रहा?', 'How was ${job.mechanic!['name']}?'),
        details: {'punctuality': tr('समय पर आए', 'On time'), 'price': tr('सही दाम', 'Fair price'), 'quality': tr('अच्छा काम', 'Good work')}));
    await reload();
  }

  Widget _headline(BuildContext context) {
    final (text, icon) = switch (job.status) {
      'arrived' => (tr('मैकेनिक ट्रक पर है और खराबी देख रहा है।', 'The mechanic is at the truck, checking the fault.'), Icons.search_rounded),
      'estimate_sent' => (tr('मंज़ूरी के बाद ही काम शुरू होगा।', 'Work starts only after approval.'), Icons.request_quote_rounded),
      'estimate_approved' => (tr('मैकेनिक काम शुरू करने वाला है।', 'The mechanic is about to start.'), Icons.thumb_up_rounded),
      'repairing' => (tr('ट्रक की मरम्मत चल रही है।', 'Your truck is being repaired.'), Icons.build_rounded),
      'work_done' => (tr('ट्रक चालू करके देखें, फिर पुष्टि करें।', 'Start the truck and check it, then confirm.'), Icons.fact_check_rounded),
      'completed' => (tr('काम पूरा हुआ। अब भुगतान करें।', 'The work is complete. Payment is next.'), Icons.currency_rupee_rounded),
      'cancelled' => (tr('यह मांग रद्द हो गई।', 'This request was cancelled.'), Icons.cancel_rounded),
      'tow_required' => (tr('हमारी टीम टो के लिए फोन करेगी।', 'Our team will call you about the tow.'), Icons.car_crash_rounded),
      _ => (tr('सफर शुभ हो!', 'Have a safe journey!'), Icons.check_circle_rounded),
    };
    return Panel(color: MdColors.greenDark, border: false, child: Row(children: [
      Icon(icon, color: MdColors.marigold, size: 38), const SizedBox(width: 14),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(statusName(job.status), style: textOf(context).titleLarge?.copyWith(color: Colors.white)),
        Text(text, style: textOf(context).bodyMedium?.copyWith(color: Colors.white)),
      ])),
    ]));
  }
}

class _RoundButton extends StatelessWidget {
  const _RoundButton({required this.icon, required this.label, required this.onTap, this.color = MdColors.ink});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final Color color;
  @override
  Widget build(BuildContext context) => Material(color: Colors.white, shape: const CircleBorder(), elevation: 3, shadowColor: Colors.black38, child: IconButton(tooltip: label, iconSize: 24, padding: const EdgeInsets.all(12), onPressed: onTap, icon: Icon(icon, color: color)));
}

class _Elapsed extends StatefulWidget {
  const _Elapsed(this.since);
  final DateTime since;
  @override
  State<_Elapsed> createState() => _ElapsedState();
}

class _ElapsedState extends State<_Elapsed> {
  late final Timer _timer;
  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
  }
  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }
  @override
  Widget build(BuildContext context) {
    final d = DateTime.now().difference(widget.since);
    return Text('${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}', style: textOf(context).titleLarge);
  }
}

class _Progress extends StatelessWidget {
  const _Progress(this.status);
  final String status;
  @override
  Widget build(BuildContext context) {
    final steps = [tr('जांच', 'Check'), tr('मंज़ूरी', 'Approve'), tr('मरम्मत', 'Repair'), tr('पुष्टि', 'Confirm')];
    final now = switch (status) { 'arrived' => 0, 'estimate_sent' => 1, 'estimate_approved' || 'repairing' => 2, _ => 3 };
    return Row(children: [
      for (var i = 0; i < steps.length; i++) Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: Column(children: [
        Container(height: 6, decoration: BoxDecoration(color: i < now ? MdColors.green : i == now ? MdColors.marigold : MdColors.line, borderRadius: BorderRadius.circular(3))),
        const SizedBox(height: 6),
        Text(steps[i], style: textOf(context).labelMedium?.copyWith(color: i <= now ? MdColors.ink : MdColors.muted, fontWeight: i == now ? FontWeight.w700 : null)),
      ]))),
    ]);
  }
}

class Timeline extends StatelessWidget {
  const Timeline(this.job, {super.key});
  final Job job;
  @override
  Widget build(BuildContext context) {
    final events = [
      for (final e in job.list('events'))
        if (_label(e['type'] as String) case final String label) (label, parseTime(e['created_at'])!),
    ];
    return Panel(child: Column(children: [
      for (final (i, (label, at)) in events.indexed) IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Column(children: [
          Container(margin: const EdgeInsets.only(top: 6), width: 11, height: 11, decoration: BoxDecoration(color: i == events.length - 1 ? MdColors.marigold : MdColors.green, shape: BoxShape.circle)),
          if (i < events.length - 1) Expanded(child: Container(width: 2, color: MdColors.line)),
        ]),
        const SizedBox(width: 14),
        Expanded(child: Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(label, style: textOf(context).bodyMedium))),
        Text(clock(at), style: textOf(context).bodySmall),
      ])),
    ]));
  }

  String? _label(String type) => switch (type) {
        'created' => tr('मदद मांगी', 'Help requested'),
        'accepted' => tr('मैकेनिक मिला', 'Mechanic found'),
        'en_route' => tr('मैकेनिक निकला', 'Mechanic set off'),
        'late' => tr('मैकेनिक को देरी', 'Mechanic running late'),
        'search_restarted' => tr('फिर से खोज शुरू', 'Search started again'),
        'no_supply' => tr('मैकेनिक नहीं मिला', 'No mechanic found'),
        'arrived' => tr('मैकेनिक पहुंचा', 'Mechanic arrived'),
        'estimate_sent' => tr('अनुमान आया', 'Estimate received'),
        'estimate_approved' => tr('अनुमान मंज़ूर', 'Estimate approved'),
        'estimate_rejected' => tr('अनुमान नामंज़ूर', 'Estimate rejected'),
        'repairing' => tr('मरम्मत शुरू', 'Repair started'),
        'work_done' => tr('मरम्मत पूरी', 'Repair finished'),
        'completed' => tr('काम की पुष्टि', 'Work confirmed'),
        'payment_sent' => tr('भुगतान किया', 'Payment sent'),
        'payment_received' => tr('भुगतान मिला', 'Payment received'),
        'cancelled' => tr('रद्द हुआ', 'Cancelled'),
        'tow_required' => tr('टो चुना', 'Tow chosen'),
        'dispute_opened' => tr('शिकायत दर्ज', 'Complaint made'),
        _ => null,
      };
}

/// The customer pays the mechanic directly, then both sides confirm.
class PayScreen extends StatelessWidget {
  const PayScreen(this.job, {super.key});
  final Job job;

  @override
  Widget build(BuildContext context) {
    final fee = job.status == 'cancelled' ? job.payment('visit_fee') : null;
    final amount = (fee?['amount_paise'] ?? job.estimate!['total_paise']) as int;
    final upi = job.mechanic?['upi_id'] as String?;
    final link = upi == null ? null : Uri(scheme: 'upi', host: 'pay', queryParameters: {'pa': upi, 'pn': '${job.mechanic!['name']}', 'am': (amount / 100).toStringAsFixed(2), 'cu': 'INR', 'tn': 'MechanicDost ${job.number}'});
    final sent = (fee ?? job.payment('job'))?['payer_confirmed_at'] != null;
    Future<void> pay(String method) async {
      await session.api.post('/jobs/${job.id}/pay', {'method': method});
      if (context.mounted) Navigator.pop(context);
    }
    return MdPage(
      title: tr('भुगतान', 'Payment'),
      bottom: sent ? null : Column(mainAxisSize: MainAxisSize.min, children: [
        ActionButton(label: tr('UPI से भुगतान कर दिया', 'I have paid by UPI'), action: link == null ? null : () => pay('upi')),
        const SizedBox(height: 8),
        ActionButton(outlined: true, label: tr('नकद दे दिया', 'I paid in cash'), icon: Icons.payments_rounded, action: () => pay('cash')),
      ]),
      children: [
        Center(child: Text(fee == null ? tr('कुल रकम', 'Total amount') : tr('आने का खर्च', 'Visit fee'), style: textOf(context).bodyLarge?.copyWith(color: MdColors.muted))),
        Center(child: Text(money(amount), style: textOf(context).displaySmall?.copyWith(fontSize: 42))),
        const SizedBox(height: 16),
        if (sent) Notice(tr('मैकेनिक की पुष्टि का इंतज़ार है।', 'Waiting for the mechanic to confirm.'), title: tr('भुगतान दर्ज हो गया', 'Payment recorded'), icon: Icons.check_circle_rounded)
        else if (link != null) ...[
          Panel(child: Column(children: [
            QrImageView(data: link.toString(), size: 210, eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: MdColors.ink), dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: MdColors.ink)),
            Text('${job.mechanic!['name']}', style: textOf(context).titleMedium),
            Text(upi!, style: textOf(context).bodySmall),
            const SizedBox(height: 14),
            FilledButton.icon(onPressed: () async {
              final opened = await launchUrl(link, mode: LaunchMode.externalApplication).catchError((_) => false);
              if (!opened && context.mounted) showMessage(context, tr('UPI ऐप नहीं मिला। QR स्कैन करें।', 'No UPI app found. Scan the QR code instead.'));
            }, icon: const Icon(Icons.open_in_new_rounded), label: Text(tr('UPI ऐप खोलें', 'Open UPI app'))),
          ])),
          const SizedBox(height: 12),
          Notice(tr('पैसा सीधे मैकेनिक को जाता है। भेजने से पहले नाम मिला लें।', 'The money goes straight to the mechanic. Check the name before you pay.')),
        ] else Notice(tr('मैकेनिक ने UPI नहीं जोड़ा है। नकद दें।', 'The mechanic has not added UPI. Please pay in cash.')),
      ],
    );
  }
}
