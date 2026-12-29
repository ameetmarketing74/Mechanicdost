import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';

import 'api.dart';
import 'google.dart';
import 'session.dart';

/// Notifications for when the app is closed. They need `google-services.json` from the owner's
/// Firebase project; without it the app works the same and people see news only while it is open.
class Push {
  Push._();
  static final instance = Push._();

  final _opened = StreamController<String>.broadcast();
  bool _ready = false;
  String? _first, _sentFor;

  /// Ids of jobs whose notification was tapped.
  Stream<String> get opened => _opened.stream;

  /// The job whose notification started the app, once.
  String? takeFirst() {
    final id = _first;
    _first = null;
    return id;
  }

  // Firebase is moving from tokens to installation IDs. Tokens stay the default and our server's field accepts both,
  // so the two calls marked below can wait until the change is complete.
  Future<void> start() async {
    if (!await firebaseReady()) return;
    _ready = true;
    final messaging = FirebaseMessaging.instance;
    _first = _job(await messaging.getInitialMessage());
    FirebaseMessaging.onMessageOpenedApp.listen((m) {
      if (_job(m) case final String id) _opened.add(id);
    });
    // ignore: deprecated_member_use
    messaging.onTokenRefresh.listen((token) { if (session.signedIn) unawaited(_save(token)); });
    session.addListener(_register);
    await _register();
  }

  /// A new-job alert has its own full screen, so only other notifications open the job itself.
  static String? _job(RemoteMessage? m) => m?.data['template'] == 'job_alert' ? null : m?.data['jobId'] as String?;

  /// Asks for permission only after login, when the reason is clear.
  Future<void> _register() async {
    final user = session.me?['id'] as String?;
    if (!_ready || user == _sentFor) return;
    _sentFor = user;
    if (user == null) return;
    try {
      await FirebaseMessaging.instance.requestPermission();
      // ignore: deprecated_member_use
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null) await _save(token);
    } catch (_) {
      _sentFor = null; // Phones without Google services, or no network: tried again later.
    }
  }

  Future<void> _save(String token) async {
    try {
      await session.api.patch('/me', {'pushToken': token});
    } on ApiException {
      _sentFor = null;
    }
  }
}

Push get pushAlerts => Push.instance;
