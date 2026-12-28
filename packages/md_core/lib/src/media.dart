import 'dart:async';
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import 'api.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

typedef PickedFile = ({Uint8List bytes, String type});

Future<PickedFile?> takePhoto(BuildContext context) async {
  final source = kIsWeb ? ImageSource.gallery : await showModalBottomSheet<ImageSource>(
    context: context,
    builder: (context) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [
      ListTile(leading: const Icon(Icons.photo_camera_rounded), title: Text(tr('कैमरा', 'Camera')), onTap: () => Navigator.pop(context, ImageSource.camera)),
      ListTile(leading: const Icon(Icons.photo_library_rounded), title: Text(tr('गैलरी', 'Gallery')), onTap: () => Navigator.pop(context, ImageSource.gallery)),
      const SizedBox(height: 12),
    ])),
  );
  if (source == null) return null;
  // Small enough to send on 2G, large enough to read a bill.
  final file = await ImagePicker().pickImage(source: source, maxWidth: 1600, maxHeight: 1600, imageQuality: 70);
  if (file == null) return null;
  final bytes = await file.readAsBytes();
  final png = bytes.length > 3 && bytes[0] == 0x89 && bytes[1] == 0x50;
  final webp = bytes.length > 12 && bytes[8] == 0x57 && bytes[9] == 0x45;
  return (bytes: bytes, type: png ? 'image/png' : webp ? 'image/webp' : 'image/jpeg');
}

/// A server picture that needs the person's sign-in.
class ServerImage extends StatelessWidget {
  const ServerImage(this.mediaId, {super.key, this.size = 84, this.radius = 12, this.zoom = true});
  final String mediaId;
  final double size, radius;
  final bool zoom;
  @override
  Widget build(BuildContext context) {
    Widget image(BoxFit fit) => Image.network(session.api.mediaUrl(mediaId), headers: session.api.authHeaders, fit: fit,
        webHtmlElementStrategy: WebHtmlElementStrategy.never,
        errorBuilder: (_, _, _) => const ColoredBox(color: MdColors.line, child: Center(child: Icon(Icons.broken_image_outlined, color: MdColors.muted))));
    return GestureDetector(
      onTap: zoom ? () => showDialog<void>(context: context, builder: (context) => Dialog(insetPadding: const EdgeInsets.all(12), child: InteractiveViewer(child: image(BoxFit.contain)))) : null,
      child: ClipRRect(borderRadius: BorderRadius.circular(radius), child: SizedBox.square(dimension: size, child: image(BoxFit.cover))),
    );
  }
}

class PhotoAdder extends StatelessWidget {
  const PhotoAdder({super.key, required this.label, required this.onPicked, this.size = 84});
  final String label;
  final Future<void> Function(PickedFile file) onPicked;
  final double size;
  @override
  Widget build(BuildContext context) => _BusyTile(
        size: size, icon: Icons.add_a_photo_outlined, label: label,
        action: () async {
          final file = await takePhoto(context);
          if (file != null) await onPicked(file);
        },
      );
}

class _BusyTile extends StatefulWidget {
  const _BusyTile({required this.size, required this.icon, required this.label, required this.action});
  final double size;
  final IconData icon;
  final String label;
  final Future<void> Function() action;
  @override
  State<_BusyTile> createState() => _BusyTileState();
}

class _BusyTileState extends State<_BusyTile> {
  bool _busy = false;
  @override
  Widget build(BuildContext context) => SizedBox.square(
        dimension: widget.size,
        child: Material(
          color: MdColors.greenSoft, borderRadius: BorderRadius.circular(12), clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: _busy ? null : () async {
              setState(() => _busy = true);
              try {
                await widget.action();
              } catch (error) {
                if (context.mounted) showMessage(context, errorText(error));
              } finally {
                if (mounted) setState(() => _busy = false);
              }
            },
            child: _busy ? const Center(child: SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 3)))
                : Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(widget.icon, color: MdColors.green, size: 26),
                    const SizedBox(height: 4),
                    Text(widget.label, maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: textOf(context).labelMedium?.copyWith(color: MdColors.greenDark, fontSize: 13, height: 1.15)),
                  ]),
          ),
        ),
      );
}

/// Tap to record, tap again to finish. Notes stop by themselves after a minute.
class VoiceRecorder extends StatefulWidget {
  const VoiceRecorder({super.key, required this.onRecorded, this.compact = false});
  final Future<void> Function(PickedFile file) onRecorded;
  final bool compact;
  @override
  State<VoiceRecorder> createState() => _VoiceRecorderState();
}

class _VoiceRecorderState extends State<VoiceRecorder> {
  final _recorder = AudioRecorder();
  final _chunks = BytesBuilder();
  Timer? _timer;
  int _seconds = 0;
  bool _recording = false, _saving = false;

  @override
  void dispose() {
    _timer?.cancel();
    _recorder.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    if (_recording) return _finish();
    if (!await _recorder.hasPermission()) {
      if (mounted) showMessage(context, tr('बोलकर बताने के लिए माइक की अनुमति दें।', 'Allow the microphone to record a voice note.'));
      return;
    }
    final path = kIsWeb ? '' : '${(await getTemporaryDirectory()).path}/note.m4a';
    await _recorder.start(const RecordConfig(encoder: kIsWeb ? AudioEncoder.opus : AudioEncoder.aacLc, bitRate: 32000, sampleRate: 16000, numChannels: 1), path: path);
    _chunks.clear();
    setState(() { _recording = true; _seconds = 0; });
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      setState(() => _seconds++);
      if (_seconds >= 60) _finish();
    });
  }

  Future<void> _finish() async {
    _timer?.cancel();
    final path = await _recorder.stop();
    if (!mounted) return;
    setState(() { _recording = false; _saving = path != null; });
    if (path == null) return;
    try {
      final bytes = kIsWeb ? await http.readBytes(Uri.parse(path)) : await XFile(path).readAsBytes();
      await widget.onRecorded((bytes: bytes, type: kIsWeb ? 'audio/ogg' : 'audio/mp4'));
    } catch (error) {
      if (mounted) showMessage(context, errorText(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final label = _recording ? tr('रोकें  0:${'$_seconds'.padLeft(2, '0')}', 'Stop  0:${'$_seconds'.padLeft(2, '0')}') : tr('बोलकर बताएं', 'Record a voice note');
    if (widget.compact) {
      return IconButton.filledTonal(tooltip: label, onPressed: _saving ? null : _toggle, iconSize: 26, padding: const EdgeInsets.all(13),
          style: IconButton.styleFrom(backgroundColor: _recording ? MdColors.red : MdColors.greenSoft, foregroundColor: _recording ? Colors.white : MdColors.green),
          icon: Icon(_recording ? Icons.stop_rounded : Icons.mic_rounded));
    }
    return OutlinedButton.icon(onPressed: _saving ? null : _toggle, icon: Icon(_recording ? Icons.stop_circle_rounded : Icons.mic_rounded, color: _recording ? MdColors.red : MdColors.green), label: Text(label));
  }
}

/// Plays one server voice note.
class VoicePlayer extends StatefulWidget {
  const VoicePlayer(this.mediaId, {super.key, this.color = MdColors.green});
  final String mediaId;
  final Color color;
  @override
  State<VoicePlayer> createState() => _VoicePlayerState();
}

class _VoicePlayerState extends State<VoicePlayer> {
  final _player = AudioPlayer();
  bool _playing = false;
  late final StreamSubscription<void> _done;
  @override
  void initState() {
    super.initState();
    _done = _player.onPlayerComplete.listen((_) { if (mounted) setState(() => _playing = false); });
  }
  @override
  void dispose() {
    _done.cancel();
    _player.dispose();
    super.dispose();
  }
  Future<void> _toggle() async {
    if (_playing) {
      await _player.stop();
      setState(() => _playing = false);
      return;
    }
    try {
      final response = await http.get(Uri.parse(session.api.mediaUrl(widget.mediaId)), headers: session.api.authHeaders);
      if (response.statusCode != 200) throw const ApiException('not_found');
      await _player.play(BytesSource(response.bodyBytes, mimeType: response.headers['content-type']));
      if (mounted) setState(() => _playing = true);
    } on Exception {
      if (mounted) showMessage(context, tr('आवाज़ नहीं चली।', 'Could not play the voice note.'));
    }
  }
  @override
  Widget build(BuildContext context) => TextButton.icon(
      onPressed: _toggle, style: TextButton.styleFrom(foregroundColor: widget.color),
      icon: Icon(_playing ? Icons.stop_circle_rounded : Icons.play_circle_fill_rounded, size: 30), label: Text(tr('आवाज़ सुनें', 'Voice note')));
}
