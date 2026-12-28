import 'package:flutter_test/flutter_test.dart';
import 'package:md_core/md_core.dart';

void main() {
  test('money uses Indian digit grouping and shows paise only when there are any', () {
    expect(money(12345600), '₹1,23,456');
    expect(money(1234567800), '₹1,23,45,678');
    expect(money(80025), '₹800.25');
    expect(money(-5000), '−₹50');
    expect(money(null), '₹0');
  });

  test('typed amounts become paise, and wrong ones are refused', () {
    expect(parseRupees('₹1,250.50'), 125050);
    expect(parseRupees('0'), 0);
    for (final bad in ['', 'abc', '-5', '10000001']) {
      expect(parseRupees(bad), isNull, reason: bad);
    }
  });

  test('truck numbers are spaced the way they are painted', () {
    expect(plate('HR55AB1234'), 'HR 55 AB 1234');
    expect(plate('DL1A0001'), 'DL 1 A 0001');
    expect(plate('22BH1234AA'), '22BH1234AA');
  });
}
