import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:md_core/md_core.dart';
import 'package:mechanicdost/sos_queue.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// An SOS must survive a dead network, and must never be sent as two jobs.
void main() {
  final keys = <String>[];
  late http.Response Function() answer;
  final client = MockClient((request) async {
    if (!request.url.path.endsWith('/v1/jobs')) return http.Response('{}', 200, headers: {'content-type': 'application/json'});
    keys.add(jsonDecode(request.body)['clientKey'] as String);
    return answer();
  });
  http.Response json(int status, Object body) => http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

  test('keeps an SOS through network failure and sends it once', () => http.runWithClient(() async {
        SharedPreferences.setMockInitialValues({});
        session.prefs = await SharedPreferences.getInstance();
        session.api.token = 'token';

        answer = () => throw http.ClientException('no network');
        expect(await sosQueue.submit({'fault': 'tyre'}), isNull);
        expect(sosQueue.pending?['fault'], 'tyre');

        answer = () => json(500, {'error': 'server_error'});
        expect(await sosQueue.send(), isNull);
        expect(sosQueue.pending, isNotNull);

        answer = () => json(200, {'id': 'job-1'});
        expect(await sosQueue.send(), 'job-1');
        expect(sosQueue.pending, isNull);
        expect(keys, hasLength(3));
        expect(keys.toSet(), hasLength(1), reason: 'every try carries the same key');

        answer = () => json(409, {'error': 'vehicle_has_open_job'});
        await expectLater(sosQueue.submit({'fault': 'tyre'}), throwsA(isA<ApiException>()));
        expect(sosQueue.pending, isNull, reason: 'a refused request is not tried again');
      }, () => client));
}
