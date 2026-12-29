import type { Lang } from '@md/web';

type Section = [heading: string, ...paragraphs: string[]];
interface Doc { title: string; description: string; sections: Section[] }
/**
 * Working drafts that describe how the product really behaves. A lawyer has to review them, and the
 * registered company name and grievance officer have to be added, before launch.
 */
export const LEGAL: Record<string, Record<Lang, Doc>> = {
  privacy: {
    en: { title: 'Privacy policy', description: 'What MechanicDost collects, why, who sees it and how to delete it.', sections: [
      ['What we collect', 'Your name and mobile number, the email address of the Google account you sign in with, your truck numbers, the location you send when you ask for help, and the photos, voice notes, messages and bills of each job. Mechanics also give ID documents, their garage location and a UPI ID.'],
      ['When we use your location', 'Drivers: only when you ask for help, and until that job ends. Mechanics: while you are online, and all the way to a job you have accepted.'],
      ['Who can see it', 'The driver, the truck owner and the mechanic on a job see that job. Our support team sees jobs in order to help. Only our verification team sees ID documents. Anyone you give a live job link to can see that job until one day after it ends. If you report someone, our team sees the report and the messages of that job. We do not tell the person who reported them. We also store who you have blocked.'],
      ['Companies that work for us', 'We use service providers for sign-in, hosting, calls, notifications, maps and online payments. Sign-in and notifications use Google Firebase. We never see your Google password. When you pay a bill online, Cashfree Payments gets the bill amount and the mobile number on the job, and you give your card, UPI or bank details to them, not to us. Each provider gets only what they need to do that work. We do not sell your data.'],
      ['How long we keep it', 'Travel positions are deleted 30 days after a job. Bills and payment records are kept as long as tax law requires.'],
      ['Your rights', 'You can see and correct your details in the app, take back your consent, and delete your account at any time. You can also complain to us, and then to the Data Protection Board of India.'],
    ] },
    hi: { title: 'निजता नीति', description: 'MechanicDost कौन सी जानकारी लेता है, क्यों लेता है, कौन देखता है और उसे कैसे हटाएं।', sections: [
      ['हम क्या लेते हैं', 'आपका नाम और मोबाइल नंबर, जिस Google खाते से साइन इन करते हैं उसका ईमेल, ट्रक नंबर, मदद मांगते समय भेजी गई लोकेशन, और हर काम की फोटो, आवाज़, संदेश और बिल। मैकेनिक पहचान पत्र, गैराज की जगह और UPI आईडी भी देते हैं।'],
      ['लोकेशन कब लेते हैं', 'ड्राइवर: सिर्फ मदद मांगने पर, उस काम के खत्म होने तक। मैकेनिक: ऑनलाइन रहने पर, और लिए हुए काम तक पहुंचने के रास्ते में।'],
      ['कौन देख सकता है', 'काम से जुड़े ड्राइवर, ट्रक मालिक और मैकेनिक उस काम को देखते हैं। मदद के लिए हमारी सपोर्ट टीम भी देखती है। पहचान पत्र सिर्फ जांच करने वाली टीम देखती है। जिसे आप लाइव लिंक भेजें, वह काम खत्म होने के एक दिन बाद तक देख सकता है। आप किसी की रिपोर्ट करें तो हमारी टीम वह रिपोर्ट और उस काम के संदेश देखती है। जिसकी रिपोर्ट हुई, उसे आपका नाम नहीं बताया जाता। आपने किसे ब्लॉक किया, यह भी हम रखते हैं।'],
      ['हमारे लिए काम करने वाली कंपनियां', 'साइन इन, होस्टिंग, कॉल, नोटिफिकेशन, नक्शे और ऑनलाइन भुगतान के लिए हम दूसरी कंपनियों की सेवा लेते हैं। साइन इन और नोटिफिकेशन Google Firebase से होते हैं। आपका Google पासवर्ड हम कभी नहीं देखते। ऑनलाइन बिल चुकाने पर Cashfree Payments को बिल की रकम और काम से जुड़ा मोबाइल नंबर मिलता है, और कार्ड, UPI या बैंक की जानकारी आप उन्हीं को देते हैं, हमें नहीं। हर कंपनी को उतनी ही जानकारी मिलती है जितनी काम के लिए चाहिए। हम आपकी जानकारी बेचते नहीं हैं।'],
      ['कब तक रखते हैं', 'रास्ते की लोकेशन काम के 30 दिन बाद हटा दी जाती है। बिल और भुगतान का रिकॉर्ड टैक्स कानून के हिसाब से रखा जाता है।'],
      ['आपके अधिकार', 'आप ऐप में अपनी जानकारी देख और सुधार सकते हैं, सहमति वापस ले सकते हैं और कभी भी खाता हटा सकते हैं। शिकायत पहले हमसे और फिर भारत के डेटा संरक्षण बोर्ड से कर सकते हैं।'],
    ] },
  },
  terms: {
    en: { title: 'Terms of use', description: 'The rules for drivers, truck owners and mechanics who use MechanicDost.', sections: [
      ['What we do', 'MechanicDost connects drivers and truck owners with independent mechanics. The mechanic does the repair and is responsible for the quality of the work.'],
      ['Prices', 'You see a price range before you ask for help. The mechanic sends an itemised estimate after checking the truck. Work starts only after you or the truck owner approve it. A rise of more than 20 percent needs a new approval.'],
      ['Payment', 'After you confirm the work, you pay the bill online through Cashfree Payments (UPI, card or net banking) or give the mechanic cash. When online payment is not available, you can pay the mechanic directly by UPI. We pass the mechanic their share of an online payment after our commission. Mechanics pay a commission to us on labour, visit and night fees.'],
      ['Mechanics', 'Mechanics must give true documents, photograph the work and the parts, and share the real bills. We can put an account on hold for false documents, unsafe work or bad behaviour.'],
      ['Messages and behaviour', 'Messages, voice notes and photos are for the repair only. Abuse, threats, hate, sexual content, fraud, advertising, other people’s private details and anything illegal are not allowed. You can block or report a person from the messages of a job. After a block you get no messages from each other and no new job together, and an open job goes on. Our team checks every report. We can hide a message and close an account.'],
      ['Safety', 'We are not an emergency service. If someone is hurt or there is a fire, call 112 first. Highway help is on 1033.'],
      ['Arrival times', 'Arrival times are estimates. Traffic, weather and distance can change them.'],
    ] },
    hi: { title: 'इस्तेमाल की शर्तें', description: 'MechanicDost इस्तेमाल करने वाले ड्राइवर, ट्रक मालिक और मैकेनिक के लिए नियम।', sections: [
      ['हम क्या करते हैं', 'MechanicDost ड्राइवर और ट्रक मालिक को स्वतंत्र मैकेनिक से जोड़ता है। मरम्मत मैकेनिक करता है और काम की ज़िम्मेदारी उसी की है।'],
      ['दाम', 'मदद मांगने से पहले अंदाज़ा दिखता है। जांच के बाद मैकेनिक पूरा अनुमान भेजता है। आपकी या मालिक की मंज़ूरी के बाद ही काम शुरू होता है। 20 प्रतिशत से ज़्यादा बढ़ने पर नई मंज़ूरी लगती है।'],
      ['भुगतान', 'काम की पुष्टि के बाद आप Cashfree Payments से ऑनलाइन (UPI, कार्ड या नेट बैंकिंग) भुगतान करते हैं या मैकेनिक को नकद देते हैं। ऑनलाइन भुगतान न हो तो मैकेनिक को सीधे UPI कर सकते हैं। ऑनलाइन आए पैसे में से कमीशन काटकर मैकेनिक का हिस्सा हम उन्हें देते हैं। मैकेनिक मज़दूरी, आने के खर्च और रात के खर्च पर हमें कमीशन देता है।'],
      ['मैकेनिक', 'मैकेनिक को सही दस्तावेज़ देने, काम और पार्ट्स की फोटो लेने और असली बिल देने होते हैं। गलत दस्तावेज़, असुरक्षित काम या बुरे व्यवहार पर खाता रोका जा सकता है।'],
      ['संदेश और व्यवहार', 'संदेश, आवाज़ और फोटो सिर्फ मरम्मत के काम के लिए हैं। गाली, धमकी, नफरत, अश्लील बातें, धोखाधड़ी, प्रचार, किसी और की निजी जानकारी और कोई भी गैरकानूनी बात मना है। काम के संदेश से आप किसी को ब्लॉक या रिपोर्ट कर सकते हैं। ब्लॉक के बाद आपस में संदेश और नया काम नहीं मिलता, चालू काम चलता रहता है। हमारी टीम हर रिपोर्ट देखती है। हम संदेश छिपा सकते हैं और खाता बंद कर सकते हैं।'],
      ['सुरक्षा', 'हम आपातकालीन सेवा नहीं हैं। चोट या आग हो तो पहले 112 पर कॉल करें। हाईवे मदद 1033 पर मिलती है।'],
      ['पहुंचने का समय', 'समय एक अंदाज़ा है। ट्रैफिक, मौसम और दूरी से बदल सकता है।'],
    ] },
  },
  refunds: {
    en: { title: 'Cancellations and refunds', description: 'When a visit fee applies and how to get help with a wrong bill or a repeat fault.', sections: [
      ['Cancelling', 'Cancelling is free until the mechanic sets off. After that, the visit fee applies, and the app shows the amount before you cancel.'],
      ['A wrong bill or a repeat fault', 'Open the job in the app and choose Report a problem, or call the helpline. Our team looks at the photos, bills and messages and tells both sides the decision.'],
      ['Getting money back', 'If you paid online, we send the refund to the same card, UPI ID or bank account you paid from. Your bank decides how soon it shows. If you paid the mechanic directly, the mechanic returns any money due. If our team decides in your favour, we follow up until it is settled.'],
    ] },
    hi: { title: 'रद्द करना और पैसे वापस', description: 'आने का खर्च कब लगता है, और गलत बिल या दोबारा खराबी पर मदद कैसे लें।', sections: [
      ['रद्द करना', 'मैकेनिक के निकलने तक रद्द करना मुफ्त है। उसके बाद आने का खर्च लगता है, और रद्द करने से पहले ऐप रकम दिखाता है।'],
      ['गलत बिल या वही खराबी', 'ऐप में काम खोलकर शिकायत करें चुनें, या हेल्पलाइन पर कॉल करें। टीम फोटो, बिल और संदेश देखकर दोनों को फैसला बताती है।'],
      ['पैसे वापस', 'ऑनलाइन भुगतान किया हो तो पैसे उसी कार्ड, UPI आईडी या बैंक खाते में लौटते हैं जिससे दिए थे। कितने दिन लगेंगे, यह आपके बैंक पर है। मैकेनिक को सीधे दिए हों तो बकाया पैसा मैकेनिक लौटाता है। फैसला आपके हक में हो तो निपटने तक हमारी टीम साथ रहती है।'],
    ] },
  },
  'delete-account': {
    en: { title: 'Delete your account', description: 'How to delete your MechanicDost or MechanicDost Partner account and what happens to your data.', sections: [
      ['In the app', 'Open MechanicDost or MechanicDost Partner, go to Profile and choose Delete account. Finish any open job first.'],
      ['Without the app', 'Call our helpline from your registered mobile number and ask us to delete the account. We check that the number is yours first.'],
      ['What is deleted', 'Your name, mobile number, email address and sign-in, location, ID documents, profile photo and garage address.'],
      ['What is kept', 'Bills and payment records stay for as long as tax law requires, without your name or number in your account.'],
    ] },
    hi: { title: 'अपना खाता हटाएं', description: 'MechanicDost या MechanicDost Partner का खाता कैसे हटाएं और आपकी जानकारी का क्या होता है।', sections: [
      ['ऐप से', 'MechanicDost या MechanicDost Partner खोलें, प्रोफाइल में जाएं और खाता हटाएं चुनें। पहले चालू काम पूरा कर लें।'],
      ['बिना ऐप के', 'अपने रजिस्टर्ड मोबाइल नंबर से हेल्पलाइन पर कॉल करके खाता हटाने को कहें। हम पहले पक्का करते हैं कि नंबर आपका है।'],
      ['क्या हटता है', 'आपका नाम, मोबाइल नंबर, ईमेल और साइन इन, लोकेशन, पहचान पत्र, प्रोफाइल फोटो और गैराज का पता।'],
      ['क्या रहता है', 'बिल और भुगतान का रिकॉर्ड टैक्स कानून के हिसाब से रहता है। खाते में आपका नाम या नंबर नहीं रहता।'],
    ] },
  },
};
