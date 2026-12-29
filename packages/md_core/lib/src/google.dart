import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';

import 'api.dart';

Future<bool>? _firebase;

/// Connects to the owner's Firebase project once. False when this build has no `google-services.json`.
Future<bool> firebaseReady() => _firebase ??= () async {
      if (kIsWeb) return false; // the web build is only for trying the screens
      try {
        await Firebase.initializeApp();
        return true;
      } catch (error) {
        debugPrint('Firebase is not set up in this build: $error');
        return false;
      }
    }();

Future<void>? _started;
/// The web client ID comes from google-services.json, so nothing is typed in here.
Future<void> _start() => _started ??= GoogleSignIn.instance.initialize();

/// Shows the phone's Google accounts. Returns proof for our server, and the name for filling in the profile.
Future<({String token, String? name})> chooseGoogleAccount() async {
  if (!await firebaseReady()) throw const ApiException('google_setup');
  try {
    await _start();
    final account = await GoogleSignIn.instance.authenticate();
    final signedIn = await FirebaseAuth.instance.signInWithCredential(GoogleAuthProvider.credential(idToken: account.authentication.idToken));
    final token = await signedIn.user?.getIdToken();
    if (token == null) throw const ApiException('google_failed');
    return (token: token, name: signedIn.user?.displayName);
  } on GoogleSignInException catch (e) {
    // The code says what is wrong when the app's certificate is missing in Firebase. It holds nothing personal.
    debugPrint('Google sign-in: ${e.code.name} ${e.description ?? ''}');
    throw ApiException(switch (e.code) {
      GoogleSignInExceptionCode.canceled || GoogleSignInExceptionCode.interrupted => 'google_canceled',
      GoogleSignInExceptionCode.clientConfigurationError || GoogleSignInExceptionCode.providerConfigurationError => 'google_setup',
      _ => 'google_failed',
    });
  } on FirebaseAuthException catch (e) {
    debugPrint('Firebase sign-in: ${e.code}');
    throw ApiException(e.code == 'network-request-failed' ? 'offline' : 'google_failed');
  }
}

/// So the next person on this phone is asked which account to use.
Future<void> forgetGoogleAccount() async {
  if (!await firebaseReady()) return;
  try {
    await FirebaseAuth.instance.signOut();
    await _start();
    await GoogleSignIn.instance.signOut();
  } catch (error) {
    debugPrint('Google sign-out: $error');
  }
}
