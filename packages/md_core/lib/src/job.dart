import 'session.dart';

const faults = ['tyre', 'engine', 'battery', 'brake', 'clutch', 'electrical', 'overheating', 'other'];

String faultName(String? fault) => switch (fault) {
      'engine' => tr('इंजन', 'Engine'),
      'tyre' => tr('टायर', 'Tyre'),
      'battery' => tr('बैटरी', 'Battery'),
      'clutch' => tr('क्लच', 'Clutch'),
      'brake' => tr('ब्रेक', 'Brake'),
      'electrical' => tr('बिजली', 'Electrical'),
      'overheating' => tr('गर्म होना', 'Overheating'),
      _ => tr('पता नहीं', 'Not sure'),
    };

const vehicleClasses = ['lcv', 'icv', 'mcv', 'hcv', 'trailer'];
String className(String? value) => switch (value) {
      'lcv' => tr('छोटा (7.5 टन तक)', 'Small (up to 7.5 t)'),
      'icv' => tr('मध्यम (7.5–12 टन)', 'Medium (7.5–12 t)'),
      'mcv' => tr('बड़ा (12–18.5 टन)', 'Large (12–18.5 t)'),
      'hcv' => tr('भारी (18.5 टन से ऊपर)', 'Heavy (above 18.5 t)'),
      _ => tr('ट्रेलर', 'Trailer'),
    };
const truckMakes = ['Tata', 'Ashok Leyland', 'BharatBenz', 'Eicher', 'Mahindra', 'Volvo', 'Scania', 'Other'];

/// Read-only view of a job from the server.
class Job {
  const Job(this.data);
  final Json data;

  String get id => data['id'] as String;
  int get number => data['number'] as int;
  String get status => data['status'] as String;
  String get fault => data['fault'] as String;
  String get viewer => data['viewer'] as String;
  double get lat => (data['lat'] as num).toDouble();
  double get lng => (data['lng'] as num).toDouble();
  Json get vehicle => data['vehicle'] as Json;
  Json? get mechanic => data['mechanic'] as Json?;
  Json? get driver => data['driver'] as Json?;
  Json? get invoice => data['invoice'] as Json?;
  /// What the customer pays: the bill once there is one, the estimate until then.
  int get amount => (invoice ?? estimate)!['total_paise'] as int;
  Json? get estimate => data['estimate'] as Json?;
  Json? get position => data['mechanic_position'] as Json?;
  bool get canApprove => data['can_approve'] as bool;
  int get cancelFee => data['cancel_fee_paise'] as int;
  List<Json> list(String key) => (data[key] as List).cast<Json>();
  List<Json> media(Set<String> kinds) => list('media').where((m) => kinds.contains(m['kind'])).toList();
  Json? payment(String kind) => list('payments').where((p) => p['kind'] == kind).firstOrNull;
  bool ratedBy(String userId) => list('ratings').any((r) => r['from_user'] == userId);

  bool get travelling => status == 'accepted' || status == 'en_route';
  bool get finished => const {'paid', 'closed', 'cancelled', 'tow_required'}.contains(status);
}

bool isOpen(Json job) => !const {'paid', 'closed', 'cancelled', 'tow_required'}.contains(job['status']);

String statusName(String status) => switch (status) {
      'matching' => tr('मैकेनिक खोज रहे हैं', 'Finding a mechanic'),
      'no_supply' => tr('मैकेनिक नहीं मिला', 'No mechanic found'),
      'accepted' => tr('मैकेनिक मिल गया', 'Mechanic found'),
      'en_route' => tr('मैकेनिक रास्ते में', 'Mechanic on the way'),
      'arrived' => tr('जांच चल रही है', 'Checking the fault'),
      'estimate_sent' => tr('मंज़ूरी बाकी', 'Waiting for approval'),
      'estimate_approved' => tr('मंज़ूरी मिली', 'Approved'),
      'repairing' => tr('मरम्मत जारी', 'Repair in progress'),
      'work_done' => tr('काम जांचें', 'Check the work'),
      'completed' => tr('भुगतान बाकी', 'Payment due'),
      'paid' || 'closed' => tr('पूरा हुआ', 'Completed'),
      'cancelled' => tr('रद्द', 'Cancelled'),
      'tow_required' => tr('टो चाहिए', 'Tow needed'),
      _ => status,
    };
