import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';

import 'session.dart';

enum LocationProblem { off, denied, deniedForever, unavailable }

class LocationException implements Exception {
  const LocationException(this.problem);
  final LocationProblem problem;
  String get message => switch (problem) {
        LocationProblem.off => tr('फोन की लोकेशन चालू करें।', 'Turn on location on your phone.'),
        LocationProblem.denied || LocationProblem.deniedForever =>
          tr('लोकेशन की अनुमति दें, तभी मैकेनिक आप तक पहुंचेगा।', 'Allow location so the mechanic can reach you.'),
        LocationProblem.unavailable => tr('लोकेशन नहीं मिली। खुली जगह में फिर कोशिश करें।', 'Location not found. Try again in the open.'),
      };
}

Future<Position> currentPosition() async {
  if (!await Geolocator.isLocationServiceEnabled()) throw const LocationException(LocationProblem.off);
  var permission = await Geolocator.checkPermission();
  if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
  if (permission == LocationPermission.denied) throw const LocationException(LocationProblem.denied);
  if (permission == LocationPermission.deniedForever) throw const LocationException(LocationProblem.deniedForever);
  try {
    return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 15)));
  } on Exception {
    final last = kIsWeb ? null : await Geolocator.getLastKnownPosition();
    // An old position could send the mechanic to the wrong place.
    if (last != null && DateTime.now().difference(last.timestamp) < const Duration(minutes: 10)) return last;
    throw const LocationException(LocationProblem.unavailable);
  }
}

/// Positions while a job is active. On Android this keeps running with a visible notification.
Stream<Position> jobPositions() => Geolocator.getPositionStream(
      locationSettings: defaultTargetPlatform == TargetPlatform.android && !kIsWeb
          ? AndroidSettings(
              accuracy: LocationAccuracy.high,
              distanceFilter: 50,
              intervalDuration: const Duration(seconds: 10),
              foregroundNotificationConfig: ForegroundNotificationConfig(
                notificationTitle: tr('काम जारी है', 'Job in progress'),
                notificationText: tr('ग्राहक आपकी लोकेशन देख सकता है', 'The customer can see your location'),
                enableWakeLock: true,
              ),
            )
          : const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 50),
    );
