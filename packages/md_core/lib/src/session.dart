import 'package:flutter/widgets.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'google.dart';

typedef Json = Map<String, dynamic>;

/// The signed-in person, their language and the server connection. One per app.
class Session extends ChangeNotifier {
  Session._();
  static final instance = Session._();

  final api = Api();
  final _secure = const FlutterSecureStorage();
  late final SharedPreferences prefs;
  late final String app;

  String language = 'hi';
  bool languageChosen = false;
  Json? me;
  String helpline = '';
  /// Ways to sign in, as the server offers them. `test` exists only on a computer with test data.
  Json login = const {'google': true, 'sms': false, 'test': false};
  /// The name on the Google account, to fill in the profile once.
  String? googleName;
  bool get signedIn => api.token != null;

  Future<void> start(String appName) async {
    app = appName;
    prefs = await SharedPreferences.getInstance();
    language = prefs.getString('language') ?? 'hi';
    languageChosen = prefs.containsKey('language');
    helpline = prefs.getString('helpline') ?? '';
    api.token = await _secure.read(key: 'token');
    api.onSignedOut = _clear;
    if (signedIn) {
      try {
        await refresh();
      } on ApiException catch (e) {
        // Offline at start: the app still opens, and the SOS screen handles its own retries.
        if (!e.offline) await _clear();
      }
    }
    loadConfig();
  }

  Future<void> loadConfig() async {
    try {
      final config = await api.get('/config') as Json;
      helpline = config['helpline'] as String;
      login = config['login'] as Json? ?? login;
      await prefs.setString('helpline', helpline);
      notifyListeners();
    } on ApiException {
      // The last known number stays in use.
    }
  }

  Future<void> refresh() async {
    me = await api.get('/me') as Json;
    notifyListeners();
  }

  Future<void> setLanguage(String value) async {
    language = value;
    languageChosen = true;
    await prefs.setString('language', value);
    notifyListeners();
    if (signedIn) await api.patch('/me', {'language': value});
  }

  Future<void> signIn(String phone, String code) async =>
      _signedIn(await api.post('/auth/verify', {'phone': phone, 'code': code, 'app': app}) as Json);

  Future<void> signInGoogle() async {
    final account = await chooseGoogleAccount();
    googleName = account.name;
    await _signedIn(await api.post('/auth/google', {'token': account.token, 'app': app}) as Json);
  }

  /// Only answered by a server with test data.
  Future<void> signInTest(String email) async => _signedIn(await api.post('/auth/google', {'token': 'test:$email', 'app': app}) as Json);

  Future<void> _signedIn(Json result) async {
    api.token = result['token'] as String;
    await _secure.write(key: 'token', value: api.token);
    await api.patch('/me', {'language': language});
    await refresh();
  }

  Future<void> signOut() async {
    try {
      await api.post('/auth/logout');
    } on ApiException {
      // Signing out on the phone must work without a network.
    }
    await _clear();
    await forgetGoogleAccount();
  }

  Future<void> _clear() async {
    api.token = null;
    me = null;
    googleName = null;
    await _secure.delete(key: 'token');
    notifyListeners();
  }
}

Session get session => Session.instance;

/// Picks the text for the chosen language. Hindi first, as in the product.
String tr(String hi, String en) => session.language == 'hi' ? hi : en;
