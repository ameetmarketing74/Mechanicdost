import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';
import 'package:share_plus/share_plus.dart';


import 'bills.dart';
import 'cost_pdf.dart';
import 'job_screen.dart';
import 'sos_flow.dart';
import 'truck_file.dart';
import 'vehicle_form.dart';

class OwnerHome extends StatelessWidget {
  const OwnerHome({super.key, required this.onOpenTab});
  final ValueChanged<int> onOpenTab;
  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () => Future.wait([session.api.get('/fleet'), session.api.get('/jobs')]),
        every: const Duration(seconds: 10),
        builder: (context, data, reload) {
          final fleet = data[0] as Json, summary = fleet['summary'] as Json;
          final open = (data[1] as List).cast<Json>().where(isOpen).toList();
          Widget stat(String value, String label, {int? tab, bool alert = false}) => Expanded(child: Panel(
              color: alert ? MdColors.marigoldSoft : MdColors.surface, border: !alert, padding: const EdgeInsets.all(14), onTap: tab == null ? null : () => onOpenTab(tab),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(value, maxLines: 1, style: textOf(context).headlineMedium?.copyWith(height: 1.15)), Text(label, style: textOf(context).bodySmall),
              ])));
          return Scaffold(body: SafeArea(child: RefreshIndicator(onRefresh: reload, child: ListView(padding: const EdgeInsets.all(16), children: [
            Row(children: [
              const Logo(wordmark: false, size: 42), const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(fleet['name'] as String, style: textOf(context).titleLarge), Text(tr('नमस्ते, ${session.me?['name']}', 'Hello, ${session.me?['name']}'), style: textOf(context).bodySmall),
              ])),
              if (session.helpline.isNotEmpty) IconButton(tooltip: tr('हेल्पलाइन', 'Helpline'), onPressed: () => dial(session.helpline), icon: const Icon(Icons.support_agent_rounded, color: MdColors.green, size: 28)),
            ]),
            const SizedBox(height: 18),
            const Announcements(),
            Row(children: [
              stat('${summary['open_jobs']}/${summary['vehicles']}', tr('ट्रक रुके हैं', 'trucks stopped'), tab: 2), const SizedBox(width: 10),
              stat('${summary['to_approve']}', tr('मंज़ूरी बाकी', 'to approve'), tab: 2, alert: summary['to_approve'] != 0),
            ]),
            const SizedBox(height: 10),
            Row(children: [stat(money(summary['month_spend_paise'] as num), tr('इस महीने का खर्च', 'spent this month'), tab: 3)]),
            const SizedBox(height: 14),
            ActionButton(label: tr('ट्रक के लिए मैकेनिक बुलाएं', 'Get a mechanic for a truck'), color: MdColors.red, icon: Icons.sos_rounded, action: () async {
              final vehicles = (await session.api.get('/vehicles') as List).cast<Json>().where((v) => v['open_job_id'] == null).toList();
              if (!context.mounted) return;
              if (vehicles.isEmpty) return onOpenTab(1);
              final vehicle = await showModalBottomSheet<Json>(context: context, isScrollControlled: true, builder: (sheet) => SafeArea(child: ListView(shrinkWrap: true, children: [
                Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 8), child: Text(tr('कौन सा ट्रक?', 'Which truck?'), style: textOf(context).titleLarge)),
                for (final v in vehicles) ListTile(leading: const Icon(Icons.local_shipping_rounded, color: MdColors.green), title: Text(plate(v['registration'] as String)), subtitle: Text(v['driver_name'] as String? ?? v['make'] as String), onTap: () => Navigator.pop(sheet, v)),
              ])));
              if (vehicle == null || !context.mounted) return;
              final id = await push<String>(context, SosFlow(vehicle: vehicle));
              if (id != null && context.mounted) await push<void>(context, JobScreen(id));
              await reload();
            }),
            const ReceivedBills(all: false),
            Heading(tr('अभी चल रहे काम', 'Happening now')),
            if (open.isEmpty) Panel(child: Row(children: [const Icon(Icons.check_circle_rounded, color: MdColors.green, size: 30), const SizedBox(width: 12), Expanded(child: Text(tr('सभी ट्रक चल रहे हैं', 'All trucks are running'), style: textOf(context).titleMedium))])),
            for (final job in open) ...[
              JobTile(job, showDriver: true, onTap: () => push<void>(context, JobScreen(job['id'] as String)).then((_) => reload())),
            ],
            const SizedBox(height: 8),
            Text(tr('नक्शे पर पिन को ट्रक की जगह रखें, अपनी जगह नहीं।', 'Put the pin where the truck is, not where you are.'), textAlign: TextAlign.center, style: textOf(context).bodySmall),
          ]))));
        },
      );
}

class TrucksScreen extends StatelessWidget {
  const TrucksScreen({super.key});
  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () => Future.wait([session.api.get('/vehicles'), session.api.get('/fleet')]),
        builder: (context, data, reload) {
          final vehicles = (data[0] as List).cast<Json>(), fleet = data[1] as Json;
          final drivers = (fleet['drivers'] as List).cast<Json>();
          return MdPage(title: tr('ट्रक और ड्राइवर', 'Trucks and drivers'), onRefresh: reload, children: [
            Heading(tr('ट्रक', 'Trucks'), trailing: TextButton.icon(onPressed: () => push<bool>(context, const VehicleForm(asOwner: true)).then((_) => reload()), icon: const Icon(Icons.add_rounded), label: Text(tr('जोड़ें', 'Add')))),
            if (vehicles.isEmpty) Empty(icon: Icons.local_shipping_rounded, title: tr('पहला ट्रक जोड़ें', 'Add your first truck'), text: tr('ट्रक जोड़ने पर SOS की खबर तुरंत आपको मिलेगी।', 'You will be told at once when its driver asks for help.')),
            for (final v in vehicles) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(
              padding: const EdgeInsets.fromLTRB(14, 12, 4, 12), onTap: () => push<void>(context, TruckFile(v['id'] as String)).then((_) => reload()),
              child: Row(children: [
                CircleAvatar(radius: 24, backgroundColor: v['open_job_id'] == null ? MdColors.greenSoft : MdColors.redSoft, child: Icon(Icons.local_shipping_rounded, color: v['open_job_id'] == null ? MdColors.green : MdColors.red)),
                const SizedBox(width: 12),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(plate(v['registration'] as String), style: textOf(context).titleMedium),
                  Text([v['make'], v['model']].whereType<String>().join(' '), style: textOf(context).bodySmall),
                  Text(v['driver_name'] as String? ?? tr('ड्राइवर नहीं जुड़ा', 'No driver'), style: textOf(context).bodyMedium?.copyWith(color: v['driver_name'] == null ? MdColors.amberText : null)),
                  if (v['papers_due'] != 0) Padding(padding: const EdgeInsets.only(top: 6), child: Tag.warn(tr('${v['papers_due']} कागज़ पर ध्यान दें', '${v['papers_due']} ${v['papers_due'] == 1 ? 'paper needs' : 'papers need'} attention'), icon: Icons.schedule_rounded)),
                ])),
                PopupMenuButton<String>(
                  tooltip: tr('विकल्प', 'Options'),
                  onSelected: (action) async {
                    switch (action) {
                      case 'driver':
                        final id = await _chooseDriver(context, drivers);
                        if (id != null) await session.api.patch('/vehicles/${v['id']}', {'driverId': id.isEmpty ? null : id});
                      case 'edit':
                        await push<bool>(context, VehicleForm(asOwner: true, vehicle: v));
                      case 'remove':
                        if (await confirm(context, tr('यह ट्रक हटाएं?', 'Remove this truck?'), tr('पुराने काम और बिल बने रहेंगे।', 'Past jobs and bills are kept.'), tr('हटाएं', 'Remove'), danger: true)) await session.api.patch('/vehicles/${v['id']}', {'archived': true});
                    }
                    await reload();
                  },
                  itemBuilder: (_) => [
                    PopupMenuItem(value: 'driver', child: Text(tr('ड्राइवर चुनें', 'Choose driver'))),
                    PopupMenuItem(value: 'edit', child: Text(tr('बदलें', 'Edit'))),
                    PopupMenuItem(value: 'remove', child: Text(tr('हटाएं', 'Remove'))),
                  ],
                ),
              ]),
            )),
            Heading(tr('ड्राइवर', 'Drivers'), trailing: TextButton.icon(onPressed: () => push<bool>(context, const _DriverForm()).then((_) => reload()), icon: const Icon(Icons.person_add_alt_1_rounded), label: Text(tr('जोड़ें', 'Add')))),
            if (drivers.isNotEmpty) Panel(padding: EdgeInsets.zero, child: Column(children: [
              for (final (i, d) in drivers.indexed) ...[
                if (i > 0) const Divider(),
                ListTile(
                  title: Text(d['name'] as String? ?? ''), subtitle: Text(d['registration'] == null ? tr('कोई ट्रक नहीं', 'No truck') : plate(d['registration'] as String)),
                  leading: IconButton(tooltip: tr('कॉल', 'Call'), icon: const Icon(Icons.call_rounded, color: MdColors.green), onPressed: () => dial(d['phone'] as String)),
                  trailing: IconButton(tooltip: tr('हटाएं', 'Remove'), icon: const Icon(Icons.close_rounded), onPressed: () async {
                    if (!await confirm(context, tr('${d['name']} को हटाएं?', 'Remove ${d['name']}?'), tr('वे आपके ट्रक से मदद नहीं मांग पाएंगे।', 'They can no longer ask for help for your trucks.'), tr('हटाएं', 'Remove'), danger: true)) return;
                    await session.api.delete('/fleet/drivers/${d['id']}');
                    await reload();
                  }),
                ),
              ],
            ])),
          ]);
        },
      );

  Future<String?> _chooseDriver(BuildContext context, List<Json> drivers) => showModalBottomSheet<String>(context: context, builder: (sheet) => SafeArea(child: ListView(shrinkWrap: true, children: [
        for (final d in drivers) ListTile(leading: const Icon(Icons.person_rounded), title: Text(d['name'] as String? ?? d['phone'] as String), onTap: () => Navigator.pop(sheet, d['id'] as String)),
        ListTile(leading: const Icon(Icons.person_off_rounded), title: Text(tr('कोई नहीं', 'Nobody')), onTap: () => Navigator.pop(sheet, '')),
      ])));
}

class _DriverForm extends StatefulWidget {
  const _DriverForm();
  @override
  State<_DriverForm> createState() => _DriverFormState();
}

class _DriverFormState extends State<_DriverForm> {
  final _name = TextEditingController(), _phone = TextEditingController();
  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }
  @override
  Widget build(BuildContext context) {
    final ready = _name.text.trim().isNotEmpty && RegExp(r'^[6-9]\d{9}$').hasMatch(_phone.text);
    return MdPage(title: tr('ड्राइवर जोड़ें', 'Add a driver'), bottom: ActionButton(label: tr('जोड़ें', 'Add driver'), action: !ready ? null : () async {
      await session.api.post('/fleet/drivers', {'name': _name.text.trim(), 'phone': _phone.text});
      if (context.mounted) Navigator.pop(context, true);
    }), children: [
      TextField(controller: _name, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('नाम', 'Name'))),
      const SizedBox(height: 14),
      TextField(controller: _phone, keyboardType: TextInputType.phone, maxLength: 10, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('मोबाइल नंबर', 'Mobile number'), prefixText: '+91  ', counterText: '')),
      const SizedBox(height: 14),
      Notice(tr('ड्राइवर इसी नंबर से ऐप में लॉगिन करे। ट्रक अपने-आप दिखेगा।', 'The driver logs in with this number. The truck appears by itself.')),
    ]);
  }
}

class CostsScreen extends StatefulWidget {
  const CostsScreen({super.key});
  @override
  State<CostsScreen> createState() => _CostsScreenState();
}

class _CostsScreenState extends State<CostsScreen> {
  DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  String get _key => '${_month.year}-${_month.month.toString().padLeft(2, '0')}';
  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        key: ValueKey(_key),
        load: () async => await session.api.get('/fleet/costs?month=$_key') as List<dynamic>,
        builder: (context, data, reload) {
          final rows = data.cast<Json>();
          final total = rows.fold<num>(0, (sum, r) => sum + (r['spend_paise'] as num));
          final hours = rows.fold<num>(0, (sum, r) => sum + (r['downtime_hours'] as num));
          final top = rows.fold<num>(1, (m, r) => (r['spend_paise'] as num) > m ? r['spend_paise'] as num : m);
          final current = _month.year == DateTime.now().year && _month.month == DateTime.now().month;
          return MdPage(title: tr('खर्च और रुका समय', 'Costs and downtime'), onRefresh: reload, children: [
            Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
              IconButton(tooltip: tr('पिछला महीना', 'Previous month'), onPressed: () => setState(() => _month = DateTime(_month.year, _month.month - 1)), icon: const Icon(Icons.chevron_left_rounded)),
              Text('${monthName(_month.month)} ${_month.year}', style: textOf(context).titleLarge),
              IconButton(tooltip: tr('अगला महीना', 'Next month'), onPressed: current ? null : () => setState(() => _month = DateTime(_month.year, _month.month + 1)), icon: const Icon(Icons.chevron_right_rounded)),
            ]),
            const SizedBox(height: 8),
            Panel(color: MdColors.greenDark, border: false, child: Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(tr('कुल खर्च', 'Total spent'), style: textOf(context).bodyMedium?.copyWith(color: Colors.white)), Text(money(total), style: textOf(context).headlineMedium?.copyWith(color: Colors.white))])),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(tr('ट्रक रुके रहे', 'Time stopped'), style: textOf(context).bodyMedium?.copyWith(color: Colors.white)), Text(tr('${hours.toStringAsFixed(1)} घंटे', '${hours.toStringAsFixed(1)} hours'), style: textOf(context).headlineMedium?.copyWith(color: Colors.white))])),
            ])),
            Heading(tr('ट्रक के हिसाब से', 'By truck')),
            for (final r in rows) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [Expanded(child: Text(plate(r['registration'] as String), style: textOf(context).titleMedium)), Text(money(r['spend_paise'] as num), style: textOf(context).titleMedium)]),
              const SizedBox(height: 8),
              ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: (r['spend_paise'] as num) / top, minHeight: 8, backgroundColor: MdColors.canvas, color: MdColors.green)),
              const SizedBox(height: 8),
              Text(tr('${r['jobs']} काम · ${r['downtime_hours']} घंटे रुका', '${r['jobs']} jobs · stopped ${r['downtime_hours']} hours'), style: textOf(context).bodySmall),
            ]))),
            const SizedBox(height: 6),
            ActionButton(outlined: true, icon: Icons.table_view_rounded, label: tr('एक्सेल के लिए CSV भेजें', 'Share CSV for Excel'), action: total == 0 ? null : () async {
              final csv = await session.api.get('/fleet/export.csv?month=$_key') as String;
              await SharePlus.instance.share(ShareParams(files: [XFile.fromData(utf8.encode(csv), mimeType: 'text/csv')], fileNameOverrides: ['mechanicdost-$_key.csv']));
            }),
            const SizedBox(height: 10),
            ActionButton(outlined: true, icon: Icons.picture_as_pdf_rounded, label: tr('PDF भेजें', 'Share PDF'), action: total == 0 ? null : () async => shareCostPdf(_key, '${session.me?['fleet']?['name']}', rows, total, hours)),
          ]);
        },
      );
}
