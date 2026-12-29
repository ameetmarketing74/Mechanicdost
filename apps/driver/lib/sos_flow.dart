import 'dart:async';

import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'sos_queue.dart';

/// Three short steps: safety, fault, place and price. Location starts loading at once.
class SosFlow extends StatefulWidget {
  const SosFlow({super.key, required this.vehicle, this.fault, this.reworkOf});
  final Json vehicle;
  final String? fault;
  /// The earlier job whose repair has failed, when it is under warranty.
  final String? reworkOf;
  @override
  State<SosFlow> createState() => _SosFlowState();
}

class _SosFlowState extends State<SosFlow> {
  int _step = 0;
  bool _injury = false;
  bool? _safeSpot, _loaded;
  bool _hazardous = false;
  late String? _fault = widget.fault;
  final _landmark = TextEditingController();
  DateTime? _eway;
  Position? _position;
  LatLng? _pin;
  Object? _locationError;
  Json? _quote;

  @override
  void initState() {
    super.initState();
    _locate();
  }

  @override
  void dispose() {
    _landmark.dispose();
    super.dispose();
  }

  Future<void> _locate() async {
    setState(() => _locationError = null);
    try {
      final p = await currentPosition();
      if (mounted) setState(() { _position = p; _pin = LatLng(p.latitude, p.longitude); });
    } catch (error) {
      if (mounted) setState(() => _locationError = error);
    }
  }

  Future<void> _loadQuote() async {
    try {
      final q = await session.api.get('/quote?fault=$_fault&class=${widget.vehicle['class']}') as Json;
      if (mounted) setState(() => _quote = q);
    } on ApiException {
      // Without a network the request can still be sent; the price is then shown on the job.
    }
  }

  void _chooseFault(String fault) {
    setState(() { _fault = fault; _quote = null; _step = 2; });
    _loadQuote();
  }

  Future<void> _send() async {
    final position = _position!, pin = _pin!;
    final moved = const Distance()(LatLng(position.latitude, position.longitude), pin) > 30;
    final id = await sosQueue.submit({
      'vehicleId': widget.vehicle['id'], 'fault': _fault, 'lat': pin.latitude, 'lng': pin.longitude,
      if (_fault == widget.fault) 'reworkOf': ?widget.reworkOf,
      if (!moved) 'accuracyM': position.accuracy.round(), if (position.isMocked) 'mockLocation': true,
      'injury': _injury, 'safeSpot': ?_safeSpot, 'loaded': ?_loaded, 'hazardous': _hazardous,
      if (_landmark.text.trim().isNotEmpty) 'landmark': _landmark.text.trim(),
      if (_eway != null) 'ewayExpiresAt': _eway!.toUtc().toIso8601String(),
    });
    if (mounted) Navigator.pop(context, id);
  }

  @override
  Widget build(BuildContext context) => PopScope(
        canPop: _step == 0,
        onPopInvokedWithResult: (popped, _) { if (!popped) setState(() => _step--); },
        child: switch (_step) { 0 => _safety(context), 1 => _faults(context), _ => _confirm(context) },
      );

  Widget _safety(BuildContext context) => MdPage(
        title: tr('पहले आपकी सुरक्षा', 'Your safety first'),
        bottom: ActionButton(label: tr('आगे बढ़ें', 'Continue'), action: () async {
          if (_fault == null) { setState(() => _step = 1); } else { _chooseFault(_fault!); }
        }),
        children: [
          YesNo(icon: Icons.personal_injury_rounded, question: tr('किसी को चोट लगी है?', 'Is anyone hurt?'), value: _injury, onChanged: (v) => setState(() => _injury = v)),
          if (_injury) ...[
            const SizedBox(height: 12),
            Panel(color: MdColors.redSoft, border: false, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(tr('पहले 112 पर कॉल करें', 'Call 112 first'), style: textOf(context).titleLarge),
              const SizedBox(height: 12),
              FilledButton.icon(style: FilledButton.styleFrom(backgroundColor: MdColors.red), onPressed: () => dial('112'), icon: const Icon(Icons.call_rounded), label: Text(tr('112 कॉल करें', 'Call 112'))),
              const SizedBox(height: 8),
              OutlinedButton.icon(onPressed: () => dial('108'), icon: const Icon(Icons.local_hospital_rounded), label: Text(tr('108 एम्बुलेंस', '108 ambulance'))),
            ])),
          ],
          const SizedBox(height: 12),
          YesNo(icon: Icons.add_road_rounded, question: tr('ट्रक सड़क से हटकर खड़ा है?', 'Is the truck off the road?'), value: _safeSpot, onChanged: (v) => setState(() => _safeSpot = v)),
          if (_safeSpot == false) Padding(padding: const EdgeInsets.only(top: 12), child: Notice(tr('खतरे की बत्तियां जलाएं और ट्रक के पीछे तिकोना रखें।', 'Turn on hazard lights and place the triangle behind the truck.'), icon: Icons.warning_amber_rounded)),
          const SizedBox(height: 12),
          YesNo(icon: Icons.inventory_2_rounded, question: tr('ट्रक में माल है?', 'Is the truck loaded?'), value: _loaded, onChanged: (v) => setState(() { _loaded = v; if (!v) _hazardous = false; })),
          if (_loaded ?? false) ...[
            const SizedBox(height: 12),
            YesNo(icon: Icons.local_fire_department_rounded, question: tr('माल खतरनाक है? (गैस, केमिकल, तेल)', 'Is the load dangerous? (gas, chemicals, fuel)'), value: _hazardous, onChanged: (v) => setState(() => _hazardous = v)),
          ],
        ],
      );

  Widget _faults(BuildContext context) => MdPage(title: tr('क्या खराब है?', 'What is wrong?'), children: [
        GridView.count(crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 12, crossAxisSpacing: 12, childAspectRatio: 1.22, children: [
          for (final f in faults) Choice(selected: _fault == f, onTap: () => _chooseFault(f), child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            FaultArt(f, size: 72), const SizedBox(height: 8), Text(faultName(f), style: textOf(context).titleMedium),
          ])),
        ]),
      ]);

  Widget _confirm(BuildContext context) => MdPage(
        title: tr('जगह और खर्च', 'Place and price'),
        bottom: ActionButton(label: tr('मैकेनिक बुलाएं', 'Get a mechanic'), color: MdColors.red, icon: Icons.sos_rounded, action: _pin == null ? null : _send),
        children: [
          SizedBox(height: 210, child: ClipRRect(borderRadius: BorderRadius.circular(18), child: _pin == null
              ? ColoredBox(color: MdColors.greenSoft, child: Center(child: _locationError == null
                  ? Column(mainAxisSize: MainAxisSize.min, children: [const CircularProgressIndicator(), const SizedBox(height: 12), Text(tr('लोकेशन ढूंढ रहे हैं', 'Finding your location'))])
                  : Padding(padding: const EdgeInsets.all(16), child: Column(mainAxisSize: MainAxisSize.min, children: [
                      Text(errorText(_locationError!), textAlign: TextAlign.center), const SizedBox(height: 10),
                      SizedBox(width: 220, child: ActionButton(label: tr('फिर कोशिश करें', 'Try again'), action: _locate)),
                      if ((_locationError as Object) case LocationException(problem: LocationProblem.deniedForever)) TextButton(onPressed: Geolocator.openAppSettings, child: Text(tr('सेटिंग खोलें', 'Open settings'))),
                    ]))))
              : JobMap(truck: _pin!, onMoved: (p) => _pin = p))),
          const SizedBox(height: 8),
          Text(_position == null ? '' : _position!.accuracy > 100
              ? tr('लोकेशन पक्की नहीं है। नक्शे को खिसकाकर पिन सही जगह रखें।', 'The location is rough. Move the map to put the pin in the right place.')
              : tr('पिन गलत हो तो नक्शा खिसकाएं।', 'Move the map if the pin is wrong.'), style: textOf(context).bodySmall),
          const SizedBox(height: 14),
          TextField(controller: _landmark, maxLength: 200, decoration: InputDecoration(labelText: tr('पास की पहचान (टोल, ढाबा, किमी)', 'Landmark (toll, dhaba, km stone)'), counterText: '', prefixIcon: const Icon(Icons.signpost_rounded))),
          const SizedBox(height: 14),
          if (widget.reworkOf != null) ...[Notice(tr('पिछले मैकेनिक आएंगे तो मज़दूरी और आने का खर्च नहीं लगेगा। कोई और आए तो नीचे दिया खर्च लगेगा।', 'If the same mechanic comes, labour and the visit are free. If someone else comes, the prices below apply.'), title: tr('वारंटी में मरम्मत', 'Repair under warranty'), icon: Icons.verified_rounded), const SizedBox(height: 12)],
          Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              FaultArt(_fault!, size: 48), const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(tr('अनुमानित खर्च', 'Expected cost'), style: textOf(context).bodySmall),
                Text(_quote == null ? '—' : '${money(_quote!['min'] as num)} – ${money(_quote!['max'] as num)}', style: textOf(context).titleLarge?.copyWith(fontSize: 22)),
              ])),
            ]),
            if (_quote != null) ...[
              const Divider(height: 24),
              DetailRow(tr('मज़दूरी', 'Labour'), '${money(_quote!['labourMin'] as num)} – ${money(_quote!['labourMax'] as num)}'),
              DetailRow(tr('आने का खर्च', 'Visit fee'), tr('${money(_quote!['visitBase'] as num)} + ${money(_quote!['visitPerKm'] as num)}/किमी', '${money(_quote!['visitBase'] as num)} + ${money(_quote!['visitPerKm'] as num)}/km')),
              if (_quote!['night'] == true) DetailRow(tr('रात का खर्च', 'Night fee'), money(_quote!['nightFee'] as num)),
              DetailRow(tr('पार्ट्स', 'Parts'), tr('बिल के हिसाब से', 'At the billed price')),
            ],
          ])),
          const SizedBox(height: 12),
          Panel(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12), onTap: () async {
            final value = await pickDateTime(context, _eway);
            if (value != null) setState(() => _eway = value);
          }, child: Row(children: [
            const Icon(Icons.description_rounded, color: MdColors.green), const SizedBox(width: 12),
            Expanded(child: Text(_eway == null ? tr('ई-वे बिल कब खत्म होगा? (वैकल्पिक)', 'When does the e-way bill expire? (optional)') : tr('ई-वे बिल: ${dateTime(_eway!)}', 'E-way bill: ${dateTime(_eway!)}'), style: textOf(context).bodyLarge?.copyWith(fontSize: 16))),
            const Icon(Icons.chevron_right_rounded),
          ])),
          const SizedBox(height: 12),
          Notice(tr('मैकेनिक के निकलने से पहले रद्द करना मुफ्त है। निकलने के बाद आने का खर्च लगेगा।', 'Cancelling is free until the mechanic sets off. After that, the visit fee applies.')),
        ],
      );
}

Future<DateTime?> pickDateTime(BuildContext context, DateTime? current) async {
  final now = DateTime.now();
  final date = await showDatePicker(context: context, initialDate: current ?? now, firstDate: now, lastDate: now.add(const Duration(days: 60)));
  if (date == null || !context.mounted) return null;
  final time = await showTimePicker(context: context, initialTime: current == null ? const TimeOfDay(hour: 23, minute: 59) : TimeOfDay.fromDateTime(current));
  return time == null ? null : DateTime(date.year, date.month, date.day, time.hour, time.minute);
}
