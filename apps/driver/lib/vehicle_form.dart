import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

class VehicleForm extends StatefulWidget {
  const VehicleForm({super.key, this.asOwner = false, this.vehicle});
  final bool asOwner;
  final Json? vehicle;
  @override
  State<VehicleForm> createState() => _VehicleFormState();
}

class _VehicleFormState extends State<VehicleForm> {
  late final _number = TextEditingController(text: plate(widget.vehicle?['registration'] as String?));
  late final _model = TextEditingController(text: widget.vehicle?['model'] as String?);
  late String? _make = widget.vehicle?['make'] as String?;
  late String? _class = widget.vehicle?['class'] as String?;
  late String? _bs = widget.vehicle?['bs_stage'] as String?;
  @override
  void dispose() {
    _number.dispose();
    _model.dispose();
    super.dispose();
  }

  static final _valid = RegExp(r'^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$');
  String get _clean => _number.text.toUpperCase().replaceAll(RegExp('[^A-Z0-9]'), '');

  @override
  Widget build(BuildContext context) {
    final edit = widget.vehicle != null;
    final ready = _valid.hasMatch(_clean) && _make != null && _class != null;
    return MdPage(
      title: edit ? tr('ट्रक बदलें', 'Edit truck') : tr('ट्रक जोड़ें', 'Add a truck'),
      bottom: ActionButton(label: tr('सेव करें', 'Save'), action: !ready ? null : () async {
        final body = {'make': _make, 'class': _class, 'bsStage': ?_bs, if (_model.text.trim().isNotEmpty) 'model': _model.text.trim()};
        if (edit) {
          await session.api.patch('/vehicles/${widget.vehicle!['id']}', body);
        } else {
          await session.api.post('/vehicles', {...body, 'registration': _clean, 'asOwner': widget.asOwner});
        }
        if (context.mounted) Navigator.pop(context, true);
      }),
      children: [
        // Styled like the yellow commercial plate drivers see every day.
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          decoration: BoxDecoration(color: const Color(0xFFFFCB2E), borderRadius: BorderRadius.circular(12), border: Border.all(color: MdColors.ink, width: 2.5)),
          child: TextField(
            controller: _number, enabled: !edit, textAlign: TextAlign.center, textCapitalization: TextCapitalization.characters, autofocus: !edit, onChanged: (_) => setState(() {}),
            style: textOf(context).displaySmall?.copyWith(letterSpacing: 2, fontSize: 32),
            decoration: const InputDecoration(hintText: 'HR 55 AB 1234', filled: false, border: InputBorder.none, enabledBorder: InputBorder.none, focusedBorder: InputBorder.none, disabledBorder: InputBorder.none),
          ),
        ),
        if (_clean.length > 8 && !_valid.hasMatch(_clean)) Padding(padding: const EdgeInsets.only(top: 8), child: Text(tr('गाड़ी नंबर फिर देखें', 'Check the truck number'), style: textOf(context).bodySmall?.copyWith(color: MdColors.red))),
        Heading(tr('कंपनी', 'Make')),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final m in truckMakes) Choice(selected: _make == m, onTap: () => setState(() => _make = m), padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11), child: Text(m == 'Other' ? tr('दूसरी', 'Other') : m, style: textOf(context).bodyLarge?.copyWith(fontSize: 16))),
        ]),
        Heading(tr('ट्रक का साइज़', 'Truck size')),
        for (final c in vehicleClasses) Padding(padding: const EdgeInsets.only(bottom: 8), child: Choice(selected: _class == c, onTap: () => setState(() => _class = c), child: Text(className(c), style: textOf(context).bodyLarge))),
        Heading(tr('मॉडल और BS (वैकल्पिक)', 'Model and BS stage (optional)')),
        TextField(controller: _model, maxLength: 60, decoration: InputDecoration(labelText: tr('मॉडल', 'Model'), counterText: '')),
        const SizedBox(height: 10),
        Row(children: [
          for (final b in const ['BS3', 'BS4', 'BS6']) Expanded(child: Padding(padding: const EdgeInsets.only(right: 8), child: Choice(selected: _bs == b, onTap: () => setState(() => _bs = b), child: Center(child: Text(b, style: textOf(context).titleMedium))))),
        ]),
      ],
    );
  }
}
