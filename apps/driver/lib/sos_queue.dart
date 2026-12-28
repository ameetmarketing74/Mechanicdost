import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:md_core/md_core.dart';
import 'package:url_launcher/url_launcher.dart';

/// Holds an SOS that could not be sent and keeps trying, even after the app restarts.
/// The server recognises the same request by its key, so a retry can never create two jobs.
class SosQueue extends ChangeNotifier {
  static const _key = 'pending_sos';
  Timer? _timer;
  bool _sending = false;

  Json? get pending {
    final saved = session.prefs.getString(_key);
    return saved == null ? null : jsonDecode(saved) as Json;
  }

  void start() => _timer ??= Timer.periodic(const Duration(seconds: 6), (_) => send());

  /// Returns the job id, or null when the request is waiting for a network.
  Future<String?> submit(Json request) async {
    await session.prefs.setString(_key, jsonEncode({...request, 'clientKey': _uuid()}));
    notifyListeners();
    return send(rethrowErrors: true);
  }

  Future<String?> send({bool rethrowErrors = false}) async {
    final request = pending;
    if (request == null || _sending || !session.signedIn) return null;
    _sending = true;
    try {
      final id = (await session.api.post('/jobs', request))['id'] as String;
      await clear();
      return id;
    } on ApiException catch (e) {
      if (e.offline || e.code == 'server_error' || e.code == 'too_many_requests') return null;
      await clear(); // The server has refused it, so trying again would not help.
      if (rethrowErrors) rethrow;
      return null;
    } finally {
      _sending = false;
    }
  }

  Future<void> clear() async {
    await session.prefs.remove(_key);
    notifyListeners();
  }

  /// Opens the phone's SMS app with the request filled in, for places with signal but no data.
  Future<void> sendBySms(String registration) {
    final r = pending!;
    final body = 'SOS $registration ${r['fault']} ${(r['lat'] as num).toStringAsFixed(5)},${(r['lng'] as num).toStringAsFixed(5)}';
    return launchUrl(Uri.parse('sms:${session.helpline}?body=${Uri.encodeComponent(body)}'));
  }

  String _uuid() {
    final random = Random.secure();
    final b = List.generate(16, (_) => random.nextInt(256));
    b[6] = b[6] & 0x0f | 0x40;
    b[8] = b[8] & 0x3f | 0x80;
    final h = b.map((x) => x.toRadixString(16).padLeft(2, '0')).join();
    return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}';
  }
}

final sosQueue = SosQueue();
