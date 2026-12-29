import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';
import 'package:url_launcher/url_launcher.dart';

import 'job_screen.dart';

const _papers = ['insurance', 'fitness', 'pollution', 'permit', 'road_tax', 'rc'];
String paperName(String kind) => switch (kind) {
      'rc' => tr('आरसी', 'Registration (RC)'),
      'insurance' => tr('बीमा', 'Insurance'),
      'fitness' => tr('फिटनेस', 'Fitness certificate'),
      'pollution' => tr('प्रदूषण (PUC)', 'Pollution (PUC)'),
      'permit' => tr('परमिट', 'Permit'),
      _ => tr('रोड टैक्स', 'Road tax'),
    };
const _services = ['engine_oil', 'greasing', 'tyres', 'brakes', 'battery', 'coolant', 'filters', 'other'];
String serviceName(String kind) => switch (kind) {
      'engine_oil' => tr('इंजन ऑयल', 'Engine oil'),
      'greasing' => tr('ग्रीसिंग', 'Greasing'),
      'tyres' => tr('टायर', 'Tyres'),
      'brakes' => tr('ब्रेक', 'Brakes'),
      'battery' => tr('बैटरी', 'Battery'),
      'coolant' => tr('कूलेंट', 'Coolant'),
      'filters' => tr('फिल्टर', 'Filters'),
      _ => tr('दूसरा काम', 'Other work'),
    };

Widget _daysTag(int days) => days < 0 ? Tag.danger(tr('खत्म हो गया', 'Expired'), icon: Icons.error_rounded)
    : days <= 30 ? Tag.warn(days == 0 ? tr('आज खत्म', 'Expires today') : tr('$days दिन बाकी', '$days days left'), icon: Icons.schedule_rounded) : Tag(tr('ठीक है', 'Valid'), icon: Icons.check_rounded);

/// One truck's file: papers with expiry dates, service record and every repair.
class TruckFile extends StatefulWidget {
  const TruckFile(this.vehicleId, {super.key});
  final String vehicleId;
  @override
  State<TruckFile> createState() => _TruckFileState();
}

class _TruckFileState extends State<TruckFile> {
  int _tab = 0;
  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/vehicles/${widget.vehicleId}/record') as Json,
        builder: (context, data, reload) {
          final v = data['vehicle'] as Json;
          return MdPage(
            title: plate(v['registration'] as String), onRefresh: reload,
            bottom: _tab != 1 ? null : ActionButton(label: tr('सर्विस जोड़ें', 'Add a service'), icon: Icons.add_rounded, action: () async { if (await push<bool>(context, ServiceForm(widget.vehicleId)) ?? false) await reload(); }),
            children: [
              Text([v['make'], v['model'], v['driver_name']].whereType<String>().join(' · '), style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted)),
              const SizedBox(height: 12),
              Pills<int>(value: _tab, onChanged: (t) => setState(() => _tab = t), options: [(0, tr('कागज़', 'Papers')), (1, tr('सर्विस', 'Service')), (2, tr('मरम्मत', 'Repairs'))]),
              const SizedBox(height: 16),
              ...switch (_tab) { 0 => _paperList(context, (data['papers'] as List).cast<Json>(), reload), 1 => _serviceList(context, (data['services'] as List).cast<Json>(), reload), _ => _repairs(context, (data['jobs'] as List).cast<Json>()) },
            ],
          );
        },
      );

  List<Widget> _paperList(BuildContext context, List<Json> papers, Future<void> Function() reload) => [
        for (final kind in _papers) Builder(builder: (context) {
          final p = papers.where((x) => x['kind'] == kind).firstOrNull;
          return Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(
            padding: const EdgeInsets.all(14), onTap: () async { if (await push<bool>(context, PaperForm(widget.vehicleId, kind, p)) ?? false) await reload(); },
            child: Row(children: [
              if (p?['media_id'] != null) ServerImage(p!['media_id'] as String, size: 52, radius: 10) else CircleAvatar(radius: 26, backgroundColor: MdColors.greenSoft, child: Icon(p == null ? Icons.add_rounded : Icons.description_rounded, color: MdColors.green)),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(paperName(kind), style: textOf(context).titleMedium),
                Text(p == null ? tr('अभी नहीं जोड़ा', 'Not added yet') : p['expires_on'] != null ? tr('${fullDate(DateTime.parse(p['expires_on'] as String))} तक', 'Until ${fullDate(DateTime.parse(p['expires_on'] as String))}') : '${p['number'] ?? ''}', style: textOf(context).bodySmall),
              ])),
              if (p?['days_left'] != null) _daysTag(p!['days_left'] as int) else const Icon(Icons.chevron_right_rounded),
            ]),
          ));
        }),
        const SizedBox(height: 4),
        Notice(tr('खत्म होने से 30, 7 और 1 दिन पहले हम याद दिलाएंगे। चेकिंग में DigiLocker या असली कागज़ दिखाएं।', 'We remind you 30, 7 and 1 days before a paper expires. At a check, show DigiLocker or the original.')),
      ];

  List<Widget> _serviceList(BuildContext context, List<Json> services, Future<void> Function() reload) => [
        if (services.isEmpty) Empty(icon: Icons.build_circle_rounded, title: tr('सर्विस का हिसाब रखें', 'Keep a service record'), text: tr('ऑयल, ग्रीसिंग या टायर का काम लिखें। अगली तारीख पर हम याद दिलाएंगे।', 'Note oil, greasing or tyre work. We remind you when the next one is due.')),
        for (final s in services) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(padding: const EdgeInsets.fromLTRB(14, 12, 4, 12), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Expanded(child: Text(serviceName(s['kind'] as String), style: textOf(context).titleMedium)), if (s['cost_paise'] != 0) Text(money(s['cost_paise'] as num), style: textOf(context).titleMedium)]),
            Text([fullDate(DateTime.parse(s['done_on'] as String)), if (s['odometer_km'] != null) '${s['odometer_km']} ${tr('किमी', 'km')}', if (s['note'] != null) '${s['note']}'].join(' · '), style: textOf(context).bodySmall),
            if (s['next_on'] != null && s['replaced'] != true) Padding(padding: const EdgeInsets.only(top: 8), child: (s['days_left'] as int) <= 7
                ? Tag.warn((s['days_left'] as int) < 0 ? tr('सर्विस का समय निकल गया', 'Service overdue') : tr('अगली सर्विस ${s['days_left']} दिन में', 'Next in ${s['days_left']} days'), icon: Icons.schedule_rounded)
                : Tag.quiet(tr('अगली: ${fullDate(DateTime.parse(s['next_on'] as String))}', 'Next: ${fullDate(DateTime.parse(s['next_on'] as String))}'))),
          ])),
          IconButton(tooltip: tr('हटाएं', 'Remove'), icon: const Icon(Icons.close_rounded, size: 20), onPressed: () async {
            if (!await confirm(context, tr('यह सर्विस हटाएं?', 'Remove this service?'), serviceName(s['kind'] as String), tr('हटाएं', 'Remove'), danger: true)) return;
            try { await session.api.delete('/vehicles/${widget.vehicleId}/services/${s['id']}'); } catch (e) { if (context.mounted) showMessage(context, errorText(e)); }
            await reload();
          }),
        ]))),
      ];

  List<Widget> _repairs(BuildContext context, List<Json> jobs) => [
        if (jobs.isEmpty) Empty(icon: Icons.handyman_rounded, title: tr('अभी कोई मरम्मत नहीं', 'No repairs yet'), text: tr('ऐप से हुई हर मरम्मत और बिल यहां मिलेगा।', 'Every repair and bill from the app is kept here.')),
        for (final j in jobs) JobTile({...j, 'registration': null, 'driver_name': null}, title: faultName(j['fault'] as String), onTap: () => push<void>(context, JobScreen(j['id'] as String))),
      ];
}

class PaperForm extends StatefulWidget {
  const PaperForm(this.vehicleId, this.kind, this.paper, {super.key});
  final String vehicleId, kind;
  final Json? paper;
  @override
  State<PaperForm> createState() => _PaperFormState();
}

class _PaperFormState extends State<PaperForm> {
  late final _number = TextEditingController(text: widget.paper?['number'] as String?);
  late DateTime? _expires = widget.paper?['expires_on'] == null ? null : DateTime.parse(widget.paper!['expires_on'] as String);
  late String? _photo = widget.paper?['media_id'] as String?;
  @override
  void dispose() {
    _number.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final path = '/vehicles/${widget.vehicleId}/papers/${widget.kind}', now = DateTime.now();
    return MdPage(
      title: paperName(widget.kind),
      bottom: ActionButton(label: tr('सेव करें', 'Save'), action: _expires == null && _number.text.trim().isEmpty && _photo == null ? null : () async {
        await session.api.put(path, {'number': _number.text.trim().isEmpty ? null : _number.text.trim(), 'expiresOn': _expires == null ? null : isoDay(_expires!), 'mediaId': _photo});
        if (context.mounted) Navigator.pop(context, true);
      }),
      children: [
        DateField(label: tr('कब तक चलेगा?', 'Valid until'), value: _expires, first: DateTime(now.year - 2), last: DateTime(now.year + 20), onChanged: (d) => setState(() => _expires = d)),
        const SizedBox(height: 14),
        TextField(controller: _number, maxLength: 60, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('नंबर (वैकल्पिक)', 'Number (optional)'), counterText: '')),
        Heading(tr('कागज़ की फोटो', 'Photo of the paper')),
        Wrap(spacing: 12, crossAxisAlignment: WrapCrossAlignment.center, children: [
          if (_photo != null) ServerImage(_photo!, size: 110),
          PhotoAdder(label: _photo == null ? tr('फोटो', 'Photo') : tr('बदलें', 'Change'), onPicked: (f) async { final id = await session.api.upload(f.bytes, f.type, 'vehicle_paper'); if (mounted) setState(() => _photo = id); }),
        ]),
        const SizedBox(height: 14),
        Notice(tr('यह सिर्फ इस ट्रक के ड्राइवर और मालिक को दिखता है।', 'Only this truck\'s driver and owner can see it.'), icon: Icons.lock_rounded),
        if (widget.paper != null) TextButton(style: TextButton.styleFrom(foregroundColor: MdColors.red), onPressed: () async {
          if (!await confirm(context, tr('यह कागज़ हटाएं?', 'Remove this paper?'), tr('इसकी याद भी नहीं दिलाई जाएगी।', 'You will get no reminders for it.'), tr('हटाएं', 'Remove'), danger: true)) return;
          try { await session.api.delete(path); if (context.mounted) Navigator.pop(context, true); } catch (e) { if (context.mounted) showMessage(context, errorText(e)); }
        }, child: Text(tr('हटाएं', 'Remove'))),
      ],
    );
  }
}

class ServiceForm extends StatefulWidget {
  const ServiceForm(this.vehicleId, {super.key});
  final String vehicleId;
  @override
  State<ServiceForm> createState() => _ServiceFormState();
}

class _ServiceFormState extends State<ServiceForm> {
  final _km = TextEditingController(), _cost = TextEditingController(), _note = TextEditingController();
  String _kind = 'engine_oil';
  DateTime _done = DateTime.now();
  int _months = 3;
  @override
  void dispose() {
    for (final c in [_km, _cost, _note]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final cost = _cost.text.trim().isEmpty ? 0 : parseRupees(_cost.text), kmDone = int.tryParse(_km.text.replaceAll(RegExp(r'\D'), ''));
    final next = _months == 0 ? null : DateTime(_done.year, _done.month + _months, _done.day);
    return MdPage(
      title: tr('सर्विस जोड़ें', 'Add a service'),
      bottom: ActionButton(label: tr('सेव करें', 'Save'), action: cost == null || (kmDone ?? 0) > 5000000 ? null : () async {
        await session.api.post('/vehicles/${widget.vehicleId}/services', {'kind': _kind, 'doneOn': isoDay(_done), 'costPaise': cost, 'odometerKm': ?kmDone, if (next != null) 'nextOn': isoDay(next), if (_note.text.trim().isNotEmpty) 'note': _note.text.trim()});
        if (context.mounted) Navigator.pop(context, true);
      }),
      children: [
        Text(tr('क्या करवाया?', 'What was done?'), style: textOf(context).titleMedium), const SizedBox(height: 10),
        Pills<String>(value: _kind, onChanged: (v) => setState(() => _kind = v), options: [for (final k in _services) (k, serviceName(k))]),
        const SizedBox(height: 16),
        DateField(label: tr('कब करवाया', 'Done on'), value: _done, first: DateTime(DateTime.now().year - 5), last: DateTime.now(), onChanged: (d) => setState(() => _done = d)),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: TextField(controller: _km, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('मीटर (किमी)', 'Odometer (km)')))), const SizedBox(width: 10),
          Expanded(child: TextField(controller: _cost, keyboardType: TextInputType.number, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('खर्च', 'Cost'), prefixText: '₹ '))),
        ]),
        Heading(tr('अगली बार कब याद दिलाएं?', 'When is the next one?')),
        Pills<int>(value: _months, onChanged: (v) => setState(() => _months = v), options: [(1, tr('1 महीना', '1 month')), (3, tr('3 महीने', '3 months')), (6, tr('6 महीने', '6 months')), (0, tr('नहीं', 'No reminder'))]),
        const SizedBox(height: 16),
        TextField(controller: _note, maxLength: 300, decoration: InputDecoration(labelText: tr('नोट (वैकल्पिक)', 'Note (optional)'), counterText: '')),
      ],
    );
  }
}

/// Things a driver looks for on the road. Each opens the phone's own maps app.
class NearbyHelp extends StatelessWidget {
  const NearbyHelp({super.key});
  @override
  Widget build(BuildContext context) => Row(children: [
        for (final (i, (icon, label, query)) in [
          (Icons.local_gas_station_rounded, tr('डीज़ल', 'Diesel'), 'petrol pump'), (Icons.restaurant_rounded, tr('ढाबा', 'Dhaba'), 'dhaba'),
          (Icons.tire_repair_rounded, tr('पंचर', 'Puncture'), 'truck tyre puncture repair'), (Icons.local_hospital_rounded, tr('अस्पताल', 'Hospital'), 'hospital'),
        ].indexed) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(child: Panel(padding: const EdgeInsets.symmetric(vertical: 12), onTap: () async {
            final opened = await launchUrl(Uri.https('www.google.com', '/maps/search/', {'api': '1', 'query': '$query near me'}), mode: LaunchMode.externalApplication).catchError((_) => false);
            if (!opened && context.mounted) showMessage(context, tr('नक्शा नहीं खुला।', 'Could not open maps.'));
          }, child: Column(children: [Icon(icon, color: MdColors.green, size: 26), const SizedBox(height: 4), Text(label, maxLines: 1, style: textOf(context).labelMedium)]))),
        ],
      ]);
}
