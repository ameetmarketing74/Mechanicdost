import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import 'art.dart';
import 'format.dart';
import 'job.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

String billLine(Json item) => switch (item['kind']) {
      'visit' => tr('आने का खर्च', 'Visit fee'),
      'night' => tr('रात का खर्च', 'Night fee'),
      'labour' when item['name'] == null => tr('मज़दूरी', 'Labour'),
      _ => '${item['name']}',
    };

/// Plain message that goes with a shared bill. It works in WhatsApp, SMS and anywhere else.
String billMessage(Json bill) {
  final who = (bill['seller'] as Json)['garage'] ?? (bill['seller'] as Json)['name'];
  return tr('$who का बिल ${bill['number']}: ${money(bill['total_paise'] as num)}\n${bill['link']}', 'Bill ${bill['number']} from $who: ${money(bill['total_paise'] as num)}\n${bill['link']}');
}

/// Opens a chat with this number and the message typed in. The person still presses send.
Future<bool> whatsApp(String phone, String text) =>
    launchUrl(Uri.https('wa.me', '/${phone.replaceAll(RegExp(r'\D'), '')}', {'text': text}), mode: LaunchMode.externalApplication).catchError((_) => false);

Uri billUpi(Json bill) => Uri(scheme: 'upi', host: 'pay', queryParameters: {
      'pa': bill['upi_id'] as String, 'pn': '${(bill['seller'] as Json)['name']}', 'am': ((bill['total_paise'] as int) / 100).toStringAsFixed(2), 'cu': 'INR', 'tn': '${bill['number']}',
    });

/// Opens the bill's page, which goes straight on to the payment. The phone's browser hands over to any UPI app.
Future<bool> payOnline(Json bill) => launchUrl(Uri.parse('${bill['link']}?pay=1&lang=${tr('hi', 'en')}'), mode: LaunchMode.externalApplication).catchError((_) => false);

/// The bill as it would look on paper. It is also what gets shared as a picture, so Hindi names come out right.
class BillPaper extends StatelessWidget {
  const BillPaper(this.bill, {super.key});
  final Json bill;
  @override
  Widget build(BuildContext context) {
    final seller = bill['seller'] as Json, buyer = bill['buyer'] as Json;
    final small = textOf(context).bodySmall;
    final gst = bill['gst_bps'] as int, gstPaise = bill['gst_paise'] as int;
    final until = parseTime(bill['warranty_until']);
    final (stamp, color) = bill['void'] == true ? (tr('रद्द', 'CANCELLED'), MdColors.muted) : bill['refunded'] == true ? (tr('पैसे लौटाए', 'REFUNDED'), MdColors.muted) : bill['paid'] == true ? (tr('भुगतान हो गया', 'PAID'), MdColors.green) : (tr('बाकी', 'DUE'), MdColors.red);
    return Container(
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: MdColors.line)),
      clipBehavior: Clip.antiAlias,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(color: MdColors.greenDark, padding: const EdgeInsets.all(18), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${seller['garage'] ?? seller['name'] ?? ''}', style: textOf(context).titleLarge?.copyWith(color: Colors.white)),
            for (final line in [if (seller['garage'] != null) seller['name'], seller['address'], seller['phone'], if (seller['gstin'] != null) 'GSTIN ${seller['gstin']}'].nonNulls)
              Text('$line', style: small?.copyWith(color: Colors.white)),
          ])),
          const SizedBox(width: 12),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(tr('बिल', 'BILL'), style: textOf(context).titleMedium?.copyWith(color: MdColors.marigold)),
            Text('${bill['number']}', style: small?.copyWith(color: Colors.white)),
            Text(shortDate(parseTime(bill['issued_at'])!), style: small?.copyWith(color: Colors.white)),
          ]),
        ])),
        Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(tr('ग्राहक', 'Bill to'), style: small),
              Text('${buyer['name'] ?? tr('ग्राहक', 'Customer')}', style: textOf(context).titleMedium),
              if (buyer['gstin'] != null) Text('GSTIN ${buyer['gstin']}', style: small),
              if (bill['registration'] != null) Text(plate(bill['registration'] as String), style: textOf(context).bodyMedium),
            ])),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
              decoration: BoxDecoration(border: Border.all(color: color, width: 2), borderRadius: BorderRadius.circular(8)),
              child: Text(stamp, style: textOf(context).labelMedium?.copyWith(color: color, fontWeight: FontWeight.w700)),
            ),
          ]),
          const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Divider()),
          for (final i in (bill['items'] as List).cast<Json>())
            DetailRow('${billLine(i)}${i['quantity'] == 1 ? '' : ' × ${i['quantity']}'}', money((i['unit_paise'] as num) * (i['quantity'] as num))),
          if (bill['discount_paise'] != 0) DetailRow(tr('छूट', 'Discount'), money(-(bill['discount_paise'] as num))),
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Divider()),
          DetailRow(tr('कुल', 'Total'), money(bill['total_paise'] as num), strong: true),
          if (gst > 0) ...[
            const SizedBox(height: 4),
            Text(tr('इसमें GST ${gst ~/ 100}% शामिल है', 'Includes GST at ${gst ~/ 100}%'), style: small),
            DetailRow(tr('GST से पहले की रकम', 'Taxable value'), money((bill['total_paise'] as int) - gstPaise)),
            if (bill['igst'] == true) DetailRow('IGST', money(gstPaise))
            else ...[DetailRow('CGST', money(gstPaise ~/ 2)), DetailRow('SGST', money(gstPaise - gstPaise ~/ 2))],
          ],
          if ((bill['warranty_days'] as int) > 0) Padding(padding: const EdgeInsets.only(top: 12), child: Row(children: [
            const Icon(Icons.verified_rounded, size: 20, color: MdColors.green), const SizedBox(width: 8),
            Expanded(child: Text(until == null ? tr('${bill['warranty_days']} दिन की मरम्मत वारंटी', '${bill['warranty_days']}-day repair warranty') : tr('मरम्मत वारंटी ${shortDate(until)} तक', 'Repair warranty until ${shortDate(until)}'), style: textOf(context).bodyMedium)),
          ])),
          if (bill['note'] != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text('${bill['note']}', style: textOf(context).bodyMedium)),
          const SizedBox(height: 14),
          Row(children: [const Logo(size: 20, wordmark: false), const SizedBox(width: 8), Text(tr('MechanicDost से बना', 'Made with MechanicDost'), style: small)]),
        ])),
      ]),
    );
  }
}

/// One bill, ready to share as a picture with its link.
class BillScreen extends StatefulWidget {
  const BillScreen(this.bill, {super.key, this.bottom, this.children = const []});
  final Json bill;
  final Widget? bottom;
  final List<Widget> children;
  @override
  State<BillScreen> createState() => _BillScreenState();
}

class _BillScreenState extends State<BillScreen> {
  final _paper = GlobalKey();

  Future<void> _share() async {
    final boundary = _paper.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await boundary.toImage(pixelRatio: 3);
    final bytes = (await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
    image.dispose();
    await SharePlus.instance.share(ShareParams(
      text: billMessage(widget.bill), files: [XFile.fromData(bytes, mimeType: 'image/png')], fileNameOverrides: ['${widget.bill['number']}.png']));
  }

  @override
  Widget build(BuildContext context) => MdPage(
        title: tr('बिल ${widget.bill['number']}', 'Bill ${widget.bill['number']}'),
        bottom: widget.bottom,
        children: [
          RepaintBoundary(key: _paper, child: BillPaper(widget.bill)),
          const SizedBox(height: 14),
          ActionButton(outlined: true, icon: Icons.share_rounded, label: tr('बिल शेयर करें', 'Share the bill'), color: MdColors.green, action: _share),
          ...widget.children,
        ],
      );
}

/// The bill on the job page: the total, what was taken off, and a way to open it.
class BillCard extends StatelessWidget {
  const BillCard(this.bill, {super.key});
  final Json bill;
  @override
  Widget build(BuildContext context) => Panel(
        onTap: () => push<void>(context, BillScreen(bill)),
        child: Column(children: [
          for (final i in (bill['items'] as List).cast<Json>())
            DetailRow('${billLine(i)}${i['quantity'] == 1 ? '' : ' × ${i['quantity']}'}', money((i['unit_paise'] as num) * (i['quantity'] as num))),
          if (bill['discount_paise'] != 0) DetailRow(tr('छूट', 'Discount'), money(-(bill['discount_paise'] as num))),
          const Padding(padding: EdgeInsets.symmetric(vertical: 6), child: Divider()),
          DetailRow(tr('कुल', 'Total'), money(bill['total_paise'] as num), strong: true),
          const SizedBox(height: 6),
          Row(children: [
            if ((bill['warranty_days'] as int) > 0) Tag(tr('${bill['warranty_days']} दिन वारंटी', '${bill['warranty_days']}-day warranty'), icon: Icons.verified_rounded),
            const Spacer(),
            Text(tr('पूरा बिल देखें', 'Open the bill'), style: textOf(context).labelMedium?.copyWith(color: MdColors.green, fontWeight: FontWeight.w600)),
            const Icon(Icons.chevron_right_rounded, color: MdColors.green),
          ]),
        ]),
      );
}

/// A note from the office. Closing it hides it on this phone for good.
class Announcements extends StatefulWidget {
  const Announcements({super.key});
  @override
  State<Announcements> createState() => _AnnouncementsState();
}

class _AnnouncementsState extends State<Announcements> {
  List<Json> _notes = const [];
  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final all = (await session.api.get('/announcements') as List).cast<Json>();
      final closed = session.prefs.getStringList('closed_notes') ?? const [];
      if (mounted) setState(() => _notes = all.where((n) => !closed.contains(n['id'])).toList());
    } catch (_) {
      // Not important enough to interrupt anyone. It is asked for again next time.
    }
  }

  @override
  Widget build(BuildContext context) => _notes.isEmpty ? const SizedBox.shrink() : Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: Panel(color: MdColors.greenSoft, border: false, padding: const EdgeInsets.fromLTRB(16, 12, 4, 14), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Padding(padding: EdgeInsets.only(top: 6), child: Icon(Icons.campaign_rounded, color: MdColors.green, size: 26)), const SizedBox(width: 12),
          Expanded(child: Padding(padding: const EdgeInsets.only(top: 4), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(tr(_notes.first['title_hi'] as String, _notes.first['title_en'] as String), style: textOf(context).titleMedium),
            Text(tr(_notes.first['body_hi'] as String, _notes.first['body_en'] as String), style: textOf(context).bodyMedium),
          ]))),
          IconButton(tooltip: tr('बंद करें', 'Close'), icon: const Icon(Icons.close_rounded, size: 20), onPressed: () async {
            await session.prefs.setStringList('closed_notes', [...?session.prefs.getStringList('closed_notes'), _notes.first['id'] as String]);
            setState(() => _notes = _notes.sublist(1));
          }),
        ])),
      );
}

/// A row of small choices, such as days of warranty.
class Pills<T> extends StatelessWidget {
  const Pills({super.key, required this.options, required this.value, required this.onChanged});
  final List<(T, String)> options;
  final T value;
  final ValueChanged<T> onChanged;
  @override
  Widget build(BuildContext context) => Wrap(spacing: 8, runSpacing: 8, children: [
        for (final (v, label) in options) Choice(selected: v == value, onTap: () => onChanged(v), padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10), child: Text(label, style: textOf(context).bodyLarge?.copyWith(fontSize: 16))),
      ]);
}

/// A date on a form. Shows a calendar when tapped.
class DateField extends StatelessWidget {
  const DateField({super.key, required this.label, required this.value, required this.onChanged, required this.first, required this.last});
  final String label;
  final DateTime? value;
  final ValueChanged<DateTime> onChanged;
  final DateTime first, last;
  @override
  Widget build(BuildContext context) => Panel(padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12), onTap: () async {
        final now = DateTime.now();
        final start = value ?? (now.isBefore(first) ? first : now.isAfter(last) ? last : now);
        final picked = await showDatePicker(context: context, initialDate: start, firstDate: start.isBefore(first) ? start : first, lastDate: last);
        if (picked != null) onChanged(picked);
      }, child: Row(children: [
        const Icon(Icons.calendar_month_rounded, color: MdColors.green), const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: textOf(context).bodySmall),
          Text(value == null ? tr('तारीख चुनें', 'Choose a date') : fullDate(value!), style: textOf(context).titleMedium),
        ])),
        const Icon(Icons.chevron_right_rounded),
      ]));
}
