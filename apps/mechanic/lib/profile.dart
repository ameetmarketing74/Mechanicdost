import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'bill_form.dart';
import 'documents.dart';
import 'setup.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key, required this.profile, required this.refresh});
  final Json profile;
  final Future<void> Function() refresh;

  @override
  Widget build(BuildContext context) {
    final p = profile;
    Future<void> open(Widget page) => push<void>(context, page).then((_) => refresh());
    Future<void> saved() async { if (context.mounted) Navigator.pop(context); }
    final shift = p['shift_start'] == null ? tr('पूरा दिन', 'All day') : '${_hour(p['shift_start'] as String)} – ${_hour(p['shift_end'] as String)}';
    Widget item(IconData icon, String title, String? value, Widget page) => ListTile(
        leading: Icon(icon), title: Text(title), subtitle: value == null ? null : Text(value, maxLines: 1, overflow: TextOverflow.ellipsis), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => open(page));
    return MdPage(title: tr('प्रोफाइल', 'Profile'), onRefresh: refresh, children: [
      Panel(child: Row(children: [
        if (p['photo_id'] != null) ServerImage(p['photo_id'] as String, size: 68, radius: 34) else const CircleAvatar(radius: 34, backgroundColor: MdColors.greenSoft, child: Icon(Icons.engineering_rounded, size: 38, color: MdColors.green)),
        const SizedBox(width: 14),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${p['name']}', style: textOf(context).titleLarge),
          Text([if (p['garage_name'] != null) p['garage_name'], p['phone']].join(' · '), style: textOf(context).bodySmall),
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            if (p['id_check'] == 'approved') Tag(tr('पहचान पत्र जांचा', 'ID checked'), icon: Icons.badge_rounded) else Tag.warn(tr('जांच बाकी', 'Checks not complete')),
            if (p['skill_checked'] == true) Tag(tr('हुनर जांचा', 'Skills checked'), icon: Icons.handyman_rounded),
          ]),
        ])),
      ])),
      const SizedBox(height: 14),
      Panel(padding: EdgeInsets.zero, child: Column(children: [
        item(Icons.badge_rounded, tr('पहचान और जांच', 'ID and checks'), null, const DocumentsScreen()), const Divider(),
        item(Icons.person_rounded, tr('नाम, फोटो और गैराज', 'Name, photo and garage'), p['garage_name'] as String?, EditPage(title: tr('आपके बारे में', 'About you'), form: AboutForm(profile: p, onSaved: saved))), const Divider(),
        item(Icons.pin_drop_rounded, tr('जगह और दूरी', 'Base and distance'), tr('${p['radius_km']} किमी तक', 'Up to ${p['radius_km']} km'), EditPage(title: tr('आप कहां काम करते हैं?', 'Where do you work?'), form: BaseForm(profile: p, onSaved: saved))), const Divider(),
        item(Icons.handyman_rounded, tr('हुनर, ट्रक और औज़ार', 'Skills, trucks and tools'), (p['skills'] as List).cast<String>().map(faultName).join(', '), EditPage(title: tr('आप क्या ठीक करते हैं?', 'What do you repair?'), form: WorkForm(profile: p, onSaved: saved))), const Divider(),
        item(Icons.schedule_rounded, tr('काम का समय और छुट्टी', 'Work hours and holiday'), [shift, if (p['night_available'] == true) tr('रात में भी', 'Nights too')].join(' · '), HoursScreen(profile: p)), const Divider(),
        item(Icons.currency_rupee_rounded, tr('UPI आईडी', 'UPI ID'), p['upi_id'] as String? ?? tr('जोड़ें, ताकि पैसे मिल सकें', 'Add it so customers can pay you directly'), UpiScreen(upi: p['upi_id'] as String?)), const Divider(),
        item(Icons.receipt_long_rounded, tr('बिल की जानकारी', 'Bill details'), p['gstin'] != null ? 'GSTIN ${p['gstin']}' : p['address'] as String? ?? tr('दुकान का पता और GST नंबर', 'Shop address and GST number'), BillDetailsScreen(profile: p)), const Divider(),
        item(Icons.star_rounded, tr('मेरी रेटिंग', 'My ratings'), (p['rating_count'] as int) > 0 ? '${(p['rating_avg'] as num).toStringAsFixed(1)} (${p['rating_count']})' : null, const RatingsScreen()),
      ])),
      const SizedBox(height: 14),
      const AccountOptions(),
    ]);
  }
}

String _hour(String time) => clock(DateTime(2000, 1, 1, int.parse(time.substring(0, 2)), int.parse(time.substring(3, 5))));

class HoursScreen extends StatefulWidget {
  const HoursScreen({super.key, required this.profile});
  final Json profile;
  @override
  State<HoursScreen> createState() => _HoursScreenState();
}

class _HoursScreenState extends State<HoursScreen> {
  late bool _night = widget.profile['night_available'] == true, _allDay = widget.profile['shift_start'] == null;
  late TimeOfDay _start = _parse(widget.profile['shift_start'], 8), _end = _parse(widget.profile['shift_end'], 20);
  static TimeOfDay _parse(Object? v, int fallback) => v is String ? TimeOfDay(hour: int.parse(v.substring(0, 2)), minute: int.parse(v.substring(3, 5))) : TimeOfDay(hour: fallback, minute: 0);
  static String _text(TimeOfDay t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    Widget time(String label, TimeOfDay value, ValueChanged<TimeOfDay> onChanged) => Expanded(child: Panel(onTap: () async {
      final picked = await showTimePicker(context: context, initialTime: value);
      if (picked != null) setState(() => onChanged(picked));
    }, child: Column(children: [Text(label, style: textOf(context).bodySmall), Text(_hour(_text(value)), style: textOf(context).titleLarge)])));
    return MdPage(
      title: tr('काम का समय और छुट्टी', 'Work hours and holiday'),
      bottom: ActionButton(label: tr('सेव करें', 'Save'), action: () async {
        await session.api.patch('/mechanic/profile', {'nightAvailable': _night, 'shiftStart': _allDay ? null : _text(_start), 'shiftEnd': _allDay ? null : _text(_end)});
        if (context.mounted) Navigator.pop(context);
      }),
      children: [
        YesNo(icon: Icons.nightlight_round, question: tr('रात में काम करेंगे?', 'Will you work at night?'), value: _night, onChanged: (v) => setState(() => _night = v)),
        Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 16), child: Text(tr('रात के काम पर अलग से खर्च मिलता है।', 'Night jobs pay an extra night fee.'), style: textOf(context).bodySmall)),
        YesNo(icon: Icons.schedule_rounded, question: tr('पूरे दिन काम लेंगे?', 'Take jobs all day?'), value: _allDay, onChanged: (v) => setState(() => _allDay = v)),
        if (!_allDay) ...[const SizedBox(height: 12), Row(children: [time(tr('शुरू', 'From'), _start, (t) => _start = t), const SizedBox(width: 12), time(tr('खत्म', 'To'), _end, (t) => _end = t)])],
        Heading(tr('छुट्टी', 'Holiday')),
        ActionButton(outlined: true, icon: Icons.beach_access_rounded, label: tr('कब तक छुट्टी पर हैं?', 'Set a holiday'), action: () async {
          final now = DateTime.now();
          final day = await showDatePicker(context: context, firstDate: now, lastDate: now.add(const Duration(days: 60)), initialDate: now.add(const Duration(days: 1)), helpText: tr('आखिरी दिन चुनें', 'Choose the last day'));
          if (day == null) return;
          await session.api.post('/mechanic/online', {'online': false, 'holidayUntil': '${day.year}-${day.month.toString().padLeft(2, '0')}-${day.day.toString().padLeft(2, '0')}'});
          if (context.mounted) { showMessage(context, tr('${shortDate(day)} तक काम नहीं आएगा।', 'No jobs until ${shortDate(day)}.')); Navigator.pop(context); }
        }),
        Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 0), child: Text(tr('ऑनलाइन जाते ही छुट्टी खत्म हो जाएगी।', 'Going online ends the holiday.'), style: textOf(context).bodySmall)),
      ],
    );
  }
}

class UpiScreen extends StatefulWidget {
  const UpiScreen({super.key, this.upi});
  final String? upi;
  @override
  State<UpiScreen> createState() => _UpiScreenState();
}

class _UpiScreenState extends State<UpiScreen> {
  late final _upi = TextEditingController(text: widget.upi);
  @override
  void dispose() {
    _upi.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MdPage(
        title: tr('UPI आईडी', 'UPI ID'),
        bottom: ActionButton(label: tr('सेव करें', 'Save'), action: !RegExp(r'^[\w.-]{2,256}@[a-zA-Z]{2,64}$').hasMatch(_upi.text.trim()) ? null : () async {
          await session.api.patch('/mechanic/profile', {'upiId': _upi.text.trim()});
          if (context.mounted) Navigator.pop(context);
        }),
        children: [
          Text(tr('ऑनलाइन भुगतान में से आपका हिस्सा और सीधे UPI के पैसे इसी आईडी पर आएंगे।', 'Your share of online payments and direct UPI payments come to this ID.'), style: textOf(context).bodyLarge),
          const SizedBox(height: 18),
          TextField(controller: _upi, autofocus: true, autocorrect: false, keyboardType: TextInputType.emailAddress, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('UPI आईडी', 'UPI ID'), hintText: 'name@bank')),
          const SizedBox(height: 14),
          Notice(tr('एक-एक अक्षर मिला लें। गलत आईडी पर गया पैसा वापस लाना मुश्किल है।', 'Check every letter. Money sent to a wrong ID is hard to get back.'), icon: Icons.priority_high_rounded),
        ],
      );
}

class RatingsScreen extends StatelessWidget {
  const RatingsScreen({super.key});
  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/mechanic/earnings') as Json,
        builder: (context, e, reload) {
          final ratings = (e['ratings'] as List).cast<Json>();
          return MdPage(title: tr('मेरी रेटिंग', 'My ratings'), onRefresh: reload, children: [
            if (ratings.isEmpty) Empty(icon: Icons.star_rounded, title: tr('अभी कोई रेटिंग नहीं', 'No ratings yet'), text: tr('काम पूरा होने पर ग्राहक रेटिंग देता है।', 'Customers rate you after each job.')),
            for (final r in ratings) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Semantics(label: '${r['score']}/5', child: Row(children: [for (var i = 1; i <= 5; i++) Icon(i <= (r['score'] as int) ? Icons.star_rounded : Icons.star_outline_rounded, size: 22, color: MdColors.marigold)])),
                const Spacer(), Text(shortDate(parseTime(r['created_at'])!), style: textOf(context).bodySmall),
              ]),
              if (r['comment'] != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(r['comment'] as String, style: textOf(context).bodyLarge)),
            ]))),
          ]);
        },
      );
}
