import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'art.dart';
import 'safety.dart';
import 'session.dart';
import 'theme.dart';
import 'widgets.dart';

/// Version 2 added the terms of use. The server asks people who agreed to version 1 once more.
const consentVersion = '2';

/// The app frame: theme, language, and the steps before the home screen.
class MdApp extends StatelessWidget {
  const MdApp({super.key, required this.title, required this.tagline, required this.home});
  final String title;
  final String Function() tagline;
  final Widget Function() home;

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: session,
        builder: (context, _) {
          final me = session.me;
          // The key resets navigation whenever the person moves between these stages.
          final (stage, screen) = !session.languageChosen
              ? ('language', LanguageScreen(tagline: tagline))
              : !session.signedIn
                  ? ('sign-in', SignInScreen(tagline: tagline))
                  : me != null && me['phone'] == null
                  ? ('number', const NumberScreen())
                  : me != null && me['consented'] != true
                      ? ('consent', const ConsentScreen())
                      : ('home', home());
          return MaterialApp(
            key: ValueKey(stage), title: title, theme: mdTheme(), debugShowCheckedModeBanner: false,
            locale: Locale(session.language), supportedLocales: const [Locale('hi'), Locale('en')],
            localizationsDelegates: GlobalMaterialLocalizations.delegates,
            builder: (context, child) => ColoredBox(color: MdColors.line, child: Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 560), child: child))),
            home: screen,
          );
        },
      );
}

class LanguageScreen extends StatefulWidget {
  const LanguageScreen({super.key, required this.tagline});
  final String Function() tagline;
  @override
  State<LanguageScreen> createState() => _LanguageScreenState();
}

class _LanguageScreenState extends State<LanguageScreen> {
  String _choice = 'hi';
  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: MdColors.surface,
        body: Column(children: [
          Expanded(flex: 5, child: LayoutBuilder(builder: (context, size) => Stack(children: [
            HighwayScene(height: size.maxHeight),
            const SafeArea(child: Padding(padding: EdgeInsets.all(20), child: Logo(light: true, size: 40))),
          ]))),
          Expanded(flex: 6, child: SafeArea(top: false, child: Padding(padding: const EdgeInsets.fromLTRB(20, 28, 20, 16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('अपनी भाषा चुनें', style: textOf(context).headlineMedium),
            Text('Choose your language', style: textOf(context).bodyLarge?.copyWith(color: MdColors.muted)),
            const SizedBox(height: 20),
            for (final (code, name, sample) in const [('hi', 'हिंदी', 'अ'), ('en', 'English', 'A')]) ...[
              Choice(selected: _choice == code, onTap: () => setState(() => _choice = code), child: Row(children: [
                CircleAvatar(backgroundColor: _choice == code ? MdColors.green : MdColors.canvas, foregroundColor: _choice == code ? Colors.white : MdColors.ink, child: Text(sample, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 19))),
                const SizedBox(width: 14),
                Expanded(child: Text(name, style: textOf(context).titleLarge)),
                if (_choice == code) const Icon(Icons.check_circle_rounded, color: MdColors.green),
              ])),
              const SizedBox(height: 12),
            ],
            const Spacer(),
            ActionButton(label: _choice == 'hi' ? 'आगे बढ़ें' : 'Continue', action: () => session.setLanguage(_choice)),
          ])))),
        ]),
      );
}

class SignInScreen extends StatelessWidget {
  const SignInScreen({super.key, required this.tagline});
  final String Function() tagline;
  @override
  Widget build(BuildContext context) {
    final google = session.login['google'] == true, test = session.login['test'] == true, sms = session.login['sms'] == true;
    final mechanic = session.app == 'mechanic';
    Widget point(IconData icon, String text) => Padding(padding: const EdgeInsets.only(bottom: 14), child: Row(children: [
      CircleAvatar(radius: 18, backgroundColor: MdColors.greenSoft, child: Icon(icon, size: 20, color: MdColors.green)), const SizedBox(width: 12), Expanded(child: Text(text, style: textOf(context).bodyLarge)),
    ]));
    return Scaffold(
      backgroundColor: MdColors.surface,
      body: Column(children: [
        Expanded(flex: 4, child: LayoutBuilder(builder: (context, size) => Stack(children: [
          HighwayScene(height: size.maxHeight),
          SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(20, 20, 8, 20), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Logo(light: true, size: 40), const Spacer(),
            TextButton(style: TextButton.styleFrom(foregroundColor: Colors.white, backgroundColor: Colors.black38), onPressed: () => session.setLanguage(session.language == 'hi' ? 'en' : 'hi'), child: Text(session.language == 'hi' ? 'English' : 'हिंदी')),
          ]))),
        ]))),
        Expanded(flex: 7, child: SafeArea(top: false, child: Padding(padding: const EdgeInsets.fromLTRB(20, 28, 20, 16), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(child: ListView(padding: EdgeInsets.zero, children: [
            Text(tagline(), style: textOf(context).headlineMedium),
            const SizedBox(height: 20),
            if (mechanic) ...[
              point(Icons.notifications_active_rounded, tr('पास के काम का अलर्ट', 'Alerts for jobs near you')),
              point(Icons.currency_rupee_rounded, tr('काम लेने से पहले कमाई दिखती है', 'See your earning before you accept')),
              point(Icons.receipt_long_rounded, tr('बिल और हिसाब एक जगह', 'Bills and accounts in one place')),
            ] else ...[
              point(Icons.verified_rounded, tr('पहचान जांचे हुए मैकेनिक', 'Mechanics with checked ID')),
              point(Icons.currency_rupee_rounded, tr('काम से पहले दाम, आपकी मंज़ूरी से', 'The price first, and only with your approval')),
              point(Icons.location_on_rounded, tr('मैकेनिक को आते हुए देखें', 'Watch the mechanic on the way')),
            ],
          ])),
          if (google || test) GoogleButton(action: google ? session.signInGoogle : () => _test(context)),
          if (google && test) TextButton(onPressed: () => _test(context), child: Text(tr('टेस्ट लॉगिन', 'Test login'))),
          if (sms) TextButton(onPressed: () => push<void>(context, PhoneScreen(tagline: tagline)), child: Text(tr('मोबाइल नंबर से लॉगिन करें', 'Use a mobile number instead'))),
          const SizedBox(height: 10),
          Text(tr('Google से हम सिर्फ आपका नाम और ईमेल लेते हैं।', 'From Google we take only your name and email address.'), textAlign: TextAlign.center, style: textOf(context).bodySmall),
        ])))),
      ]),
    );
  }

  /// Stands in for Google's account list on a computer with test data. The live server refuses it.
  static Future<void> _test(BuildContext context) => push<void>(context, const _TestAccount());
}

/// Google's sign-in button, in the look Google asks for: white, a thin line and the four-colour G.
class GoogleButton extends StatefulWidget {
  const GoogleButton({super.key, required this.action});
  final Future<void> Function() action;
  @override
  State<GoogleButton> createState() => _GoogleButtonState();
}

class _GoogleButtonState extends State<GoogleButton> {
  bool _busy = false;
  Future<void> _run() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await widget.action();
    } catch (error) {
      if (mounted) showMessage(context, errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => OutlinedButton(
        onPressed: _run,
        style: OutlinedButton.styleFrom(backgroundColor: Colors.white, foregroundColor: const Color(0xFF1F1F1F), side: const BorderSide(color: Color(0xFF747775))),
        child: _busy ? const SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 3)) : Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          Image.asset('assets/google.png', package: 'md_core', width: 22, height: 22), const SizedBox(width: 12),
          Flexible(child: Text(tr('Google से जारी रखें', 'Continue with Google'))),
        ]),
      );
}

class _TestAccount extends StatefulWidget {
  const _TestAccount();
  @override
  State<_TestAccount> createState() => _TestAccountState();
}

class _TestAccountState extends State<_TestAccount> {
  final _email = TextEditingController();
  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MdPage(
        title: tr('टेस्ट लॉगिन', 'Test login'),
        bottom: ActionButton(label: tr('लॉगिन करें', 'Log in'), action: !_email.text.contains('@') ? null : () => session.signInTest(_email.text.trim())),
        children: [
          Notice(tr('यह सिर्फ टेस्ट सर्वर पर दिखता है। डेमो खाते: 9811000010@example.com जैसे।', 'Only a test server shows this. Demo accounts look like 9811000010@example.com.')),
          const SizedBox(height: 16),
          TextField(controller: _email, autofocus: true, keyboardType: TextInputType.emailAddress, autocorrect: false, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: tr('ईमेल', 'Email'))),
        ],
      );
}

/// The mobile number, asked once after Google sign-in and changed later from the profile. It is not checked by SMS.
class NumberScreen extends StatefulWidget {
  const NumberScreen({super.key, this.change = false});
  final bool change;
  @override
  State<NumberScreen> createState() => _NumberScreenState();
}

class _NumberScreenState extends State<NumberScreen> {
  final _phone = TextEditingController(), _code = TextEditingController();
  bool _known = false;
  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ready = RegExp(r'^[6-9]\d{9}$').hasMatch(_phone.text) && (!_known || _code.text.length == 6);
    return Scaffold(
      backgroundColor: MdColors.surface,
      appBar: AppBar(shape: const Border(), title: widget.change ? null : const Logo(size: 32), actions: [
        if (!widget.change) TextButton(onPressed: session.signOut, child: Text(tr('लॉगआउट', 'Log out'))),
        const SizedBox(width: 8),
      ]),
      body: ListView(padding: const EdgeInsets.fromLTRB(20, 24, 20, 20), children: [
        Text(tr('आपका मोबाइल नंबर', 'Your mobile number'), style: textOf(context).headlineMedium),
        const SizedBox(height: 8),
        Text(session.app == 'mechanic' ? tr('काम के दौरान ड्राइवर इसी नंबर पर बात करेगा।', 'Drivers call you on this number during a job.') : tr('मदद के समय मैकेनिक इसी नंबर पर बात करेगा।', 'The mechanic calls you on this number when you need help.'), style: textOf(context).bodyLarge?.copyWith(color: MdColors.muted)),
        const SizedBox(height: 28),
        TextField(
          controller: _phone, autofocus: true, keyboardType: TextInputType.phone, autofillHints: const [AutofillHints.telephoneNumberNational],
          inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
          style: textOf(context).headlineMedium?.copyWith(letterSpacing: 1.5),
          decoration: InputDecoration(labelText: tr('मोबाइल नंबर', 'Mobile number'), prefixText: '+91  ', prefixStyle: textOf(context).headlineMedium?.copyWith(color: MdColors.muted)),
          onChanged: (_) => setState(() => _known = false),
        ),
        if (_known) ...[
          const SizedBox(height: 20),
          Notice(tr('यह नंबर हमारे पास पहले से है। अपने मालिक या हेल्पलाइन से मिला 6 अंकों का कोड डालें।', 'We already know this number. Enter the 6-digit code from your truck owner or the helpline.'), icon: Icons.key_rounded),
          const SizedBox(height: 14),
          TextField(
            controller: _code, keyboardType: TextInputType.number, textAlign: TextAlign.center, inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
            style: textOf(context).headlineMedium?.copyWith(letterSpacing: 10), decoration: InputDecoration(labelText: tr('कोड', 'Code')), onChanged: (_) => setState(() {}),
          ),
        ],
        if (session.helpline.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 16), child: Align(alignment: Alignment.centerLeft, child: TextButton.icon(onPressed: () => dial(session.helpline), icon: const Icon(Icons.support_agent_rounded), label: Text(tr('हेल्पलाइन ${session.helpline}', 'Helpline ${session.helpline}'))))),
      ]),
      bottomNavigationBar: BottomBar(child: ActionButton(label: widget.change ? tr('नंबर बदलें', 'Change number') : tr('आगे बढ़ें', 'Continue'), action: !ready ? null : () async {
        try {
          await session.api.post('/me/phone', {'phone': _phone.text, if (_known) 'code': _code.text});
        } on ApiException catch (e) {
          if (e.code != 'phone_known' || widget.change) rethrow;
          setState(() { _known = true; _code.clear(); });
          return;
        }
        await session.refresh();
        if (widget.change && context.mounted) Navigator.pop(context);
      })),
    );
  }
}

class PhoneScreen extends StatefulWidget {
  const PhoneScreen({super.key, required this.tagline});
  final String Function() tagline;
  @override
  State<PhoneScreen> createState() => _PhoneScreenState();
}

class _PhoneScreenState extends State<PhoneScreen> {
  final _phone = TextEditingController();
  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: MdColors.surface,
        appBar: AppBar(shape: const Border(), title: const Logo(size: 32), actions: [
          TextButton(onPressed: () => session.setLanguage(session.language == 'hi' ? 'en' : 'hi'), child: Text(session.language == 'hi' ? 'English' : 'हिंदी')),
          const SizedBox(width: 8),
        ]),
        body: ListView(padding: const EdgeInsets.fromLTRB(20, 24, 20, 20), children: [
          Text(widget.tagline(), style: textOf(context).headlineMedium),
          const SizedBox(height: 8),
          Text(tr('अपना मोबाइल नंबर डालें। हम एक कोड भेजेंगे।', 'Enter your mobile number. We will send a code.'), style: textOf(context).bodyLarge?.copyWith(color: MdColors.muted)),
          const SizedBox(height: 28),
          TextField(
            controller: _phone, autofocus: true, keyboardType: TextInputType.phone, autofillHints: const [AutofillHints.telephoneNumberNational],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
            style: textOf(context).headlineMedium?.copyWith(letterSpacing: 1.5),
            decoration: InputDecoration(labelText: tr('मोबाइल नंबर', 'Mobile number'), prefixText: '+91  ', prefixStyle: textOf(context).headlineMedium?.copyWith(color: MdColors.muted)),
            onChanged: (_) => setState(() {}),
          ),
        ]),
        bottomNavigationBar: BottomBar(child: ActionButton(
          label: tr('कोड भेजें', 'Send code'),
          action: !RegExp(r'^[6-9]\d{9}$').hasMatch(_phone.text) ? null : () async {
            await session.api.post('/auth/otp', {'phone': _phone.text});
            if (context.mounted) push<void>(context, CodeScreen(phone: _phone.text));
          },
        )),
      );
}

class CodeScreen extends StatefulWidget {
  const CodeScreen({super.key, required this.phone});
  final String phone;
  @override
  State<CodeScreen> createState() => _CodeScreenState();
}

class _CodeScreenState extends State<CodeScreen> {
  final _code = TextEditingController();
  int _wait = 30;
  late Timer _timer;
  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) { if (_wait > 0) setState(() => _wait--); });
  }
  @override
  void dispose() {
    _timer.cancel();
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: MdColors.surface,
        appBar: AppBar(shape: const Border()),
        body: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), children: [
          Text(tr('कोड डालें', 'Enter the code'), style: textOf(context).headlineMedium),
          const SizedBox(height: 8),
          Text(tr('+91 ${widget.phone} पर भेजा गया 6 अंकों का कोड', 'The 6-digit code sent to +91 ${widget.phone}'), style: textOf(context).bodyLarge?.copyWith(color: MdColors.muted)),
          const SizedBox(height: 28),
          TextField(
            controller: _code, autofocus: true, keyboardType: TextInputType.number, textAlign: TextAlign.center, autofillHints: const [AutofillHints.oneTimeCode],
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
            style: textOf(context).displaySmall?.copyWith(letterSpacing: 14), decoration: const InputDecoration(hintText: '••••••'),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 12),
          Align(alignment: Alignment.centerLeft, child: TextButton(
            onPressed: _wait > 0 ? null : () async {
              try {
                await session.api.post('/auth/otp', {'phone': widget.phone});
                setState(() => _wait = 60);
              } catch (error) {
                if (context.mounted) showMessage(context, errorText(error));
              }
            },
            child: Text(_wait > 0 ? tr('$_wait सेकंड में फिर भेजें', 'Resend in $_wait seconds') : tr('कोड फिर भेजें', 'Resend code')),
          )),
        ]),
        bottomNavigationBar: BottomBar(child: ActionButton(label: tr('लॉगिन करें', 'Log in'), action: _code.text.length != 6 ? null : () => session.signIn(widget.phone, _code.text))),
      );
}

class ConsentScreen extends StatelessWidget {
  const ConsentScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final mechanic = session.app == 'mechanic';
    Widget item(IconData icon, String title, String text) => Padding(padding: const EdgeInsets.only(bottom: 18), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      CircleAvatar(radius: 22, backgroundColor: MdColors.greenSoft, child: Icon(icon, color: MdColors.green)),
      const SizedBox(width: 14),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: textOf(context).titleMedium), Text(text, style: textOf(context).bodyMedium?.copyWith(color: MdColors.muted))])),
    ]));
    return Scaffold(
      backgroundColor: MdColors.surface,
      body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 28, 20, 20), children: [
        Text(tr('आपकी जानकारी, आपका हक', 'Your information, your choice'), style: textOf(context).headlineMedium),
        const SizedBox(height: 24),
        item(Icons.location_on_rounded, tr('लोकेशन', 'Location'), mechanic
            ? tr('ऑनलाइन रहने पर पास के काम दिखाने के लिए। काम के दौरान ग्राहक भी देख सकता है।', 'Used to show nearby jobs while you are online. Customers see it only on the way to their job.')
            : tr('सिर्फ मदद मांगने पर। मैकेनिक, मालिक और हमारी टीम देख सकती है।', 'Used only when you ask for help. The mechanic, the owner and our team can see it.')),
        item(Icons.phone_rounded, tr('नाम और नंबर', 'Name and number'), tr('काम के दौरान एक-दूसरे से बात करने के लिए।', 'So both sides can talk during a job.')),
        item(Icons.photo_camera_rounded, tr('फोटो और आवाज़', 'Photos and voice'), tr('खराबी, बिल और काम का रिकॉर्ड रखने के लिए।', 'To record the fault, the bills and the work.')),
        if (mechanic) item(Icons.badge_rounded, tr('पहचान पत्र', 'ID documents'), tr('सिर्फ जांच करने वाली टीम देखती है।', 'Only our verification team can see these.')),
        item(Icons.handshake_rounded, tr('इज़्ज़त से बात करें', 'Be respectful'), tr('गाली, धमकी, अश्लील बातें और धोखाधड़ी मना है। संदेश से किसी को भी ब्लॉक या रिपोर्ट कर सकते हैं।', 'No abuse, threats, sexual content or fraud. You can block or report anyone from the messages.')),
        item(Icons.delete_outline_rounded, tr('कभी भी हटाएं', 'Delete any time'), tr('प्रोफाइल से खाता हटा सकते हैं। हम जानकारी बेचते नहीं हैं।', 'You can delete your account from Profile. We do not sell your data.')),
      ])),
      bottomNavigationBar: BottomBar(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(tr('"मैं सहमत हूं" दबाकर आप इन्हें मानते हैं:', 'By tapping I agree, you accept our:'), textAlign: TextAlign.center, style: textOf(context).bodyMedium),
        Wrap(alignment: WrapAlignment.center, children: [
          TextButton(onPressed: () => openPage('terms'), child: Text(tr('इस्तेमाल की शर्तें', 'Terms of use'))),
          TextButton(onPressed: () => openPage('privacy'), child: Text(tr('निजता नीति', 'Privacy policy'))),
        ]),
        ActionButton(label: tr('मैं सहमत हूं', 'I agree'), action: () async {
          await session.api.post('/me/consent', {'version': consentVersion, 'granted': true});
          await session.refresh();
        }),
      ])),
    );
  }
}

/// Language, helpline, sign-out and account deletion. Shared by both apps.
class AccountOptions extends StatelessWidget {
  const AccountOptions({super.key});
  @override
  Widget build(BuildContext context) => Panel(padding: EdgeInsets.zero, child: Column(children: [
        ListTile(leading: const Icon(Icons.translate_rounded), title: Text(tr('भाषा', 'Language')), trailing: Text(session.language == 'hi' ? 'हिंदी' : 'English', style: textOf(context).bodyMedium),
            onTap: () => session.setLanguage(session.language == 'hi' ? 'en' : 'hi').catchError((_) {})),
        const Divider(),
        if (session.helpline.isNotEmpty) ...[
          ListTile(leading: const Icon(Icons.support_agent_rounded), title: Text(tr('हेल्पलाइन', 'Helpline')), trailing: Text(session.helpline, style: textOf(context).bodyMedium), onTap: () => dial(session.helpline)),
          const Divider(),
        ],
        if (session.me?['email'] != null) ...[
          ListTile(leading: const Icon(Icons.phone_rounded), title: Text(tr('मोबाइल नंबर बदलें', 'Change mobile number')), trailing: Text('${session.me!['phone'] ?? ''}', style: textOf(context).bodyMedium), onTap: () => push<void>(context, const NumberScreen(change: true))),
          const Divider(),
          ListTile(leading: const Icon(Icons.account_circle_rounded), title: Text(tr('Google खाता', 'Google account')), subtitle: Text('${session.me!['email']}', overflow: TextOverflow.ellipsis)),
          const Divider(),
        ],
        ListTile(leading: const Icon(Icons.block_rounded), title: Text(tr('ब्लॉक किए हुए लोग', 'Blocked people')), trailing: const Icon(Icons.chevron_right_rounded), onTap: () => push<void>(context, const BlockedPeopleScreen())),
        const Divider(),
        ListTile(leading: const Icon(Icons.gavel_rounded), title: Text(tr('इस्तेमाल की शर्तें', 'Terms of use')), trailing: const Icon(Icons.open_in_new_rounded, size: 20), onTap: () => openPage('terms')),
        const Divider(),
        ListTile(leading: const Icon(Icons.privacy_tip_rounded), title: Text(tr('निजता नीति', 'Privacy policy')), trailing: const Icon(Icons.open_in_new_rounded, size: 20), onTap: () => openPage('privacy')),
        const Divider(),
        ListTile(leading: const Icon(Icons.logout_rounded), title: Text(tr('लॉगआउट', 'Log out')), onTap: () async {
          if (await confirm(context, tr('लॉगआउट करें?', 'Log out?'), tr('फिर आने के लिए दोबारा साइन इन करना होगा।', 'You will need to sign in again to come back.'), tr('लॉगआउट', 'Log out'))) await session.signOut();
        }),
        const Divider(),
        ListTile(leading: const Icon(Icons.delete_outline_rounded, color: MdColors.red), title: Text(tr('खाता हटाएं', 'Delete account'), style: const TextStyle(color: MdColors.red)), onTap: () async {
          if (!await confirm(context, tr('खाता हमेशा के लिए हटाएं?', 'Delete your account for good?'),
              tr('नाम, नंबर और लोकेशन हट जाएंगे। बिल कानून के हिसाब से रखे जाते हैं।', 'Your name, number and location are removed. Bills are kept as the law requires.'), tr('खाता हटाएं', 'Delete account'), danger: true)) {
            return;
          }
          try {
            await session.api.delete('/me');
            await session.signOut();
          } catch (error) {
            if (context.mounted) showMessage(context, errorText(error));
          }
        }),
      ]));
}
