import 'package:material_ui/material_ui.dart';

import 'format.dart';
import 'media.dart';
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

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send({String? body, String? mediaId}) async {
    try {
      await session.api.post('/jobs/${widget.jobId}/messages', {'body': ?body, 'mediaId': ?mediaId});
      if (!mounted) return;
      if (body != null && _text.text.trim() == body) _text.clear();
      setState(() => _version++);
    } catch (error) {
      if (mounted) showMessage(context, errorText(error));
    }
  }

  @override
  Widget build(BuildContext context) {
    final quick = session.app == 'mechanic'
        ? [tr('मैं निकल गया हूं', 'I have started'), tr('10 मिनट में पहुंचूंगा', 'Reaching in 10 min'), tr('ट्रक की फोटो भेजें', 'Send a photo of the truck')]
        : [tr('आप कहां हैं?', 'Where are you?'), tr('ट्रक साइड में खड़ा है', 'Truck is on the side'), tr('जल्दी आइए', 'Please hurry')];
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: Loader<List<dynamic>>(
        key: ValueKey(_version),
        load: () async => await session.api.get('/jobs/${widget.jobId}/messages') as List<dynamic>,
        every: const Duration(seconds: 4),
        builder: (context, messages, _) => messages.isEmpty
            ? Empty(icon: Icons.chat_bubble_outline_rounded, title: tr('यहां बात करें', 'Talk here'), text: tr('लिखें या बोलकर संदेश भेजें।', 'Type or send a voice message.'))
            : ListView.builder(
                reverse: true, padding: const EdgeInsets.all(16), itemCount: messages.length,
                itemBuilder: (context, i) {
                  final m = messages[messages.length - 1 - i] as Json;
                  final mine = m['sender_id'] == session.me?['id'];
                  return Align(
                    alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
                    child: Container(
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
                    ),
                  );
                },
              ),
      ),
      bottomNavigationBar: BottomBar(child: Column(mainAxisSize: MainAxisSize.min, children: [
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
