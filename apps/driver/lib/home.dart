import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'job_screen.dart';
import 'sos_flow.dart';
import 'sos_queue.dart';
import 'truck_file.dart';
import 'vehicle_form.dart';

/// The driver's first screen. One big button, the truck it is for, and the open job if there is one.
class DriverHome extends StatefulWidget {
  const DriverHome({super.key});
  @override
  State<DriverHome> createState() => _DriverHomeState();
}

class _DriverHomeState extends State<DriverHome> {
  String? _vehicleId = session.prefs.getString('vehicle');

  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () => Future.wait([session.api.get('/vehicles'), session.api.get('/jobs')]),
        every: const Duration(seconds: 10),
        builder: (context, data, reload) {
          final vehicles = (data[0] as List).cast<Json>();
          final jobs = (data[1] as List).cast<Json>();
          final open = jobs.where(isOpen).toList();
          final vehicle = vehicles.where((v) => v['id'] == _vehicleId).firstOrNull ?? vehicles.firstOrNull;
          final width = MediaQuery.sizeOf(context).width.clamp(0, 560).toDouble();

          Future<void> openJob(String id) => push<void>(context, JobScreen(id)).then((_) => reload());
          Future<void> sos(String? fault) async {
            if (vehicle == null) {
              await push<void>(context, const VehicleForm());
              return reload();
            }
            final id = await push<String>(context, SosFlow(vehicle: vehicle, fault: fault));
            if (id != null) await openJob(id);
            await reload();
          }

          return Scaffold(body: RefreshIndicator(onRefresh: reload, child: ListView(padding: EdgeInsets.zero, children: [
            Stack(children: [
              const HighwayScene(height: 250),
              SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 12, 8, 0), child: Row(children: [
                const Logo(light: true, size: 34), const Spacer(),
                if (session.helpline.isNotEmpty) IconButton(tooltip: tr('हेल्पलाइन', 'Helpline'), onPressed: () => dial(session.helpline), icon: const Icon(Icons.support_agent_rounded, color: Colors.white, size: 28)),
              ]))),
            ]),
            Transform.translate(offset: const Offset(0, -22), child: Container(
              decoration: const BoxDecoration(color: MdColors.canvas, borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
              padding: const EdgeInsets.fromLTRB(16, 20, 16, 0),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                ListenableBuilder(listenable: sosQueue, builder: (context, _) => sosQueue.pending == null ? const SizedBox.shrink()
                    : Padding(padding: const EdgeInsets.only(bottom: 16), child: _Pending(vehicles: vehicles))),
                for (final job in open) Padding(padding: const EdgeInsets.only(bottom: 16), child: _OpenJob(job, onTap: () => openJob(job['id'] as String))),
                const Announcements(),
                if (vehicle != null) Panel(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  onTap: () async {
                    final picked = await _pickVehicle(context, vehicles, vehicle);
                    if (picked == null) return reload();
                    await session.prefs.setString('vehicle', picked);
                    setState(() => _vehicleId = picked);
                  },
                  child: Row(children: [
                    const Icon(Icons.local_shipping_rounded, color: MdColors.green, size: 28), const SizedBox(width: 12),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(plate(vehicle['registration'] as String), style: textOf(context).titleMedium),
                      Text([vehicle['make'], vehicle['model']].whereType<String>().join(' '), style: textOf(context).bodySmall),
                    ])),
                    Text(tr('बदलें', 'Change'), style: textOf(context).labelMedium?.copyWith(color: MdColors.green)),
                    const Icon(Icons.expand_more_rounded, color: MdColors.green),
                  ]),
                ),
                const SizedBox(height: 16),
                if (vehicle == null || vehicle['open_job_id'] == null) ...[
                  _SosButton(onTap: () => sos(null)),
                  Heading(tr('क्या खराब है?', 'What is wrong?')),
                  GridView.count(
                    crossAxisCount: 4, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 14, crossAxisSpacing: 8, padding: EdgeInsets.zero,
                    childAspectRatio: ((width - 32 - 24) / 4) / 98,
                    children: [
                      for (final f in faults) InkWell(borderRadius: BorderRadius.circular(16), onTap: () => sos(f), child: Column(children: [
                        FaultArt(f, size: 64), const SizedBox(height: 6),
                        Text(faultName(f), maxLines: 1, overflow: TextOverflow.ellipsis, style: textOf(context).labelMedium),
                      ])),
                    ],
                  ),
                ] else ...[
                  // Useful while waiting, and shown instead of a second SOS for the same truck.
                  Text(tr('रुकते समय ध्यान रखें', 'While you wait'), style: textOf(context).titleMedium),
                  const SizedBox(height: 10),
                  const SafetyTips(),
                ],
                if (vehicle != null) ...[
                  const SizedBox(height: 20),
                  Panel(padding: const EdgeInsets.all(14), color: vehicle['papers_due'] != 0 ? MdColors.marigoldSoft : MdColors.surface, border: vehicle['papers_due'] == 0,
                    onTap: () => push<void>(context, TruckFile(vehicle['id'] as String)).then((_) => reload()),
                    child: Row(children: [
                      const CircleAvatar(radius: 24, backgroundColor: MdColors.greenSoft, child: Icon(Icons.folder_copy_rounded, color: MdColors.green)), const SizedBox(width: 14),
                      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(tr('ट्रक की फाइल', 'Truck file'), style: textOf(context).titleMedium),
                        Text(vehicle['papers_due'] == 0 ? tr('कागज़, सर्विस और मरम्मत', 'Papers, service and repairs') : tr('${vehicle['papers_due']} कागज़ पर ध्यान दें', '${vehicle['papers_due']} ${vehicle['papers_due'] == 1 ? 'paper needs' : 'papers need'} attention'), style: textOf(context).bodySmall?.copyWith(color: MdColors.ink)),
                      ])),
                      const Icon(Icons.chevron_right_rounded),
                    ])),
                ],
                Heading(tr('आस-पास ढूंढें', 'Find nearby')),
                const NearbyHelp(),
                const SizedBox(height: 20),
                Row(children: [
                  Expanded(child: _Quick(Icons.emergency_rounded, tr('पुलिस, एम्बुलेंस', 'Police, ambulance'), '112', MdColors.red)),
                  const SizedBox(width: 12),
                  Expanded(child: _Quick(Icons.add_road_rounded, tr('हाईवे मदद', 'Highway help'), '1033', MdColors.green)),
                ]),
              ]),
            )),
          ])));
        },
      );

  Future<String?> _pickVehicle(BuildContext context, List<Json> vehicles, Json current) => showModalBottomSheet<String>(
        context: context,
        builder: (sheet) => SafeArea(child: ListView(shrinkWrap: true, children: [
          for (final v in vehicles) ListTile(
            leading: const Icon(Icons.local_shipping_rounded), title: Text(plate(v['registration'] as String)), subtitle: Text(v['make'] as String),
            trailing: v['id'] == current['id'] ? const Icon(Icons.check_circle_rounded, color: MdColors.green) : null, onTap: () => Navigator.pop(sheet, v['id'] as String)),
          ListTile(leading: const Icon(Icons.add_rounded, color: MdColors.green), title: Text(tr('नया ट्रक जोड़ें', 'Add a truck')), onTap: () async {
            await push<void>(sheet, const VehicleForm());
            if (sheet.mounted) Navigator.pop(sheet);
          }),
        ])),
      );
}

class _SosButton extends StatelessWidget {
  const _SosButton({required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
        color: MdColors.red, borderRadius: BorderRadius.circular(20), clipBehavior: Clip.antiAlias,
        child: InkWell(onTap: onTap, child: Padding(padding: const EdgeInsets.all(18), child: Row(children: [
          Container(width: 72, height: 72, alignment: Alignment.center, decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
              child: Text('SOS', style: textOf(context).titleLarge?.copyWith(color: MdColors.red, fontWeight: FontWeight.w700, fontSize: 24, height: 1.1))),
          const SizedBox(width: 16),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr('मैकेनिक बुलाएं', 'Get a mechanic'), style: textOf(context).titleLarge?.copyWith(color: Colors.white, fontSize: 23)),
            Text(tr('लोकेशन अपने-आप जाएगी', 'Your location is sent for you'), style: textOf(context).bodyMedium?.copyWith(color: Colors.white)),
          ])),
          const Icon(Icons.chevron_right_rounded, color: Colors.white, size: 32),
        ]))),
      );
}

class _OpenJob extends StatelessWidget {
  const _OpenJob(this.job, {required this.onTap});
  final Json job;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Panel(
        color: MdColors.greenDark, border: false, onTap: onTap,
        child: Row(children: [
          FaultArt(job['fault'] as String, size: 52), const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(statusName(job['status'] as String), style: textOf(context).titleLarge?.copyWith(color: Colors.white)),
            Text([plate(job['registration'] as String), if (job['mechanic_name'] != null) job['mechanic_name']].join(' · '), style: textOf(context).bodyMedium?.copyWith(color: Colors.white)),
          ])),
          const Icon(Icons.arrow_forward_rounded, color: MdColors.marigold, size: 28),
        ]),
      );
}

class _Quick extends StatelessWidget {
  const _Quick(this.icon, this.label, this.number, this.color);
  final IconData icon;
  final String label, number;
  final Color color;
  @override
  Widget build(BuildContext context) => Panel(padding: const EdgeInsets.all(14), onTap: () => dial(number), child: Row(children: [
        Icon(icon, color: color, size: 26), const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(number, style: textOf(context).titleMedium?.copyWith(height: 1.1)), Text(label, style: textOf(context).bodySmall?.copyWith(fontSize: 12.5))])),
      ]));
}

class _Pending extends StatelessWidget {
  const _Pending({required this.vehicles});
  final List<Json> vehicles;
  @override
  Widget build(BuildContext context) {
    final truck = vehicles.where((v) => v['id'] == sosQueue.pending!['vehicleId']).firstOrNull;
    return Panel(color: MdColors.marigoldSoft, border: false, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 3, color: MdColors.amberText)), const SizedBox(width: 12),
        Expanded(child: Text(tr('मदद की मांग भेज रहे हैं', 'Sending your request'), style: textOf(context).titleMedium)),
      ]),
      const SizedBox(height: 6),
      Text(tr('इंटरनेट कमज़ोर है। हम कोशिश करते रहेंगे। SMS या कॉल से जल्दी मदद मिल सकती है।', 'The internet is weak. We keep trying. An SMS or a call may be faster.'), style: textOf(context).bodyMedium),
      if (session.helpline.isNotEmpty) ...[
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: OutlinedButton.icon(onPressed: () => sosQueue.sendBySms(truck?['registration'] as String? ?? ''), icon: const Icon(Icons.sms_rounded), label: const Text('SMS'))),
          const SizedBox(width: 10),
          Expanded(child: OutlinedButton.icon(onPressed: () => dial(session.helpline), icon: const Icon(Icons.call_rounded), label: Text(tr('कॉल', 'Call')))),
        ]),
      ],
      TextButton(onPressed: sosQueue.clear, child: Text(tr('रद्द करें', 'Cancel'))),
    ]));
  }
}

class SafetyTips extends StatelessWidget {
  const SafetyTips({super.key});
  @override
  Widget build(BuildContext context) => Panel(child: Column(children: [
        for (final (i, (icon, text)) in [
          (Icons.warning_amber_rounded, tr('खतरे की चारों बत्तियां जलाएं', 'Turn on the hazard lights')),
          (Icons.change_history_rounded, tr('ट्रक के पीछे दूर तिकोना रखें', 'Place the warning triangle well behind the truck')),
          (Icons.swap_horiz_rounded, tr('हो सके तो ट्रक सड़क से नीचे करें', 'Move off the road if you can')),
          (Icons.accessibility_new_rounded, tr('सड़क पर न खड़े हों', 'Do not stand on the road')),
        ].indexed) ...[
          if (i > 0) const Divider(height: 20),
          Row(children: [Icon(icon, color: MdColors.amberText, size: 26), const SizedBox(width: 14), Expanded(child: Text(text, style: textOf(context).bodyLarge?.copyWith(fontSize: 16)))]),
        ],
      ]));
}
