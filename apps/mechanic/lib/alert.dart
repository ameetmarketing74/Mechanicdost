import 'dart:async';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

/// Whole rupees, rounded down, so the promise is never higher than the payment.
String _rupees(Object? paise) => money((paise as num) ~/ 100 * 100);

/// Full-screen job alert with a loud sound. Closes itself when the time is over.
/// Returns the job id when the mechanic takes the job.
class AlertScreen extends StatefulWidget {
  const AlertScreen(this.alert, {super.key});
  final Json alert;
  @override
  State<AlertScreen> createState() => _AlertScreenState();
}

class _AlertScreenState extends State<AlertScreen> {
  final _player = AudioPlayer();
  late final Timer _timer;

  /// Uses the server's clock, because phone clocks are often wrong.
  late final _closes = DateTime.now().add(parseTime(widget.alert['wave_ends_at'])!.difference(parseTime(widget.alert['now'])!));
  int get _left => _closes.difference(DateTime.now()).inSeconds;

  @override
  void initState() {
    super.initState();
    _ring();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (_left <= 0) return _close();
      if (_left.isEven) HapticFeedback.heavyImpact();
      setState(() {});
    });
  }

  Future<void> _ring() async {
    try {
      await _player.setAudioContext(AudioContext(android: const AudioContextAndroid(usageType: AndroidUsageType.alarm, contentType: AndroidContentType.sonification, audioFocus: AndroidAudioFocus.gainTransient)));
      await _player.setReleaseMode(ReleaseMode.loop);
      final sound = await rootBundle.load('packages/md_core/assets/alert.wav');
      await _player.play(BytesSource(sound.buffer.asUint8List(), mimeType: 'audio/wav'), volume: 1);
    } on Exception {
      // Vibration and the screen still show the alert.
    }
  }

  @override
  void dispose() {
    _timer.cancel();
    _player.dispose();
    super.dispose();
  }

  void _close([String? jobId]) {
    if (mounted) Navigator.of(context).pop(jobId);
  }

  Future<void> _reject() async {
    final reason = await askReason(context, title: tr('यह काम क्यों नहीं?', 'Why not this job?'), reasons: [
      tr('बहुत दूर है', 'Too far'), tr('यह काम नहीं आता', 'Not my kind of work'), tr('औज़ार नहीं हैं', 'I do not have the tools'), tr('अभी व्यस्त हूं', 'I am busy'),
    ]);
    if (reason == null || !mounted) return;
    try {
      await session.api.post('/mechanic/alerts/${widget.alert['id']}/reject', {'reason': reason});
    } on ApiException {
      // The alert ends on its own if this does not reach the server.
    }
    _close();
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.alert;
    const white = Colors.white;
    Widget fact(IconData icon, String text) => Padding(padding: const EdgeInsets.symmetric(vertical: 7), child: Row(children: [
      Icon(icon, color: MdColors.marigold, size: 24), const SizedBox(width: 14), Expanded(child: Text(text, style: textOf(context).titleMedium?.copyWith(color: white))),
    ]));
    return PopScope(canPop: false, child: LightStatusBar(child: Scaffold(
      backgroundColor: MdColors.greenDark,
      body: SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(20, 20, 20, 16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Expanded(child: ListView(children: [
          Row(children: [
            Expanded(child: Text(tr('नया काम', 'New job'), style: textOf(context).headlineMedium?.copyWith(color: white))),
            SizedBox.square(dimension: 68, child: Stack(fit: StackFit.expand, children: [
              CircularProgressIndicator(value: (_left / 60).clamp(0, 1), strokeWidth: 6, color: MdColors.marigold, backgroundColor: Colors.white24),
              Center(child: Text('${_left.clamp(0, 999)}', style: textOf(context).titleLarge?.copyWith(color: white, height: 1.1))),
            ])),
          ]),
          const SizedBox(height: 18),
          Container(padding: const EdgeInsets.all(20), decoration: BoxDecoration(color: white, borderRadius: BorderRadius.circular(22)), child: Column(children: [
            FaultArt(a['fault'] as String, size: 104),
            const SizedBox(height: 10),
            Text(faultName(a['fault'] as String), style: textOf(context).headlineMedium),
            Text('${a['make']} ${a['model'] ?? ''}', style: textOf(context).bodyLarge?.copyWith(color: MdColors.muted)),
            const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Divider()),
            Row(children: [
              Expanded(child: _Number(km(a['distance_m'] as num), tr('दूरी', 'Distance'))),
              Expanded(child: _Number(minutes(a['eta_minutes'] as num), tr('पहुंचने में', 'To reach'))),
            ]),
          ])),
          const SizedBox(height: 14),
          Container(padding: const EdgeInsets.all(18), decoration: BoxDecoration(color: MdColors.marigold, borderRadius: BorderRadius.circular(22)), child: Column(children: [
            if (a['free_repair'] == true) ...[
              Text(tr('वारंटी का काम', 'Warranty job'), style: textOf(context).headlineMedium),
              Text(tr('यह आपकी अपनी मरम्मत है। मज़दूरी मुफ्त, नए पार्ट्स का पैसा मिलेगा।', 'You repaired this truck. Labour is free; new parts are paid.'), textAlign: TextAlign.center, style: textOf(context).bodyMedium),
            ] else ...[
            Text(tr('आपकी कमाई', 'You earn'), style: textOf(context).bodyLarge),
            FittedBox(child: Text('${_rupees(a['earn_min_paise'])} – ${_rupees(a['earn_max_paise'])}', style: textOf(context).displaySmall)),
            Text(tr('कमीशन काटने के बाद। पार्ट्स अलग।', 'After commission. Parts are extra.'), style: textOf(context).bodySmall?.copyWith(color: MdColors.ink)),
            ],
          ])),
          const SizedBox(height: 12),
          if (a['landmark'] != null) fact(Icons.signpost_rounded, a['landmark'] as String),
          if (a['note'] != null) fact(Icons.chat_bubble_rounded, a['note'] as String),
          if (a['night'] == true) fact(Icons.nightlight_round, tr('रात का काम, रात का खर्च जुड़ा है', 'Night job, night fee included')),
          if (a['loaded'] == true) fact(Icons.inventory_2_rounded, tr('ट्रक में माल भरा है', 'The truck is loaded')),
          if (a['hazardous'] == true) fact(Icons.warning_rounded, tr('खतरनाक माल: आग और चिंगारी से बचें', 'Dangerous goods: no flames or sparks')),
        ])),
        const SizedBox(height: 12),
        SizedBox(height: 66, child: ActionButton(label: tr('काम लें', 'Take the job'), icon: Icons.check_circle_rounded, color: white, foreground: MdColors.greenDark, action: () async {
          try {
            final result = await session.api.post('/mechanic/alerts/${a['id']}/accept') as Json;
            _close(result['jobId'] as String);
          } on ApiException catch (e) {
            if (!e.offline && context.mounted) {
              showMessage(context, e.message);
              _close();
            } else {
              rethrow;
            }
          }
        })),
        TextButton(onPressed: _reject, style: TextButton.styleFrom(foregroundColor: white, minimumSize: const Size.fromHeight(50)), child: Text(tr('अभी नहीं', 'Not this one'))),
      ]))),
    )));
  }
}

class _Number extends StatelessWidget {
  const _Number(this.value, this.label);
  final String value, label;
  @override
  Widget build(BuildContext context) => Column(children: [Text(value, style: textOf(context).titleLarge?.copyWith(fontSize: 22)), Text(label, style: textOf(context).bodySmall)]);
}
