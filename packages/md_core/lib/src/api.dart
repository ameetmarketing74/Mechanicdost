import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;

import 'session.dart';

const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000');

class ApiException implements Exception {
  const ApiException(this.code);
  final String code;
  bool get offline => code == 'offline';

  String get message => switch (code) {
        'offline' => tr('इंटरनेट नहीं है। नेटवर्क देखें।', 'No internet. Check your network.'),
        'wrong_code' => tr('कोड गलत है या पुराना हो गया।', 'That code is wrong or has expired.'),
        'google_canceled' => tr('साइन इन पूरा नहीं हुआ। फिर कोशिश करें।', 'Sign-in was not finished. Try again.'),
        'google_failed' || 'google_down' => tr('Google से साइन इन नहीं हुआ। फिर कोशिश करें।', 'Google sign-in did not work. Try again.'),
        'google_setup' => tr('इस ऐप में Google साइन इन अभी चालू नहीं है। हेल्पलाइन पर बात करें।', 'Google sign-in is not set up in this app yet. Call the helpline.'),
        'use_google' => tr('यह नंबर Google से जुड़े खाते का है। Google से साइन इन करें।', 'This number belongs to an account with Google sign-in. Continue with Google.'),
        'phone_taken' => tr('यह नंबर किसी और खाते में है। आपका है तो हेल्पलाइन पर बात करें।', 'Another account uses this number. If it is yours, call the helpline.'),
        'phone_known' => tr('यह नंबर हमारे पास पहले से है। मालिक या हेल्पलाइन से मिला कोड डालें।', 'We already know this number. Enter the code from your truck owner or the helpline.'),
        'phone_needed' => tr('पहले अपना मोबाइल नंबर जोड़ें।', 'Add your mobile number first.'),
        'too_many_codes' || 'too_many_requests' => tr('बहुत बार कोशिश हुई। 10 मिनट बाद फिर करें।', 'Too many tries. Try again in 10 minutes.'),
        'account_blocked' => tr('यह खाता बंद है। हेल्पलाइन पर बात करें।', 'This account is blocked. Call the helpline.'),
        'vehicle_has_open_job' => tr('इस गाड़ी का एक काम पहले से चल रहा है।', 'This truck already has an open job.'),
        'vehicle_exists' => tr('यह गाड़ी नंबर पहले से जुड़ा है।', 'This truck number is already registered.'),
        'wrong_arrival_code' => tr('कोड गलत है। ड्राइवर से फिर पूछें।', 'Wrong code. Ask the driver again.'),
        'job_taken' => tr('यह काम किसी और ने ले लिया।', 'Another mechanic took this job.'),
        'mechanic_busy' => tr('आपका एक काम अभी चल रहा है।', 'You already have a job in progress.'),
        'owner_must_approve' => tr('मालिक की मंज़ूरी ज़रूरी है।', 'The owner has to approve this.'),
        'after_photo_required' => tr('काम के बाद की फोटो जोड़ें।', 'Add a photo of the finished work.'),
        'part_bill_required' => tr('हर पार्ट की फोटो और बिल जोड़ें।', 'Add a photo and bill for every part.'),
        'id_not_approved' => tr('दस्तावेज़ मंज़ूर होने के बाद ऑनलाइन जा सकते हैं।', 'You can go online once your documents are approved.'),
        'profile_incomplete' => tr('पहले जगह और हुनर भरें।', 'Add your location and skills first.'),
        'suspended' => tr('आपका खाता रोका गया है। हेल्पलाइन पर बात करें।', 'Your account is on hold. Call the helpline.'),
        'chat_closed' => tr('इस काम पर अब संदेश बंद हैं। कॉल करें।', 'Messages are closed on this job. Please call instead.'),
        'dispute_open' => tr('आपकी शिकायत पर काम चल रहा है।', 'We are already working on your complaint.'),
        'open_job' => tr('पहले चालू काम पूरा करें।', 'Finish the open job first.'),
        'wrong_status' => tr('काम आगे बढ़ चुका है। स्क्रीन अपडेट हो रही है।', 'The job has moved on. Refreshing.'),
        'invalid_input' => tr('कुछ जानकारी सही नहीं है। फिर देखें।', 'Some details are not right. Please check.'),
        'bill_paid' => tr('इस बिल का भुगतान दर्ज हो चुका है।', 'This bill already has a payment.'),
        'payout_due' => tr('कंपनी से आपके पैसे आने बाकी हैं। पहले वे मिल जाने दें।', 'The company still owes you money. Wait until it has been paid.'),
        'no_bill' => tr('बिल अभी तैयार नहीं है।', 'The bill is not ready yet.'),
        'discount_too_big' => tr('छूट बिल से ज़्यादा है।', 'The discount is more than the bill.'),
        'gstin_required' => tr('पहले प्रोफाइल में GST नंबर जोड़ें।', 'Add your GST number in Profile first.'),
        'own_number' => tr('यह आपका अपना नंबर है। मालिक का नंबर डालें।', 'This is your own number. Enter the owner\'s number.'),
        'warranty_labour' => tr('वारंटी में मज़दूरी नहीं लगती।', 'Labour is free under your warranty.'),
        'no_past_job' => tr('पहले इनके साथ एक काम होना चाहिए।', 'You need one past job with this mechanic.'),
        _ => tr('कुछ गड़बड़ हुई। फिर कोशिश करें।', 'Something went wrong. Please try again.'),
      };
  @override
  String toString() => code;
}

class Api {
  Api({http.Client? client}) : _http = client ?? http.Client();
  final http.Client _http;
  String? token;
  void Function()? onSignedOut;

  Map<String, String> get authHeaders => {if (token != null) 'authorization': 'Bearer $token'};
  String mediaUrl(String id) => '$apiUrl/v1/media/$id';

  Future<dynamic> get(String path) => _send('GET', path);
  Future<dynamic> post(String path, [Object? body]) => _send('POST', path, body ?? const {});
  Future<dynamic> put(String path, Object body) => _send('PUT', path, body);
  Future<dynamic> patch(String path, Object body) => _send('PATCH', path, body);
  Future<dynamic> delete(String path) => _send('DELETE', path);

  /// Sends a file and returns its id.
  Future<String> upload(Uint8List bytes, String contentType, String kind, {String? jobId}) async {
    final request = http.Request('POST', Uri.parse('$apiUrl/v1/media').replace(queryParameters: {'kind': kind, 'jobId': ?jobId}))
      ..headers.addAll({...authHeaders, 'content-type': contentType})
      ..bodyBytes = bytes;
    return (await _finish(request, const Duration(seconds: 60)))['id'] as String;
  }

  Future<dynamic> _send(String method, String path, [Object? body]) {
    final request = http.Request(method, Uri.parse('$apiUrl/v1$path'))..headers.addAll(authHeaders);
    if (body != null) {
      request.headers['content-type'] = 'application/json';
      request.body = jsonEncode(body);
    }
    return _finish(request, const Duration(seconds: 15));
  }

  Future<dynamic> _finish(http.Request request, Duration limit) async {
    final http.Response response;
    try {
      response = await http.Response.fromStream(await _http.send(request).timeout(limit)).timeout(limit);
    } on Exception {
      throw const ApiException('offline');
    }
    final isJson = response.headers['content-type']?.contains('json') ?? false;
    final text = utf8.decode(response.bodyBytes);
    if (response.statusCode == 200) return isJson ? jsonDecode(text) : text;
    if (response.statusCode == 401 && token != null) onSignedOut?.call();
    var code = 'server_error';
    if (isJson) {
      final body = jsonDecode(text);
      if (body is Map && body['error'] is String) code = body['error'] as String;
    }
    throw ApiException(code);
  }
}
