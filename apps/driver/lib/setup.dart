import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'vehicle_form.dart';

/// First sign-in: name and role, then a truck or a company.
class SetupScreen extends StatefulWidget {
  const SetupScreen({super.key});
  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  final _name = TextEditingController(text: session.googleName), _company = TextEditingController();
  String _role = 'driver';
  @override
  void dispose() {
    _name.dispose();
    _company.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ready = _name.text.trim().isNotEmpty && (_role == 'driver' || _company.text.trim().isNotEmpty);
    Widget role(String value, IconData icon, String title, String text) => Choice(selected: _role == value, onTap: () => setState(() => _role = value), child: Row(children: [
      CircleAvatar(radius: 26, backgroundColor: _role == value ? MdColors.green : MdColors.canvas, foregroundColor: _role == value ? Colors.white : MdColors.green, child: Icon(icon, size: 28)),
      const SizedBox(width: 14),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: textOf(context).titleMedium), Text(text, style: textOf(context).bodySmall)])),
    ]));
    return MdPage(
      title: tr('आपके बारे में', 'About you'),
      bottom: ActionButton(label: tr('आगे बढ़ें', 'Continue'), action: !ready ? null : () async {
        if (_role == 'owner') await session.api.put('/fleet', {'name': _company.text.trim()});
        await session.api.patch('/me', {'name': _name.text.trim(), 'roles': [_role]});
        await session.prefs.setString('mode', _role);
        if (_role == 'driver' && context.mounted) await push<void>(context, const VehicleForm());
        await session.refresh();
      }),
      children: [
        TextField(controller: _name, textCapitalization: TextCapitalization.words, maxLength: 80, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('आपका नाम', 'Your name'), counterText: '')),
        Heading(tr('आप कौन हैं?', 'Who are you?')),
        role('driver', Icons.person_rounded, tr('ड्राइवर', 'Driver'), tr('मैं ट्रक चलाता हूं', 'I drive the truck')),
        const SizedBox(height: 12),
        role('owner', Icons.local_shipping_rounded, tr('ट्रक मालिक', 'Truck owner'), tr('मेरे पास एक या ज़्यादा ट्रक हैं', 'I own one or more trucks')),
        if (_role == 'owner') ...[
          const SizedBox(height: 20),
          TextField(controller: _company, maxLength: 80, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('कंपनी या ट्रांसपोर्ट का नाम', 'Company or transport name'), counterText: '')),
        ],
      ],
    );
  }
}
