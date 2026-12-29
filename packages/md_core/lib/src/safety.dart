import 'package:material_ui/material_ui.dart';

import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

/// The name of someone on a job, or what they are when they have not given one.
String personName(Json person) => person['name'] as String? ?? switch (person['role']) {
      'mechanic' => tr('मैकेनिक', 'Mechanic'),
      'owner' => tr('ट्रक मालिक', 'Truck owner'),
      _ => tr('ड्राइवर', 'Driver'),
    };

/// Tells our team about a person on a job, or about one of their messages.
class ReportScreen extends StatefulWidget {
  const ReportScreen({super.key, required this.jobId, required this.person, this.message});
  final String jobId;
  final Json person;
  final Json? message;
  @override
  State<ReportScreen> createState() => _ReportScreenState();
}

class _ReportScreenState extends State<ReportScreen> {
  final _note = TextEditingController();
  String? _reason;
  late bool _block = widget.person['blocked'] != true;
  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final name = personName(widget.person), message = widget.message;
    return MdPage(
      title: message == null ? tr('रिपोर्ट करें', 'Report this user') : tr('संदेश की रिपोर्ट', 'Report this message'),
      bottom: ActionButton(label: tr('रिपोर्ट भेजें', 'Send report'), action: _reason == null ? null : () async {
        await session.api.post('/jobs/${widget.jobId}/report', {
          'userId': widget.person['id'], 'reason': _reason, 'messageId': ?message?['id'], if (_note.text.trim().isNotEmpty) 'note': _note.text.trim(),
        });
        if (_block) await session.api.post('/jobs/${widget.jobId}/block', {'userId': widget.person['id']});
        if (!context.mounted) return;
        showMessage(context, tr('धन्यवाद। हमारी टीम इसे देखेगी।', 'Thank you. Our team will look into it.'));
        Navigator.pop(context, true);
      }),
      children: [
        Notice(message?['body'] != null ? '$name: "${message!['body']}"' : message != null ? tr('$name का आवाज़ वाला संदेश', 'A voice message from $name') : name, icon: Icons.flag_rounded),
        Heading(tr('क्या गलत हुआ?', 'What is wrong?')),
        for (final (key, label) in [
          ('abuse', tr('गाली या बदतमीज़ी', 'Abusive or insulting')),
          ('threat', tr('धमकी', 'A threat')),
          ('sexual', tr('अश्लील बातें', 'Sexual content')),
          ('fraud', tr('धोखाधड़ी', 'Fraud or cheating')),
          ('spam', tr('फालतू या प्रचार के संदेश', 'Spam or advertising')),
          ('other', tr('कुछ और', 'Something else')),
        ]) Padding(padding: const EdgeInsets.only(bottom: 10), child: Choice(selected: _reason == key, onTap: () => setState(() => _reason = key), child: Row(children: [
          Expanded(child: Text(label, style: textOf(context).bodyLarge)),
          if (_reason == key) const Icon(Icons.check_circle_rounded, color: MdColors.green),
        ]))),
        const SizedBox(height: 6),
        TextField(controller: _note, minLines: 2, maxLines: 5, maxLength: 1000, decoration: InputDecoration(hintText: tr('और बताना है? (वैकल्पिक)', 'Anything to add? (optional)'), counterText: '')),
        if (widget.person['blocked'] != true) ...[
          const SizedBox(height: 12),
          YesNo(icon: Icons.block_rounded, question: tr('ब्लॉक भी करें?', 'Block them too?'), value: _block, onChanged: (v) => setState(() => _block = v)),
          Padding(padding: const EdgeInsets.fromLTRB(4, 8, 4, 0), child: Text(tr('संदेश बंद होंगे और नया काम साथ नहीं मिलेगा। चालू काम और कॉल चलती रहेगी।', 'Stops messages and new jobs together. An open job and its calls go on.'), style: textOf(context).bodySmall)),
        ],
        const SizedBox(height: 14),
        Text(tr('खतरा हो तो पहले 112 पर कॉल करें। जिसकी रिपोर्ट करते हैं, उसे आपका नाम नहीं बताया जाता।', 'In danger, call 112 first. We do not tell the person who reported them.'), style: textOf(context).bodySmall),
      ],
    );
  }
}

/// Everyone this person has blocked, with a way back.
class BlockedPeopleScreen extends StatelessWidget {
  const BlockedPeopleScreen({super.key});
  @override
  Widget build(BuildContext context) => Loader<List<dynamic>>(
        load: () async => await session.api.get('/me/blocks') as List<dynamic>,
        builder: (context, people, reload) => MdPage(title: tr('ब्लॉक किए हुए लोग', 'Blocked people'), onRefresh: reload, children: [
          if (people.isEmpty) Empty(icon: Icons.block_rounded, title: tr('कोई ब्लॉक नहीं है', 'Nobody is blocked'), text: tr('किसी को ब्लॉक करने के लिए उस काम के संदेश खोलें और ऊपर ⋮ दबाएं।', 'To block someone, open the messages of that job and tap ⋮ at the top.'))
          else ...[
            Notice(tr('इनके साथ नया काम नहीं मिलता और संदेश बंद रहते हैं।', 'You get no new jobs with these people, and messages stay off.')),
            const SizedBox(height: 14),
          ],
          for (final p in people.cast<Json>()) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(child: Row(children: [
            Expanded(child: Text(p['name'] as String? ?? tr('बिना नाम', 'No name'), style: textOf(context).titleMedium)),
            TextButton(child: Text(tr('ब्लॉक हटाएं', 'Unblock')), onPressed: () async {
              try {
                await session.api.delete('/me/blocks/${p['id']}');
                await reload();
              } catch (error) {
                if (context.mounted) showMessage(context, errorText(error));
              }
            }),
          ]))),
        ]),
      );
}
