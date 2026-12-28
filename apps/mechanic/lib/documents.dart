import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

String documentName(String kind) => switch (kind) {
      'pan' => tr('पैन कार्ड', 'PAN card'),
      'driving_licence' => tr('ड्राइविंग लाइसेंस', 'Driving licence'),
      'voter_id' => tr('वोटर कार्ड', 'Voter ID'),
      'address_proof' => tr('पते का सबूत', 'Address proof'),
      _ => tr('किसी जानकार का पत्र', 'Reference letter'),
    };

/// ID documents, their status, and exactly which checks are complete.
class DocumentsScreen extends StatelessWidget {
  const DocumentsScreen({super.key});
  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/mechanic/profile') as Json,
        builder: (context, profile, reload) {
          final docs = (profile['documents'] as List).cast<Json>();
          // The newest upload of a kind is the one that counts.
          Json? latest(String kind) => docs.where((d) => d['kind'] == kind).firstOrNull;
          Widget check(bool done, String title, String text) => Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(done ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, color: done ? MdColors.green : MdColors.muted), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: textOf(context).titleMedium), Text(text, style: textOf(context).bodySmall)])),
          ]));
          Widget row(String kind) {
            final d = latest(kind);
            final status = d?['status'] as String?;
            return Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Icon(Icons.badge_outlined, color: MdColors.green), const SizedBox(width: 12),
                Expanded(child: Text(documentName(kind), style: textOf(context).titleMedium)),
                if (status == 'approved') Tag(tr('मंज़ूर', 'Approved'), icon: Icons.check_rounded)
                else if (status == 'pending') Tag.warn(tr('जांच में', 'Checking'))
                else if (status == 'refused') Tag.danger(tr('नामंज़ूर', 'Refused')),
              ]),
              if (status == 'refused' && d!['refusal_reason'] != null) Padding(padding: const EdgeInsets.only(top: 10), child: Notice(d['refusal_reason'] as String, danger: true)),
              if (status != 'approved' && status != 'pending') Padding(padding: const EdgeInsets.only(top: 12), child: ActionButton(outlined: true, icon: Icons.photo_camera_rounded, label: status == null ? tr('फोटो डालें', 'Add photo') : tr('नई फोटो डालें', 'Add a new photo'), action: () async {
                final file = await takePhoto(context);
                if (file == null) return;
                final id = await session.api.upload(file.bytes, file.type, 'kyc');
                await session.api.post('/mechanic/documents', {'kind': kind, 'mediaId': id});
                await reload();
              })),
            ])));
          }
          bool approved(String kind) => latest(kind)?['status'] == 'approved';
          return MdPage(title: tr('पहचान और जांच', 'ID and checks'), onRefresh: reload, children: [
            Panel(child: Column(children: [
              check(approved('pan') || approved('driving_licence') || approved('voter_id'), tr('फोटो पहचान पत्र', 'Photo ID'), tr('नीचे में से कोई एक', 'Any one from the list below')),
              check(approved('address_proof'), tr('पते का सबूत', 'Address proof'), tr('बिजली बिल, राशन कार्ड या किराया पत्र', 'Electricity bill, ration card or rent agreement')),
              check(profile['skill_checked'] == true, tr('हुनर की जांच', 'Skills check'), tr('हमारी टीम गैराज पर आकर करती है', 'Our team does this at your garage')),
            ])),
            Heading(tr('फोटो पहचान पत्र (कोई एक)', 'Photo ID (any one)')),
            for (final k in const ['pan', 'driving_licence', 'voter_id']) row(k),
            Heading(tr('पते का सबूत', 'Address proof')),
            row('address_proof'),
            Heading(tr('वैकल्पिक', 'Optional')),
            row('reference'),
            Notice(tr('आधार मत भेजें। ये फोटो सिर्फ जांच करने वाली टीम देखती है।', 'Do not send Aadhaar. Only our verification team can see these photos.'), icon: Icons.lock_rounded),
          ]);
        },
      );
}
