import 'dart:async';

import 'package:geolocator/geolocator.dart';
import 'package:md_core/md_core.dart';

/// Sends the mechanic's position: every 50 metres while travelling to a job,
/// and once every few minutes while online and waiting for one.
class Tracker {
  StreamSubscription<Position>? _travel;
  Timer? _idle;

  void update({required bool online, required bool travelling}) {
    if (travelling) {
      _idle?.cancel();
      _idle = null;
      _travel ??= jobPositions().listen(_send, onError: (_) => stopTravel(), cancelOnError: true);
    } else {
      stopTravel();
      if (!online) {
        _idle?.cancel();
        _idle = null;
      } else if (_idle == null) {
        _sendCurrent();
        _idle = Timer.periodic(const Duration(minutes: 3), (_) => _sendCurrent());
      }
    }
  }

  void stopTravel() {
    _travel?.cancel();
    _travel = null;
  }

  void dispose() => update(online: false, travelling: false);

  Future<void> _sendCurrent() async {
    try {
      await _send(await currentPosition());
    } on LocationException {
      // The garage address is used for matching until a position is available.
    }
  }

  Future<void> _send(Position p) async {
    try {
      await session.api.post('/mechanic/position', {'lat': p.latitude, 'lng': p.longitude});
    } on ApiException {
      // The next position replaces this one.
    }
  }
}
