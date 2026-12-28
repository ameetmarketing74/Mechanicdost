import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'setup.dart';
import 'shell.dart';
import 'sos_queue.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await session.start('driver');
  sosQueue.start();
  await pushAlerts.start();
  runApp(MdApp(
    title: 'MechanicDost',
    tagline: () => tr('ट्रक खराब? मदद एक बटन दूर।', 'Truck broken down? Help is one tap away.'),
    home: () => session.me != null && session.me!['name'] == null ? const SetupScreen() : const Shell(),
  ));
}
