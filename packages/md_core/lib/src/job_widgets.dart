import 'package:material_ui/material_ui.dart';

import 'art.dart';
import 'chat.dart';
import 'format.dart';
import 'job.dart';
import 'media.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

class StatusTag extends StatelessWidget {
  const StatusTag(this.status, {super.key});
  final String status;
  @override
  Widget build(BuildContext context) => switch (status) {
        'no_supply' || 'tow_required' => Tag.danger(statusName(status)),
        'estimate_sent' || 'work_done' || 'completed' || 'matching' => Tag.warn(statusName(status)),
        'cancelled' => Tag.quiet(statusName(status)),
        _ => Tag(statusName(status)),
      };
}

/// One line in a list of jobs.
class JobTile extends StatelessWidget {
  const JobTile(this.job, {super.key, required this.onTap, this.showDriver = false});
  final Json job;
  final VoidCallback onTap;
  final bool showDriver;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Panel(onTap: onTap, padding: const EdgeInsets.all(14), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          FaultArt(job['fault'] as String, size: 50),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(plate(job['registration'] as String?), style: textOf(context).titleMedium)),
              if (job['total_paise'] != null) Text(money(job['total_paise'] as num), style: textOf(context).titleMedium),
            ]),
            Text([faultName(job['fault'] as String), if (showDriver && job['driver_name'] != null) job['driver_name'], dateTime(parseTime(job['created_at'])!)].join(' · '), style: textOf(context).bodySmall),
            const SizedBox(height: 7),
            StatusTag(job['status'] as String),
          ])),
        ])),
      );
}

class EstimateCard extends StatelessWidget {
  const EstimateCard(this.estimate, {super.key});
  final Json estimate;
  @override
  Widget build(BuildContext context) => Panel(child: Column(children: [
        DetailRow(tr('मज़दूरी', 'Labour'), money(estimate['labour_paise'] as num)),
        for (final p in (estimate['parts'] as List).cast<Json>())
          DetailRow('${p['name']}${p['quantity'] == 1 ? '' : ' × ${p['quantity']}'}', money((p['unit_paise'] as num) * (p['quantity'] as num))),
        DetailRow(tr('आने का खर्च', 'Visit fee'), money(estimate['visit_paise'] as num)),
        if (estimate['night_paise'] != 0) DetailRow(tr('रात का खर्च', 'Night fee'), money(estimate['night_paise'] as num)),
        const Padding(padding: EdgeInsets.symmetric(vertical: 6), child: Divider()),
        DetailRow(tr('कुल', 'Total'), money(estimate['total_paise'] as num), strong: true),
        if (estimate['note'] != null) Align(alignment: Alignment.centerLeft, child: Text(estimate['note'] as String, style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted))),
      ]));
}

/// Pictures and voice notes of the given kinds.
class MediaStrip extends StatelessWidget {
  const MediaStrip({super.key, required this.items, this.trailing});
  final List<Json> items;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Wrap(spacing: 10, runSpacing: 10, crossAxisAlignment: WrapCrossAlignment.center, children: [
        for (final m in items) (m['content_type'] as String).startsWith('image') ? ServerImage(m['id'] as String) : VoicePlayer(m['id'] as String),
        ?trailing,
      ]);
}

/// Call and message buttons for the other person on the job.
class ContactButtons extends StatelessWidget {
  const ContactButtons({super.key, required this.job, required this.name});
  final Job job;
  final String name;
  @override
  Widget build(BuildContext context) => Row(children: [
        Expanded(child: ActionButton(outlined: true, icon: Icons.call_rounded, label: tr('कॉल', 'Call'), color: MdColors.green, action: () async {
          final result = await session.api.post('/jobs/${job.id}/call') as Json;
          if (result['masked'] == true) {
            if (context.mounted) showMessage(context, tr('कॉल आ रही है। फोन उठाएं।', 'We are calling you now. Please pick up.'));
          } else {
            await dial(result['phone'] as String);
          }
        })),
        const SizedBox(width: 10),
        Expanded(child: ActionButton(outlined: true, icon: Icons.chat_rounded, label: tr('संदेश', 'Message'), color: MdColors.green, action: () async => push<void>(context, ChatScreen(jobId: job.id, title: name)))),
      ]);
}

/// Score out of five, an optional detail list, and a comment.
class RatingScreen extends StatefulWidget {
  const RatingScreen({super.key, required this.jobId, required this.title, required this.details});
  final String jobId, title;
  final Map<String, String> details;
  @override
  State<RatingScreen> createState() => _RatingScreenState();
}

class _RatingScreenState extends State<RatingScreen> {
  int _score = 0;
  final _details = <String, int>{};
  final _comment = TextEditingController();
  String? _voiceId;
  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MdPage(
        title: tr('रेटिंग दें', 'Rate'),
        bottom: ActionButton(label: tr('भेजें', 'Submit'), action: _score == 0 ? null : () async {
          await session.api.post('/jobs/${widget.jobId}/rate', {'score': _score, 'details': _details, 'voiceId': ?_voiceId, if (_comment.text.trim().isNotEmpty) 'comment': _comment.text.trim()});
          if (context.mounted) Navigator.pop(context, true);
        }),
        children: [
          const SizedBox(height: 8),
          Text(widget.title, style: textOf(context).titleLarge, textAlign: TextAlign.center),
          Stars(value: _score, onChanged: (v) => setState(() => _score = v), size: 48),
          if (_score > 0) Panel(child: Column(children: [
            for (final MapEntry(:key, :value) in widget.details.entries)
              Row(children: [Expanded(child: Text(value, style: textOf(context).bodyMedium)), Stars(label: value, value: _details[key] ?? 0, size: 24, onChanged: (v) => setState(() => _details[key] = v))]),
          ])),
          const SizedBox(height: 16),
          TextField(controller: _comment, minLines: 2, maxLines: 5, maxLength: 1000, decoration: InputDecoration(hintText: tr('कुछ कहना है? (वैकल्पिक)', 'Anything to add? (optional)'), counterText: '')),
          const SizedBox(height: 12),
          if (_voiceId != null) VoicePlayer(_voiceId!) else VoiceRecorder(onRecorded: (f) async {
            final id = await session.api.upload(f.bytes, f.type, 'voice_note', jobId: widget.jobId);
            if (mounted) setState(() => _voiceId = id);
          }),
        ],
      );
}

class DisputeScreen extends StatefulWidget {
  const DisputeScreen({super.key, required this.job});
  final Job job;
  @override
  State<DisputeScreen> createState() => _DisputeScreenState();
}

class _DisputeScreenState extends State<DisputeScreen> {
  String? _kind;
  final _text = TextEditingController();
  final _photos = <String>[];
  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MdPage(
        title: tr('शिकायत करें', 'Report a problem'),
        bottom: ActionButton(label: tr('शिकायत भेजें', 'Send report'), action: _kind == null || _text.text.trim().isEmpty ? null : () async {
          await session.api.post('/jobs/${widget.job.id}/dispute', {'kind': _kind, 'description': _text.text.trim()});
          if (context.mounted) Navigator.pop(context, true);
        }),
        children: [
          Text(tr('क्या हुआ?', 'What happened?'), style: textOf(context).titleLarge),
          const SizedBox(height: 12),
          for (final (kind, label, icon) in [
            if (session.app == 'driver') ('same_fault', tr('वही खराबी फिर आ गई', 'The same fault came back'), Icons.replay_rounded),
            if (session.app == 'driver') ('wrong_bill', tr('बिल गलत है', 'The bill is wrong'), Icons.receipt_long_rounded),
            if (session.app == 'mechanic') ('payment', tr('पैसे नहीं मिले', 'I was not paid'), Icons.currency_rupee_rounded),
            ('behaviour', tr('व्यवहार ठीक नहीं था', 'Bad behaviour'), Icons.person_off_rounded),
            ('other', tr('कुछ और', 'Something else'), Icons.more_horiz_rounded),
          ])
            Padding(padding: const EdgeInsets.only(bottom: 10), child: Choice(selected: _kind == kind, onTap: () => setState(() => _kind = kind), child: Row(children: [
              Icon(icon, color: MdColors.green), const SizedBox(width: 12), Expanded(child: Text(label, style: textOf(context).bodyLarge)),
            ]))),
          const SizedBox(height: 8),
          TextField(controller: _text, minLines: 3, maxLines: 8, maxLength: 2000, onChanged: (_) => setState(() {}), decoration: InputDecoration(hintText: tr('थोड़ा और बताएं', 'Tell us a little more'), counterText: '')),
          const SizedBox(height: 14),
          Wrap(spacing: 10, runSpacing: 10, children: [
            for (final id in _photos) ServerImage(id),
            PhotoAdder(label: tr('फोटो', 'Photo'), onPicked: (f) async {
              final id = await session.api.upload(f.bytes, f.type, 'evidence', jobId: widget.job.id);
              if (mounted) setState(() => _photos.add(id));
            }),
          ]),
        ],
      );
}
