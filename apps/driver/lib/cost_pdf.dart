import 'package:flutter/services.dart';
import 'package:md_core/md_core.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:share_plus/share_plus.dart';

/// The monthly report for accounts. Always in English: the PDF library cannot join Hindi letters correctly.
Future<void> shareCostPdf(String month, String company, List<Json> rows, num total, num hours) async {
  pw.Font font(ByteData data) => pw.Font.ttf(data);
  final regular = font(await rootBundle.load('packages/md_core/fonts/Hind-Regular.ttf'));
  final bold = font(await rootBundle.load('packages/md_core/fonts/Hind-Bold.ttf'));
  final doc = pw.Document(theme: pw.ThemeData.withFont(base: regular, bold: bold));
  doc.addPage(pw.MultiPage(pageFormat: PdfPageFormat.a4, build: (_) => [
    pw.Text('Truck repair costs, $month', style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
    pw.Text(company), pw.SizedBox(height: 16),
    pw.TableHelper.fromTextArray(
      headers: ['Truck', 'Jobs', 'Hours stopped', 'Spent'],
      data: [for (final r in rows) [plate(r['registration'] as String), '${r['jobs']}', '${r['downtime_hours']}', money(r['spend_paise'] as num)], ['Total', '', hours.toStringAsFixed(1), money(total)]],
      headerStyle: pw.TextStyle(fontWeight: pw.FontWeight.bold), cellAlignments: {1: pw.Alignment.centerRight, 2: pw.Alignment.centerRight, 3: pw.Alignment.centerRight},
    ),
  ]));
  await SharePlus.instance.share(ShareParams(files: [XFile.fromData(await doc.save(), mimeType: 'application/pdf')], fileNameOverrides: ['mechanicdost-$month.pdf']));
}
