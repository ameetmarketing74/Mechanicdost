import 'dart:math';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// Hand-drawn two-tone pictures for each kind of fault, on a 64-unit grid.
class FaultArt extends StatelessWidget {
  const FaultArt(this.fault, {super.key, this.size = 56, this.plain = false});
  final String fault;
  final double size;
  final bool plain;
  static const _tints = {
    'tyre': Color(0xFFEAF1FB), 'engine': Color(0xFFFFF0E3), 'battery': Color(0xFFE6F4EC), 'brake': Color(0xFFFDECEA),
    'clutch': Color(0xFFF1EDFB), 'electrical': Color(0xFFFFF3D9), 'overheating': Color(0xFFE5F5F8), 'other': Color(0xFFEEF1EF),
  };
  @override
  Widget build(BuildContext context) => Container(
        width: size, height: size,
        decoration: plain ? null : BoxDecoration(color: _tints[fault] ?? _tints['other'], borderRadius: BorderRadius.circular(size * .28)),
        child: ExcludeSemantics(child: CustomPaint(painter: _FaultPainter(fault))),
      );
}

const _dark = Color(0xFF26352F);
const _steel = Color(0xFFB9C6C0);
Paint _fill(Color c) => Paint()..color = c..isAntiAlias = true;
Paint _line(Color c, double w) => Paint()..color = c..style = PaintingStyle.stroke..strokeWidth = w..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round;
RRect _rr(double l, double t, double w, double h, double r) => RRect.fromRectAndRadius(Rect.fromLTWH(l, t, w, h), Radius.circular(r));

class _FaultPainter extends CustomPainter {
  const _FaultPainter(this.fault);
  final String fault;

  @override
  void paint(Canvas c, Size size) {
    c.scale(size.width / 64);
    const o = Offset(32, 32);
    switch (fault) {
      case 'tyre':
        c.drawCircle(o, 20, _fill(_dark));
        for (var i = 0; i < 12; i++) {
          final a = i * pi / 6;
          c.drawLine(o + Offset(cos(a), sin(a)) * 16.5, o + Offset(cos(a), sin(a)) * 20, _line(const Color(0xFF53645D), 2));
        }
        c.drawCircle(o, 12, _fill(Colors.white));
        c.drawCircle(o, 12, _line(_steel, 2.5));
        for (var i = 0; i < 5; i++) {
          final a = i * 2 * pi / 5 - pi / 2;
          c.drawCircle(o + Offset(cos(a), sin(a)) * 7.5, 1.7, _fill(const Color(0xFF2F6FD0)));
        }
        c.drawCircle(o, 3.2, _fill(const Color(0xFF2F6FD0)));
      case 'engine':
        c.drawRRect(_rr(15, 25, 32, 22, 4), _fill(const Color(0xFFF07B24)));
        c.drawRRect(_rr(20, 17, 22, 8, 2), _fill(_dark));
        c.drawRRect(_rr(28, 13, 6, 5, 1.5), _fill(_steel));
        c.drawRRect(_rr(9, 30, 7, 12, 2), _fill(_dark));
        c.drawRRect(_rr(47, 28, 8, 16, 2), _fill(_dark));
        for (final x in [23.0, 31.0, 39.0]) {
          c.drawLine(Offset(x, 31), Offset(x, 41), _line(Colors.white, 3));
        }
      case 'battery':
        c.drawRRect(_rr(12, 22, 40, 27, 5), _fill(MdColors.green));
        c.drawRRect(_rr(17, 16, 9, 7, 2), _fill(_dark));
        c.drawRRect(_rr(38, 16, 9, 7, 2), _fill(_dark));
        c.drawRRect(_rr(12, 22, 40, 6, 3), _fill(MdColors.greenDark));
        c.drawLine(const Offset(19, 38), const Offset(27, 38), _line(Colors.white, 3));
        c.drawLine(const Offset(37, 38), const Offset(45, 38), _line(Colors.white, 3));
        c.drawLine(const Offset(41, 34), const Offset(41, 42), _line(Colors.white, 3));
      case 'brake':
        c.drawCircle(o, 19, _fill(_steel));
        c.drawCircle(o, 19, _line(const Color(0xFF93A39B), 1.5));
        for (var i = 0; i < 10; i++) {
          final a = i * pi / 5;
          c.drawCircle(o + Offset(cos(a), sin(a)) * 14, 1.6, _fill(const Color(0xFF6B7B74)));
        }
        c.drawCircle(o, 7, _fill(_dark));
        c.drawArc(Rect.fromCircle(center: o, radius: 18), -1.1, 1.5, false, _line(MdColors.red, 8.5)..strokeCap = StrokeCap.butt);
      case 'clutch':
        c.drawCircle(o, 19, _fill(const Color(0xFF6B4FC4)));
        c.drawCircle(o, 12, _fill(const Color(0xFFF1EDFB)));
        for (var i = 0; i < 4; i++) {
          final a = i * pi / 2 + pi / 4;
          c.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: o + Offset(cos(a), sin(a)) * 8.5, width: 5.5, height: 5.5), const Radius.circular(2)), _fill(MdColors.marigold));
        }
        c.drawCircle(o, 4.5, _fill(_dark));
        for (var i = 0; i < 8; i++) {
          final a = i * pi / 4;
          c.drawLine(o + Offset(cos(a), sin(a)) * 13.5, o + Offset(cos(a), sin(a)) * 18, _line(Colors.white, 1.6));
        }
      case 'electrical':
        c.drawPath(Path()..moveTo(36, 10)..lineTo(18, 35)..lineTo(30, 35)..lineTo(26, 54)..lineTo(46, 27)..lineTo(34, 27)..close(), _fill(MdColors.marigold));
        c.drawPath(Path()..moveTo(36, 10)..lineTo(18, 35)..lineTo(30, 35)..lineTo(26, 54)..lineTo(46, 27)..lineTo(34, 27)..close(), _line(_dark, 2.2));
      case 'overheating':
        c.drawRRect(_rr(24, 11, 13, 32, 6.5), _fill(Colors.white));
        c.drawRRect(_rr(24, 11, 13, 32, 6.5), _line(_dark, 2.4));
        c.drawCircle(const Offset(30.5, 45), 9, _fill(MdColors.red));
        c.drawCircle(const Offset(30.5, 45), 9, _line(_dark, 2.4));
        c.drawLine(const Offset(30.5, 22), const Offset(30.5, 42), _line(MdColors.red, 5));
        for (final y in [18.0, 26.0, 34.0]) {
          c.drawPath(Path()..moveTo(43, y)..relativeQuadraticBezierTo(3, -4, 6, 0)..relativeQuadraticBezierTo(3, 4, 6, 0), _line(const Color(0xFF2B9DB4), 2.4));
        }
      default:
        c.drawPath(Path()..moveTo(23, 25)..cubicTo(23, 12, 42, 12, 42, 25)..cubicTo(42, 33, 32, 33, 32, 40), _line(MdColors.green, 5.5));
        c.drawCircle(const Offset(32, 50), 3.4, _fill(MdColors.green));
    }
  }

  @override
  bool shouldRepaint(_FaultPainter old) => old.fault != fault;
}

/// The mark: a location pin holding a hex nut.
class Logo extends StatelessWidget {
  const Logo({super.key, this.size = 36, this.light = false, this.wordmark = true});
  final double size;
  final bool light, wordmark;
  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        SizedBox(width: size * .8, height: size, child: CustomPaint(painter: _LogoPainter(light ? Colors.white : MdColors.green, light ? MdColors.green : Colors.white))),
        if (wordmark) ...[
          SizedBox(width: size * .24),
          Text.rich(TextSpan(children: [
            TextSpan(text: 'Mechanic', style: TextStyle(color: light ? Colors.white : MdColors.ink)),
            TextSpan(text: 'Dost', style: TextStyle(color: light ? MdColors.marigold : MdColors.green)),
          ]), style: Theme.of(context).textTheme.titleLarge?.copyWith(fontSize: size * .6, fontWeight: FontWeight.w700, height: 1.1)),
        ],
      ]);
}

class _LogoPainter extends CustomPainter {
  const _LogoPainter(this.pin, this.nut);
  final Color pin, nut;
  @override
  void paint(Canvas c, Size size) {
    c.scale(size.width / 40, size.height / 50);
    c.drawPath(Path()..moveTo(20, 49)..cubicTo(14, 40, 2, 32, 2, 19)..arcToPoint(const Offset(38, 19), radius: const Radius.circular(18))..cubicTo(38, 32, 26, 40, 20, 49)..close(), _fill(pin));
    final hex = Path();
    for (var i = 0; i < 6; i++) {
      final p = const Offset(20, 19) + Offset(cos(i * pi / 3), sin(i * pi / 3)) * 11.5;
      i == 0 ? hex.moveTo(p.dx, p.dy) : hex.lineTo(p.dx, p.dy);
    }
    c.drawPath(hex..close(), _fill(nut));
    c.drawCircle(const Offset(20, 19), 5.2, _fill(MdColors.marigold));
  }
  @override
  bool shouldRepaint(_LogoPainter old) => old.pin != pin;
}

/// A decorated truck on a night highway with a mechanic's light coming over the hill.
class HighwayScene extends StatelessWidget {
  const HighwayScene({super.key, this.height = 180});
  final double height;
  @override
  Widget build(BuildContext context) => LightStatusBar(child: ExcludeSemantics(child: SizedBox(height: height, width: double.infinity, child: const CustomPaint(painter: _ScenePainter()))));
}

class _ScenePainter extends CustomPainter {
  const _ScenePainter();
  @override
  void paint(Canvas c, Size size) {
    // The whole truck always fits: on tall areas the sky grows instead of the truck.
    final k = min(size.height / 180, size.width / 236), w = size.width / k, sky = size.height / k - 180;
    c.save();
    c.clipRect(Offset.zero & size);
    c.scale(k);
    c.drawRect(Rect.fromLTWH(0, 0, w, 181 + sky), _fill(const Color(0xFF07573A)));
    final random = Random(7);
    for (var i = 0; i < 34; i++) {
      c.drawCircle(Offset(random.nextDouble() * w, random.nextDouble() * (78 + sky)), .6 + random.nextDouble() * .9, _fill(Colors.white.withValues(alpha: .55)));
    }
    c.drawCircle(Offset(w * .82, 36 + sky * .6), 15, _fill(const Color(0xFFFFE3A6)));
    c.translate(0, sky);
    c.drawPath(Path()..moveTo(0, 122)..quadraticBezierTo(w * .22, 72, w * .48, 112)..quadraticBezierTo(w * .75, 78, w, 108)..lineTo(w, 180)..lineTo(0, 180)..close(), _fill(const Color(0xFF064A31)));
    c.drawRect(Rect.fromLTWH(0, 138, w, 42), _fill(const Color(0xFF1C2B25)));
    c.drawRect(Rect.fromLTWH(0, 138, w, 2), _fill(const Color(0xFF6C7D75)));
    for (var x = 6.0; x < w; x += 44) {
      c.drawRRect(_rr(x, 163, 24, 3, 1.5), _fill(const Color(0xFFE9EFEC)));
    }
    // Truck
    final t = max(14.0, w * .5 - 104);
    c.translate(t, 0);
    c.drawRRect(_rr(0, 66, 118, 68, 4), _fill(const Color(0xFFF07B24)));
    c.drawRect(const Rect.fromLTWH(0, 74, 118, 5), _fill(MdColors.marigold));
    c.drawRect(const Rect.fromLTWH(0, 118, 118, 5), _fill(MdColors.marigold));
    for (var i = 0; i < 4; i++) {
      final o = Offset(17.0 + i * 28, 98);
      c.drawPath(Path()..moveTo(o.dx, o.dy - 13)..lineTo(o.dx + 11, o.dy)..lineTo(o.dx, o.dy + 13)..lineTo(o.dx - 11, o.dy)..close(), _fill(i.isEven ? const Color(0xFF0B7A4B) : const Color(0xFF2F6FD0)));
      c.drawCircle(o, 4.5, _fill(Colors.white));
    }
    c.drawPath(Path()..moveTo(122, 134)..lineTo(122, 78)..quadraticBezierTo(122, 72, 128, 72)..lineTo(156, 72)..quadraticBezierTo(162, 72, 164, 78)..lineTo(172, 104)..lineTo(172, 134)..close(), _fill(const Color(0xFFE5402E)));
    c.drawPath(Path()..moveTo(136, 100)..lineTo(136, 80)..lineTo(155, 80)..lineTo(163, 100)..close(), _fill(const Color(0xFFBFE3F2)));
    c.drawRRect(_rr(124, 62, 40, 9, 3), _fill(MdColors.marigold));
    c.drawRRect(_rr(166, 114, 7, 8, 2), _fill(const Color(0xFFFFF0B8)));
    c.drawRect(const Rect.fromLTWH(0, 132, 174, 6), _fill(const Color(0xFF26352F)));
    for (final x in [22.0, 48.0, 148.0]) {
      c.drawCircle(Offset(x, 142), 13, _fill(const Color(0xFF121B17)));
      c.drawCircle(Offset(x, 142), 6, _fill(_steel));
      c.drawCircle(Offset(x, 142), 2.4, _fill(MdColors.green));
    }
    // Warning triangle behind the truck
    c.drawPath(Path()..moveTo(196, 154)..lineTo(206, 135)..lineTo(216, 154)..close(), _line(MdColors.red, 4));
    c.restore();
  }
  @override
  bool shouldRepaint(_ScenePainter old) => false;
}

/// White clock and battery icons, for screens that are dark behind the status bar.
class LightStatusBar extends StatelessWidget {
  const LightStatusBar({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent), child: child);
}
