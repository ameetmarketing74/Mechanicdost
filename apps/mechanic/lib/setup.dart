import 'package:latlong2/latlong.dart';
import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

/// First sign-in: about, base and work, one short step at a time.
class SetupScreen extends StatefulWidget {
  const SetupScreen({super.key, required this.profile, required this.onDone});
  final Json profile;
  final Future<void> Function() onDone;
  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  int _step = 0;
  @override
  Widget build(BuildContext context) {
    final titles = [tr('आपके बारे में', 'About you'), tr('आप कहां काम करते हैं?', 'Where do you work?'), tr('आप क्या ठीक करते हैं?', 'What do you repair?')];
    Future<void> next() async => _step < 2 ? setState(() => _step++) : await widget.onDone();
    return PopScope(
      canPop: _step == 0, onPopInvokedWithResult: (popped, _) { if (!popped) setState(() => _step--); },
      child: Scaffold(
        appBar: AppBar(
          leading: _step == 0 ? null : IconButton(tooltip: tr('वापस', 'Back'), onPressed: () => setState(() => _step--), icon: const Icon(Icons.arrow_back_rounded)),
          title: Text(titles[_step]),
          bottom: PreferredSize(preferredSize: const Size.fromHeight(6), child: LinearProgressIndicator(value: (_step + 1) / 3, minHeight: 6, backgroundColor: MdColors.line)),
        ),
        body: switch (_step) {
          0 => AboutForm(profile: widget.profile, onSaved: next),
          1 => BaseForm(profile: widget.profile, onSaved: next),
          _ => WorkForm(profile: widget.profile, onSaved: next),
        },
      ),
    );
  }
}

/// Wraps one of the forms below as its own page, for later edits from the profile.
class EditPage extends StatelessWidget {
  const EditPage({super.key, required this.title, required this.form});
  final String title;
  final Widget form;
  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: Text(title)), body: form);
}

class _Form extends StatelessWidget {
  const _Form({required this.children, required this.save});
  final List<Widget> children;
  final Future<void> Function()? save;
  @override
  Widget build(BuildContext context) => Column(children: [
        Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(16, 20, 16, 24), children: children)),
        BottomBar(child: ActionButton(label: tr('सेव करें और आगे बढ़ें', 'Save and continue'), action: save)),
      ]);
}

class AboutForm extends StatefulWidget {
  const AboutForm({super.key, required this.profile, required this.onSaved});
  final Json profile;
  final Future<void> Function() onSaved;
  @override
  State<AboutForm> createState() => _AboutFormState();
}

class _AboutFormState extends State<AboutForm> {
  late final _name = TextEditingController(text: widget.profile['name'] as String? ?? session.googleName);
  late final _garage = TextEditingController(text: widget.profile['garage_name'] as String?);
  late final _bike = TextEditingController(text: plate(widget.profile['vehicle_number'] as String?));
  late String? _photo = widget.profile['photo_id'] as String?;
  @override
  void dispose() {
    _name.dispose();
    _garage.dispose();
    _bike.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _Form(
        save: _name.text.trim().isEmpty ? null : () async {
          await session.api.patch('/mechanic/profile', {
            'name': _name.text.trim(), 'photoId': ?_photo,
            if (_garage.text.trim().isNotEmpty) 'garageName': _garage.text.trim(),
            if (_bike.text.trim().isNotEmpty) 'vehicleNumber': _bike.text.trim(),
          });
          await widget.onSaved();
        },
        children: [
          Center(child: Stack(clipBehavior: Clip.none, children: [
            if (_photo != null) ServerImage(_photo!, size: 116, radius: 58, zoom: false)
            else const CircleAvatar(radius: 58, backgroundColor: MdColors.greenSoft, child: Icon(Icons.engineering_rounded, size: 62, color: MdColors.green)),
            Positioned(right: -6, bottom: -6, child: IconButton.filled(tooltip: tr('अपनी फोटो', 'Your photo'), padding: const EdgeInsets.all(12), onPressed: () async {
              try {
                final file = await takePhoto(context);
                if (file == null) return;
                final id = await session.api.upload(file.bytes, file.type, 'profile');
                if (mounted) setState(() => _photo = id);
              } catch (error) {
                if (context.mounted) showMessage(context, errorText(error));
              }
            }, icon: const Icon(Icons.photo_camera_rounded))),
          ])),
          const SizedBox(height: 14),
          Text(tr('साफ फोटो लगाएं। ड्राइवर आपको इसी से पहचानेगा।', 'Use a clear photo. The driver recognises you by it.'), textAlign: TextAlign.center, style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted)),
          const SizedBox(height: 24),
          TextField(controller: _name, maxLength: 80, textCapitalization: TextCapitalization.words, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('आपका नाम', 'Your name'), counterText: '')),
          const SizedBox(height: 14),
          TextField(controller: _garage, maxLength: 100, textCapitalization: TextCapitalization.words, decoration: InputDecoration(labelText: tr('गैराज या दुकान का नाम', 'Garage or shop name'), counterText: '')),
          const SizedBox(height: 14),
          TextField(controller: _bike, maxLength: 14, textCapitalization: TextCapitalization.characters, decoration: InputDecoration(labelText: tr('आपकी बाइक या गाड़ी का नंबर', 'Your bike or van number'), hintText: 'HR 36 B 1200', counterText: '')),
        ],
      );
}

class BaseForm extends StatefulWidget {
  const BaseForm({super.key, required this.profile, required this.onSaved});
  final Json profile;
  final Future<void> Function() onSaved;
  @override
  State<BaseForm> createState() => _BaseFormState();
}

class _BaseFormState extends State<BaseForm> {
  late LatLng? _base = widget.profile['base_lat'] == null ? null : LatLng((widget.profile['base_lat'] as num).toDouble(), (widget.profile['base_lng'] as num).toDouble());
  late double _radius = (widget.profile['radius_km'] as num).toDouble();

  Future<void> _locate() async {
    final p = await currentPosition();
    if (mounted) setState(() => _base = LatLng(p.latitude, p.longitude));
  }

  @override
  Widget build(BuildContext context) => _Form(
        save: _base == null ? null : () async {
          await session.api.patch('/mechanic/profile', {'base': {'lat': _base!.latitude, 'lng': _base!.longitude}, 'radiusKm': _radius.round()});
          await widget.onSaved();
        },
        children: [
          Text(tr('गैराज या वह जगह जहां आप आमतौर पर रहते हैं।', 'Your garage, or the spot where you usually wait.'), style: textOf(context).bodyLarge),
          const SizedBox(height: 14),
          ClipRRect(borderRadius: BorderRadius.circular(18), child: SizedBox(height: 300, child: _base == null
              ? ColoredBox(color: MdColors.greenSoft, child: Center(child: Padding(padding: const EdgeInsets.all(28), child: ActionButton(label: tr('मेरी लोकेशन लें', 'Use my location'), icon: Icons.my_location_rounded, action: _locate))))
              : JobMap(truck: _base!, onMoved: (p) => _base = p))),
          if (_base != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('पिन गलत हो तो नक्शा खिसकाएं।', 'Move the map if the pin is wrong.'), style: textOf(context).bodySmall)),
          Heading(tr('कितनी दूर तक जाएंगे?', 'How far will you travel?'), trailing: Text(tr('${_radius.round()} किमी', '${_radius.round()} km'), style: textOf(context).titleLarge?.copyWith(color: MdColors.green))),
          Slider(value: _radius, min: 5, max: 50, divisions: 9, label: '${_radius.round()}', onChanged: (v) => setState(() => _radius = v)),
        ],
      );
}

class WorkForm extends StatefulWidget {
  const WorkForm({super.key, required this.profile, required this.onSaved});
  final Json profile;
  final Future<void> Function() onSaved;
  @override
  State<WorkForm> createState() => _WorkFormState();
}

const _tools = <(String, String, String)>[
  ('compressor', 'हवा का कंप्रेसर', 'Air compressor'), ('jack_20t', '20 टन जैक', '20-tonne jack'), ('impact_wrench', 'इम्पैक्ट रिंच', 'Impact wrench'),
  ('jump_start', 'जंप स्टार्टर', 'Jump starter'), ('multimeter', 'मल्टीमीटर', 'Multimeter'), ('scanner', 'इंजन स्कैनर', 'Engine scanner'),
  ('welding', 'वेल्डिंग मशीन', 'Welding set'), ('work_light', 'काम की लाइट', 'Work light'),
];

class _WorkFormState extends State<WorkForm> {
  late final _skills = {...(widget.profile['skills'] as List).cast<String>()};
  late final _brands = {...(widget.profile['brands'] as List).cast<String>()};
  late final _toolSet = {...(widget.profile['tools'] as List).cast<String>()};
  void _flip(Set<String> set, String v) => setState(() => set.contains(v) ? set.remove(v) : set.add(v));

  @override
  Widget build(BuildContext context) => _Form(
        save: _skills.isEmpty ? null : () async {
          await session.api.patch('/mechanic/profile', {'skills': _skills.toList(), 'brands': _brands.toList(), 'tools': _toolSet.toList()});
          await widget.onSaved();
        },
        children: [
          Text(tr('सिर्फ वही चुनें जो अच्छे से आता है। इन्हीं के काम आएंगे।', 'Choose only what you do well. You get jobs for these.'), style: textOf(context).bodyLarge),
          const SizedBox(height: 14),
          GridView.count(crossAxisCount: 3, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: .92, children: [
            for (final f in faults.where((f) => f != 'other')) Choice(selected: _skills.contains(f), padding: const EdgeInsets.all(8), onTap: () => _flip(_skills, f), child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
              FaultArt(f, size: 58), const SizedBox(height: 6), FittedBox(child: Text(faultName(f), style: textOf(context).labelMedium)),
            ])),
          ]),
          Heading(tr('कौन से ट्रक?', 'Which trucks?')),
          Wrap(spacing: 8, runSpacing: 8, children: [for (final b in truckMakes) FilterChip(label: Text(b == 'Other' ? tr('बाकी सभी', 'All others') : b), selected: _brands.contains(b), onSelected: (_) => _flip(_brands, b))]),
          Heading(tr('आपके औज़ार', 'Your tools')),
          Wrap(spacing: 8, runSpacing: 8, children: [for (final (id, hi, en) in _tools) FilterChip(label: Text(tr(hi, en)), selected: _toolSet.contains(id), onSelected: (_) => _flip(_toolSet, id))]),
        ],
      );
}
