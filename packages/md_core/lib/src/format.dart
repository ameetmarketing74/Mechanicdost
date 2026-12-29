import 'session.dart';

/// Paise to rupees with Indian digit grouping: 12345600 -> ₹1,23,456.
String money(num? paise) {
  final value = (paise ?? 0) / 100;
  final negative = value < 0;
  final whole = value.abs().floor();
  final cents = ((value.abs() - whole) * 100).round();
  var digits = whole.toString();
  if (digits.length > 3) {
    var head = digits.substring(0, digits.length - 3);
    final groups = <String>[digits.substring(digits.length - 3)];
    while (head.length > 2) {
      groups.insert(0, head.substring(head.length - 2));
      head = head.substring(0, head.length - 2);
    }
    if (head.isNotEmpty) groups.insert(0, head);
    digits = groups.join(',');
  }
  return '${negative ? '−' : ''}₹$digits${cents > 0 ? '.${cents.toString().padLeft(2, '0')}' : ''}';
}

/// Whole rupees typed by a person, as paise. Null when it is not a valid amount.
int? parseRupees(String text) {
  final value = double.tryParse(text.replaceAll(RegExp(r'[₹,\s]'), ''));
  return value == null || value < 0 || value > 1000000 ? null : (value * 100).round();
}

DateTime? parseTime(Object? value) => value == null ? null : DateTime.parse(value as String).toLocal();

const _hiMonths = ['जन', 'फ़र', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];
const _enMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

String monthName(int month) => tr(_hiMonths[month - 1], _enMonths[month - 1]);
String shortDate(DateTime d) => '${d.day} ${monthName(d.month)}';
String fullDate(DateTime d) => '${shortDate(d)} ${d.year}';
/// A date without a time, the way the server expects it.
String isoDay(DateTime d) => '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
String clock(DateTime d) {
  final hour = d.hour % 12 == 0 ? 12 : d.hour % 12;
  return '$hour:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';
}
String dateTime(DateTime d) => '${shortDate(d)}, ${clock(d)}';

String minutes(num? value) => tr('${value ?? 0} मिनट', '${value ?? 0} min');
String km(num? metres) {
  final value = (metres ?? 0) / 1000;
  final text = value < 10 ? value.toStringAsFixed(1) : value.round().toString();
  return tr('$text किमी', '$text km');
}

/// Shows HR55AB1234 as HR 55 AB 1234.
String plate(String? registration) {
  final m = RegExp(r'^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$').firstMatch(registration ?? '');
  return m == null ? registration ?? '' : [m[1], m[2], m[3], m[4]].where((p) => p!.isNotEmpty).join(' ');
}
