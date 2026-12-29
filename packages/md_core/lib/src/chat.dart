import 'package:material_ui/material_ui.dart';

import 'format.dart';
import 'job_widgets.dart';
import 'media.dart';
import 'safety.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

/// Text and voice messages between the people on one job.
class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.jobId, required this.title});
  final String jobId, title;
  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _text = TextEditingController();
  var _version = 0;
  Json? _chat;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _refresh() => setState(() => _version++);

  Future<Json> _load() async {
    final chat = await session.api.get('/jobs/${widget.jobId}/chat') as Json;
    if (mounted) setState(() => _chat = chat);
    return chat;
  }

  Future<void> _block(Json person) async {
    final open = _chat?['finished'] != true;
    if (!await confirm(context, tr('${personName(person)} को ब्लॉक करें?', 'Block ${personName(person)}?'), [
      tr('आप दोनों के संदेश बंद हो जाएंगे और आगे कोई नया काम साथ नहीं मिलेगा।', 'Messages between you stop, and you are never matched for a new job.'),
      if (open) tr('यह काम चलता रहेगा और कॉल चालू रहेगी। हमारी टीम को खबर मिल जाएगी।', 'This job goes on and calls keep working. Our team is told.'),
    ].join(' '), tr('ब्लॉक करें', 'Block'), danger: true)) {
      return;
    }
    await _run(() => session.api.post('/jobs/${widget.jobId}/block', {'userId': person['id']}), tr('ब्लॉक कर दिया।', 'Blocked.'));
  }

  Future<void> _unblock(Json person) => _run(() => session.api.delete('/me/blocks/${person['id']}'), tr('ब्लॉक हटा दिया।', 'Unblocked.'));

  Future<void> _run(Future<dynamic> Function() change, String done) async {
    try {
      await change();
      if (!mounted) return;
      showMessage(context, done);
      _refresh();
    } catch (error) {
      if (mounted) showMessage(context, errorText(error));
    }
  }

  Future<void> _report(Json person, [Json? message]) async {
    final sent = await push<bool>(context, ReportScreen(jobId: widget.jobId, person: person, message: message));
    if (sent == true && mounted) _refresh();
  }

  Widget _menu(List<Json> people) {
    // With one other person, as in almost every chat, the menu needs no names.
    String who(Json p, String one, String named) => people.length == 1 ? one : named;
    return PopupMenuButton<VoidCallback>(
      tooltip: tr('ब्लॉक या रिपोर्ट', 'Block or report'), icon: const Icon(Icons.more_vert_rounded), onSelected: (run) => run(),
      itemBuilder: (_) => [
        for (final p in people) ...[
          PopupMenuItem(value: () => p['blocked'] == true ? _unblock(p) : _block(p), child: Text(p['blocked'] == true
              ? who(p, tr('ब्लॉक हटाएं', 'Unblock this user'), tr('${personName(p)} का ब्लॉक हटाएं', 'Unblock ${personName(p)}'))
              : who(p, tr('ब्लॉक करें', 'Block this user'), tr('${personName(p)} को ब्लॉक करें', 'Block ${personName(p)}')))),
          PopupMenuItem(value: () => _report(p), child: Text(who(p, tr('रिपोर्ट करें', 'Report this user'), tr('${personName(p)} की रिपोर्ट करें', 'Report ${personName(p)}')))),
        ],
      ],
    );
  }

  /// Shown instead of the text box when nobody is left to read a message, so nobody waits for an answer.
  Widget _closed(List<Json> people) {
    final mine = people.where((p) => p['blocked'] == true).toList(), open = _chat?['finished'] != true;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Notice([
        mine.isNotEmpty ? tr('आपने ${personName(mine.first)} को ब्लॉक किया है।', 'You blocked ${personName(mine.first)}.') : tr('यहां संदेश बंद हैं।', 'Messages are closed here.'),
        if (open) tr('काम चालू है। ज़रूरी बात कॉल पर करें।', 'The job goes on. Call if you need to talk.'),
      ].join(' '), icon: Icons.block_rounded),
      if (open) ...[const SizedBox(height: 10), CallButton(jobId: widget.jobId)],
      if (session.helpline.isNotEmpty) TextButton.icon(onPressed: () => dial(session.helpline), icon: const Icon(Icons.support_agent_rounded), label: Text(tr('हेल्पलाइन ${session.helpline}', 'Helpline ${session.helpline}'))),
      if (mine.isNotEmpty) TextButton(onPressed: () => _unblock(mine.first), child: Text(tr('ब्लॉक हटाएं', 'Unblock'))),
    ]);
  }

  Future<void> _send({String? body, String? mediaId}) async {
    try {
      await session.api.post('/jobs/${widget.jobId}/messages', {'body': ?body, 'mediaId': ?mediaId});
      if (!mounted) return;
      if (body != null && _text.text.trim() == body) _text.clear();
      _refresh();
    } catch (error) {
      if (mounted) showMessage(context, errorText(error));
    }
  }

  @override
  Widget build(BuildContext context) {
    final quick = session.app == 'mechanic'
        ? [tr('मैं निकल गया हूं', 'I have started'), tr('10 मिनट में पहुंचूंगा', 'Reaching in 10 min'), tr('ट्रक की फोटो भेजें', 'Send a photo of the truck')]
        : [tr('आप कहां हैं?', 'Where are you?'), tr('ट्रक साइड में खड़ा है', 'Truck is on the side'), tr('जल्दी आइए', 'Please hurry')];
    final people = ((_chat?['people'] ?? const []) as List).cast<Json>();
    return Scaffold(
      appBar: AppBar(title: Text(widget.title), actions: [if (people.isNotEmpty) _menu(people)]),
      body: Loader<Json>(
        key: ValueKey(_version),
        load: _load,
        every: const Duration(seconds: 4),
        builder: (context, chat, _) {
          final messages = chat['messages'] as List;
          return messages.isEmpty
            ? Empty(icon: Icons.chat_bubble_outline_rounded, title: tr('यहां बात करें', 'Talk here'), text: tr('लिखें या बोलकर संदेश भेजें।', 'Type or send a voice message.'))
            : ListView.builder(
                reverse: true, padding: const EdgeInsets.all(16), itemCount: messages.length,
                itemBuilder: (context, i) {
                  final m = messages[messages.length - 1 - i] as Json;
                  final mine = m['sender_id'] == session.me?['id'];
                  final sender = people.where((p) => p['id'] == m['sender_id']).firstOrNull;
                  return Row(mainAxisAlignment: mine ? MainAxisAlignment.end : MainAxisAlignment.start, crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Flexible(child: Container(
                      margin: const EdgeInsets.only(bottom: 10), padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                      constraints: const BoxConstraints(maxWidth: 300),
                      decoration: BoxDecoration(
                        color: mine ? MdColors.green : MdColors.surface, border: mine ? null : Border.all(color: MdColors.line),
                        borderRadius: BorderRadius.circular(16).copyWith(bottomRight: mine ? const Radius.circular(4) : null, bottomLeft: mine ? null : const Radius.circular(4)),
                      ),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        if (m['body'] != null) Text(m['body'] as String, style: textOf(context).bodyLarge?.copyWith(fontSize: 16, color: mine ? Colors.white : null)),
                        if (m['media_id'] != null)
                          (m['content_type'] as String).startsWith('audio') ? VoicePlayer(m['media_id'] as String, color: mine ? Colors.white : MdColors.green) : ServerImage(m['media_id'] as String, size: 180),
                        Text(clock(parseTime(m['created_at'])!), style: textOf(context).bodySmall?.copyWith(fontSize: 12, color: mine ? Colors.white70 : null)),
                      ]),
                    )),
                    if (sender != null) IconButton(tooltip: tr('यह संदेश रिपोर्ट करें', 'Report this message'), icon: const Icon(Icons.outlined_flag_rounded, size: 20, color: MdColors.muted), onPressed: () => _report(sender, m)),
                  ]);
                },
              );
        },
      ),
      bottomNavigationBar: BottomBar(child: _chat?['can_write'] == false ? _closed(people) : Column(mainAxisSize: MainAxisSize.min, children: [
        SizedBox(height: 40, child: ListView.separated(
          scrollDirection: Axis.horizontal, itemCount: quick.length, separatorBuilder: (_, _) => const SizedBox(width: 8),
          itemBuilder: (_, i) => ActionChip(label: Text(quick[i]), onPressed: () => _send(body: quick[i]), backgroundColor: MdColors.greenSoft, side: BorderSide.none,
              labelStyle: textOf(context).labelMedium?.copyWith(color: MdColors.greenDark)),
        )),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: TextField(controller: _text, minLines: 1, maxLines: 3, maxLength: 1000, decoration: InputDecoration(hintText: tr('संदेश लिखें', 'Write a message'), counterText: ''),
              onSubmitted: (v) { if (v.trim().isNotEmpty) _send(body: v.trim()); })),
          const SizedBox(width: 8),
          VoiceRecorder(compact: true, onRecorded: (f) async => _send(mediaId: await session.api.upload(f.bytes, f.type, 'voice_note', jobId: widget.jobId))),
          const SizedBox(width: 4),
          IconButton.filled(tooltip: tr('भेजें', 'Send'), iconSize: 24, padding: const EdgeInsets.all(14), icon: const Icon(Icons.send_rounded),
              onPressed: () { final v = _text.text.trim(); if (v.isNotEmpty) _send(body: v); }),
        ]),
      ])),
    );
  }
}
