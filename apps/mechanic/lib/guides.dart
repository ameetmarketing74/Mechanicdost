import 'package:material_ui/material_ui.dart';
import 'package:md_core/md_core.dart';

class Guide {
  const Guide(this.icon, this.titleHi, this.titleEn, this.steps);
  final IconData icon;
  final String titleHi, titleEn;
  final List<(String, String)> steps;
}

/// Short training kept inside the app so it opens without a network.
const guides = [
  Guide(Icons.photo_camera_rounded, 'सही फोटो कैसे लें', 'Taking good photos', [
    ('काम से पहले खराबी की साफ फोटो लें। पूरा हिस्सा दिखना चाहिए।', 'Take a clear photo of the fault before you start. Show the whole part.'),
    ('रात में लाइट पास रखें, कैमरे के पीछे से डालें।', 'At night, hold the light close and behind the camera.'),
    ('पुराना पार्ट और नया पार्ट साथ रखकर फोटो लें।', 'Photograph the old part next to the new one.'),
    ('बिल की फोटो में दुकान का नाम, तारीख और रकम पढ़ी जानी चाहिए।', 'In the bill photo, the shop name, date and amount must be readable.'),
    ('काम के बाद उसी जगह से फिर फोटो लें।', 'After the work, take the photo again from the same spot.'),
  ]),
  Guide(Icons.currency_rupee_rounded, 'सही दाम कैसे लगाएं', 'Fair pricing', [
    ('पहले जांच करें, फिर अनुमान भेजें। अंदाज़े से रकम न बताएं।', 'Check first, then send the estimate. Do not guess the price.'),
    ('पार्ट्स का दाम वही लिखें जो बिल पर है।', 'Enter the same price for a part as on its bill.'),
    ('मंज़ूरी से पहले काम शुरू न करें।', 'Do not start work before approval.'),
    ('बीच में खर्च बढ़े तो रुकें और नया अनुमान भेजें।', 'If the cost goes up, stop and send a new estimate.'),
    ('आने का और रात का खर्च ऐप खुद जोड़ता है। अलग से न मांगें।', 'The app adds the visit and night fees. Do not ask for them separately.'),
  ]),
  Guide(Icons.handshake_rounded, 'ड्राइवर से अच्छा व्यवहार', 'Treating drivers well', [
    ('निकलते ही ऐप में बताएं। देरी हो तो फोन करें।', 'Tap when you set off. Call if you are late.'),
    ('पहुंचकर अपना नाम बताएं और कोड मांगें।', 'On arrival, say your name and ask for the code.'),
    ('खराबी आसान भाषा में समझाएं और दिखाएं।', 'Explain the fault in simple words and show it.'),
    ('काम के बाद ट्रक चालू करके दिखाएं।', 'After the work, start the truck and show that it runs.'),
  ]),
  Guide(Icons.health_and_safety_rounded, 'हाईवे पर सुरक्षा', 'Safety on the highway', [
    ('चमकीली जैकेट पहनें। रात में ज़रूर।', 'Wear a bright jacket, always at night.'),
    ('ट्रक के पीछे दूर तिकोना रखें और गाड़ी की लाइटें जलाएं।', 'Put a triangle well behind the truck and turn the hazard lights on.'),
    ('जैक के नीचे स्टैंड लगाए बिना ट्रक के नीचे न जाएं।', 'Never go under the truck on a jack alone. Use a stand.'),
    ('खतरनाक माल वाले ट्रक के पास वेल्डिंग न करें।', 'Do not weld near a truck with dangerous goods.'),
    ('खतरा लगे तो ऐप में आपातकाल बटन दबाएं या 112 पर कॉल करें।', 'If you feel unsafe, press the emergency button or call 112.'),
  ]),
];

class GuideScreen extends StatelessWidget {
  const GuideScreen(this.guide, {super.key});
  final Guide guide;
  @override
  Widget build(BuildContext context) => MdPage(title: tr(guide.titleHi, guide.titleEn), children: [
        Center(child: Padding(padding: const EdgeInsets.symmetric(vertical: 14), child: CircleAvatar(radius: 44, backgroundColor: MdColors.greenSoft, child: Icon(guide.icon, size: 46, color: MdColors.green)))),
        const SizedBox(height: 8),
        for (final (i, (hi, en)) in guide.steps.indexed) Padding(padding: const EdgeInsets.only(bottom: 10), child: Panel(child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          CircleAvatar(radius: 16, backgroundColor: MdColors.green, foregroundColor: Colors.white, child: Text('${i + 1}', style: textOf(context).titleMedium?.copyWith(color: Colors.white, height: 1.1))),
          const SizedBox(width: 14), Expanded(child: Text(tr(hi, en), style: textOf(context).bodyLarge)),
        ]))),
      ]);
}
