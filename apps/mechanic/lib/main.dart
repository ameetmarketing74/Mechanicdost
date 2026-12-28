import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

import 'setup.dart';
import 'shell.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await session.start('mechanic');
  await pushAlerts.start();
  runApp(MdApp(
    title: 'MechanicDost Partner',
    tagline: () => tr('हाईवे के काम, सीधे आपके फोन पर।', 'Highway jobs, straight to your phone.'),
    home: () => const Start(),
  ));
}

/// New mechanics finish their profile before they see the home screen.
class Start extends StatelessWidget {
  const Start({super.key});
  @override
  Widget build(BuildContext context) => Loader<Json>(
        load: () async => await session.api.get('/mechanic/profile') as Json,
        builder: (context, profile, reload) => profile['name'] == null || profile['base_lat'] == null || (profile['skills'] as List).isEmpty
            ? SetupScreen(profile: profile, onDone: reload)
            : const Shell(),
      );
}
