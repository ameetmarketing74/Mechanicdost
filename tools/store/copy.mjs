/** Every word of both Play Store listings. `node render.mjs` turns this into text files and pictures.
 *  In `shots`: app picture, sign text, and if needed a box to circle in marigold. */
export const LOCALES = { en: 'en-IN', hi: 'hi-IN' };

export const COPY = {
  driver: {
    en: {
      title: 'MechanicDost: Truck Mechanic',
      short: 'Truck breakdown on the highway? Get a truck mechanic near you, tracked live.',
      full: `Truck broken down on the highway? MechanicDost finds a truck mechanic near you. Press SOS, tap a picture of the fault, and mechanics near your truck get an alert. When one accepts, you see who is coming and follow them on the map until they reach you.

Made for truck drivers and truck owners in India, in Hindi and English.

FOR TRUCK DRIVERS
• One SOS button. Your location is sent with the request.
• Tap a picture to show the fault: tyre, engine, battery, brake, clutch, electrical or overheating. Not sure? There is a button for that too.
• Add a photo or a voice note instead of typing.
• See the mechanic's name, photo, garage and distance before they arrive.
• Call or message the mechanic from the app.
• Give the arrival code only when the mechanic is standing in front of you.
• See an itemised estimate for labour, parts and visit fee. Work starts only after it is approved.
• Check the repair first, then pay the bill online by UPI, card or net banking, or pay the mechanic in cash.
• Get a proper repair bill and send it to the truck owner in two taps. Ask them to pay the mechanic, pay you back, or only keep it.
• When the mechanic gives a repair warranty, it is saved with the bill. If the same fault comes back in that time, we call the same mechanic first, and their labour is free.

FOR TRUCK OWNERS AND FLEETS
• Add your trucks and drivers in one place.
• Get a mechanic for any of your trucks, even when you are far away.
• Set an approval limit. You are asked before the spending goes above it.
• Choose preferred mechanics, who get priority for your trucks.
• Receive repair bills from your drivers, pay them online, or mark them paid.
• Keep insurance, fitness, PUC, permit, road tax and RC dates for every truck. The app reminds you before a paper expires.
• Keep a service record and get reminded of the next service.
• See repair costs and stopped hours for each truck, and share them as a PDF or an Excel file.

WHILE YOU WAIT
• Safety steps for stopping on the highway.
• Quick buttons for 112 (police and ambulance) and 1033 (highway help).
• Share a live link of the job with your owner or family.
• Find diesel, a dhaba, a puncture shop or a hospital near you in your maps app.
• Add the e-way bill expiry time and the app reminds you.
• Weak internet? The app keeps trying to send your request.

MECHANICS WHOSE ID IS CHECKED
A mechanic can take jobs only after our team has checked a photo ID and an address proof. After the repair you can rate the work, and report a problem if the fault comes back or the bill is wrong.

WHERE IT WORKS
We are starting with the Delhi to Jaipur highway and adding more stretches. If no mechanic near you is free, our team tries to find one by phone.

Are you a truck mechanic? Look for our other app, MechanicDost Partner.

MechanicDost is not an emergency service. If someone is hurt or there is a fire, call 112 first. Names, jobs, times and ratings in the pictures are examples.`,
      shots: [
        ['b-repair-01-home', 'Truck broken down?\nPress SOS'],
        ['b-repair-08-mechanic-on-the-way', 'See your mechanic\ncoming on the map'],
        ['f-owner-13-approve', 'No work starts\nwithout your yes'],
        ['b-repair-17-sent-to-owner', 'Send the bill\nto the truck owner', [8, 324, 396, 76]],
        ['f-owner-06-truck-papers', 'Reminders before\ntruck papers expire'],
        ['b-repair-03-fault', 'Tap the picture.\nNo typing needed'],
        ['f-owner-05-trucks-and-drivers', 'Owners: all trucks\nin one place'],
        ['d-live-01-mechanic-on-the-way', 'E-way bill time\nalways in view', [8, 760, 396, 82]],
      ],
      alt: ['Driver home screen with a red SOS button and pictures of truck faults', 'Map with the mechanic on the way to the truck and the arrival code', 'Repair estimate waiting for approval, with Approve and Reject buttons', 'Repair bill with a 30-day warranty, marked as sent to the truck owner', 'Insurance, fitness, PUC and permit dates of one truck, with days left', 'Eight pictures to choose the fault, from tyre to overheating', 'List of trucks and drivers for a truck owner', 'Mechanic on the way, with time left on the e-way bill'],
      feature: 'Truck breakdown?\nGet highway help',
      video: { title: 'MechanicDost: find a truck mechanic on the highway', description: 'See how MechanicDost works when a truck breaks down on the highway: press SOS, choose the fault, follow the mechanic on the map, approve the estimate, send the bill to the owner, and get moving again.\n\nIn Hindi and English, for truck drivers and truck owners in India. Names, times and ratings are examples.', captions: { scene: 'Truck broken down\non the highway?', home: 'Press SOS', safety: 'Is everyone safe?', fault: 'Tap what is wrong', search: 'Nearby mechanics\nget an alert', way: 'Follow the mechanic\non the map', arrived: 'They check the truck\nand take photos', approve: 'You approve\nthe estimate first', repair: 'Then the repair\nstarts', bill: 'Send the bill\nto the truck owner', end: 'Help on the highway,\nin Hindi and English' } },
    },
    hi: {
      title: 'MechanicDost: ट्रक मैकेनिक',
      short: 'हाईवे पर ट्रक खराब? पास का ट्रक मैकेनिक बुलाएं और उसे नक्शे पर आते देखें।',
      full: `हाईवे पर ट्रक खराब हो गया? MechanicDost आपके पास का ट्रक मैकेनिक ढूंढता है। SOS दबाएं, खराबी की तस्वीर चुनें, और आपके ट्रक के पास के मैकेनिक को खबर जाएगी। जो मैकेनिक काम लेगा, उसका नाम और फोटो दिखेगा और आप उसे नक्शे पर आते हुए देख सकेंगे।

भारत के ट्रक ड्राइवर और ट्रक मालिक के लिए, हिंदी और English में।

ट्रक ड्राइवर के लिए
• एक SOS बटन। लोकेशन अपने-आप जाती है।
• तस्वीर दबाकर खराबी बताएं: टायर, इंजन, बैटरी, ब्रेक, क्लच, बिजली या गर्म होना। पता नहीं? उसका भी बटन है।
• लिखने की जगह फोटो डालें या बोलकर बताएं।
• मैकेनिक के पहुंचने से पहले उसका नाम, फोटो, गैराज और दूरी देखें।
• ऐप से ही कॉल करें या संदेश भेजें।
• पहुंचने का कोड तभी बताएं जब मैकेनिक सामने हो।
• मज़दूरी, पार्ट्स और आने के खर्च का पूरा अनुमान देखें। मंज़ूरी के बाद ही काम शुरू होता है।
• पहले काम जांचें, फिर बिल ऑनलाइन दें (UPI, कार्ड या नेट बैंकिंग) या मैकेनिक को नकद दें।
• मरम्मत का पक्का बिल पाएं और दो टैप में ट्रक मालिक को भेजें। उनसे कहें कि मैकेनिक को पैसे दें, आपको लौटाएं, या सिर्फ हिसाब में रखें।
• मैकेनिक मरम्मत की वारंटी दे तो वह बिल के साथ रहती है। उस समय में वही खराबी लौटे तो पहले उसी मैकेनिक को बुलाते हैं और उसकी मज़दूरी नहीं लगती।

ट्रक मालिक और ट्रांसपोर्टर के लिए
• सारे ट्रक और ड्राइवर एक जगह जोड़ें।
• दूर बैठकर भी अपने किसी भी ट्रक के लिए मैकेनिक बुलाएं।
• मंज़ूरी की सीमा तय करें। उससे ऊपर के खर्च पर पहले आपसे पूछा जाएगा।
• पसंदीदा मैकेनिक चुनें, आपके ट्रक के काम में उन्हें प्राथमिकता मिलेगी।
• ड्राइवर के भेजे मरम्मत के बिल देखें, ऑनलाइन पैसे दें या भुगतान दर्ज करें।
• हर ट्रक का बीमा, फिटनेस, PUC, परमिट, रोड टैक्स और RC की तारीख रखें। कागज़ खत्म होने से पहले ऐप याद दिलाएगा।
• सर्विस का रिकॉर्ड रखें और अगली सर्विस की याद पाएं।
• हर ट्रक का खर्च और रुका समय देखें, PDF या Excel में भेजें।

रुकते समय
• हाईवे पर सुरक्षित रुकने के आसान तरीके।
• 112 (पुलिस, एम्बुलेंस) और 1033 (हाईवे मदद) के बटन।
• मालिक या परिवार को काम का लाइव लिंक भेजें।
• पास का डीज़ल पंप, ढाबा, पंचर की दुकान या अस्पताल अपने मैप्स ऐप में ढूंढें।
• ई-वे बिल खत्म होने का समय डालें, ऐप याद दिलाएगा।
• इंटरनेट कमज़ोर है? ऐप आपकी मांग भेजने की कोशिश करता रहता है।

पहचान पत्र जांचे हुए मैकेनिक
फोटो पहचान पत्र और पते का सबूत जांचने के बाद ही मैकेनिक को काम मिलता है। मरम्मत के बाद रेटिंग दें। वही खराबी लौट आए या बिल गलत हो तो ऐप में शिकायत करें।

कहां चलता है
हम दिल्ली से जयपुर हाईवे से शुरू कर रहे हैं और आगे के रास्ते जोड़ रहे हैं। पास में कोई मैकेनिक खाली न हो तो हमारी टीम फोन करके ढूंढने की कोशिश करती है।

आप ट्रक मैकेनिक हैं? हमारा दूसरा ऐप MechanicDost Partner देखें।

MechanicDost आपातकालीन सेवा नहीं है। चोट लगी हो या आग हो तो पहले 112 पर कॉल करें। तस्वीरों में दिखे नाम, काम, समय और रेटिंग सिर्फ उदाहरण हैं।`,
      shots: [
        ['b-repair-01-home', 'ट्रक खराब?\nSOS दबाएं'],
        ['b-repair-08-mechanic-on-the-way', 'मैकेनिक को नक्शे पर\nआते हुए देखें'],
        ['f-owner-13-approve', 'आपकी मंज़ूरी के बाद\nही काम शुरू'],
        ['b-repair-17-sent-to-owner', 'ट्रक मालिक को\nबिल भेजें', [8, 324, 396, 76]],
        ['f-owner-06-truck-papers', 'कागज़ खत्म होने से\nपहले याद दिलाए'],
        ['b-repair-03-fault', 'तस्वीर दबाएं,\nलिखना नहीं पड़ेगा'],
        ['f-owner-05-trucks-and-drivers', 'मालिक के सारे ट्रक\nएक जगह'],
        ['d-live-01-mechanic-on-the-way', 'ई-वे बिल का समय\nहमेशा सामने', [8, 760, 396, 82]],
      ],
      alt: ['ड्राइवर की होम स्क्रीन, लाल SOS बटन और खराबी की तस्वीरें', 'नक्शे पर ट्रक की ओर आता मैकेनिक और पहुंचने का कोड', 'मंज़ूरी के लिए रुका खर्च का अनुमान', '30 दिन की वारंटी वाला मरम्मत का बिल, जो मालिक को भेज दिया गया है', 'एक ट्रक के बीमा, फिटनेस, PUC और परमिट की तारीखें', 'खराबी चुनने के लिए आठ तस्वीरें, टायर से गर्म होने तक', 'मालिक के ट्रक और ड्राइवर की सूची', 'रास्ते में मैकेनिक और ई-वे बिल का बचा समय'],
      feature: 'हाईवे पर ट्रक खराब?\nमदद पास है',
      video: { title: 'MechanicDost: हाईवे पर ट्रक मैकेनिक कैसे बुलाएं', description: 'हाईवे पर ट्रक खराब हो जाए तो MechanicDost कैसे काम करता है: SOS दबाएं, खराबी चुनें, मैकेनिक को नक्शे पर देखें, खर्च मंज़ूर करें, मालिक को बिल भेजें और फिर से चल पड़ें।\n\nभारत के ट्रक ड्राइवर और ट्रक मालिक के लिए, हिंदी और English में। नाम, समय और रेटिंग उदाहरण हैं।', captions: { scene: 'हाईवे पर\nट्रक खराब?', home: 'SOS दबाएं', safety: 'सब सुरक्षित हैं?', fault: 'खराबी चुनें', search: 'पास के मैकेनिक को\nखबर जाती है', way: 'मैकेनिक को नक्शे पर\nआते देखें', arrived: 'वह ट्रक जांचकर\nफोटो लेता है', approve: 'पहले आप खर्च\nमंज़ूर करते हैं', repair: 'फिर मरम्मत\nशुरू होती है', bill: 'ट्रक मालिक को\nबिल भेजें', end: 'हाईवे पर मदद,\nहिंदी और English में' } },
    },
  },
  mechanic: {
    en: {
      title: 'MechanicDost Partner: Jobs',
      short: 'Truck mechanic jobs near you. Take repair work, make bills, track payments.',
      full: `Are you a truck mechanic on or near a highway? MechanicDost Partner brings truck repair jobs near you to your phone. Go online, and when a truck breaks down nearby your phone rings. You see the fault, the distance and what you can earn before you say yes.

Made for truck mechanics, tyre shops, auto electricians and garages in India, in Hindi and English.

GET REPAIR JOBS NEAR YOU
• Go online with one button when you want work. Go offline any time.
• A loud full-screen alert shows the fault, the truck and the distance.
• Take the job or say not this one. The choice is yours.
• Choose what you repair: tyre, engine, battery, brake, clutch, electrical, overheating.
• Choose how far you will travel, your working hours, and whether you work at night.
• Going on holiday? Set the date and jobs stop until then.

DO THE JOB WITH CONFIDENCE
• Get directions to the truck, and call or message the driver.
• Enter the driver's arrival code to show you have reached.
• Send an itemised estimate for labour and parts. Work starts after it is approved.
• Keep photos of the fault, the finished work and the part bills, so there is less argument later.
• Emergency button and safety check while you are out on the highway.

MAKE BILLS ON YOUR PHONE
• Make a clean bill for every job, with parts, labour, discount and repair warranty. Add GST if you have a GST number.
• Make bills for your own customers too, with no commission.
• Your bill book shows who has paid and who still has to pay. Share a bill or send a reminder.

ONLINE OR CASH, WITH A CLEAR ACCOUNT
• Customers pay for app jobs online by UPI, card or net banking, or give you cash.
• Money paid online comes to MechanicDost first. Your share, less commission, is then sent to you, and the app shows what you are owed.
• See today's, this week's and this month's earnings, add your expenses, and see what is left.
• Commission is charged on labour, visit and night fees, never on parts. Every charge is listed in the app.

BUILD YOUR NAME
• Customers rate your work, and your ratings show on your profile.
• Short guides on good photos, fair pricing and highway safety.

HOW TO JOIN
1. Sign in with Google and add your mobile number.
2. Add your garage, your skills, your tools and the trucks you know.
3. Add a photo ID and an address proof. Jobs start after our team approves them.

LOCATION
The app uses your location while you are online, to find jobs near you. The customer sees it only while you are on the way to their job.

WHERE IT WORKS
We are starting with the Delhi to Jaipur highway and adding more stretches. The number of jobs depends on breakdowns near you, so we do not promise a fixed income.

Do you drive or own a truck? Look for our other app, MechanicDost.

Names, jobs, times and ratings in the pictures are examples.`,
      shots: [
        ['b-repair-02-job-alert', 'Your phone rings\nfor nearby jobs'],
        ['b-repair-01-online', 'Go online when\nyou want work'],
        ['b-repair-04-on-the-way', 'Get directions\nto the truck'],
        ['b-repair-07-estimate', 'Send the estimate\nfrom your phone'],
        ['c-daily-05-own-bill', 'Make a clean bill\nfor any customer'],
        ['c-daily-03-bill-book', 'See who has paid\nand who has not'],
        ['c-daily-10-skills', 'Only the work\nyou know'],
        ['c-daily-11-hours', 'Your hours,\nyour choice'],
      ],
      alt: ['New job alert with the fault, distance and time to reach', 'Mechanic home screen showing that they are online', 'Map with the route from the mechanic to the truck', 'Form for an itemised estimate of labour and parts', 'A finished bill with garage name, work, parts and repair warranty', 'Bill book with paid and unpaid bills', 'Pictures to choose which truck faults you repair', 'Work hours, night work and holiday settings'],
      feature: 'Truck repair jobs\nnear you',
      video: { title: 'MechanicDost Partner: truck repair jobs near you', description: 'See how truck mechanics get highway repair jobs with MechanicDost Partner: go online, take a job, reach the truck, send the estimate, repair it, make the bill, and get paid online or in cash.\n\nIn Hindi and English, for truck mechanics in India. Names, times and ratings are examples.', captions: { scene: 'Truck mechanic\non the highway?', home: 'Go online', alert: 'Your phone rings\nfor nearby jobs', way: 'Get directions\nto the truck', code: 'Enter the\narrival code', check: 'Check the fault,\ntake a photo', estimate: 'Send the estimate\nfor approval', repair: 'Repair, and\nkeep photos', bill: 'Make the bill\non your phone', done: 'Work done.\nPaid online or in cash', end: 'Highway repair jobs,\nin Hindi and English' } },
    },
    hi: {
      title: 'MechanicDost Partner: ट्रक काम',
      short: 'ट्रक मैकेनिक के लिए पास का काम। मरम्मत करें, बिल बनाएं, हिसाब रखें।',
      full: `आप हाईवे पर या उसके पास ट्रक मैकेनिक हैं? MechanicDost Partner आपके पास के ट्रक मरम्मत के काम सीधे फोन पर लाता है। ऑनलाइन जाएं, और पास में ट्रक खराब होते ही आपका फोन बजेगा। काम लेने से पहले खराबी, दूरी और आपकी कमाई दिखती है।

भारत के ट्रक मैकेनिक, टायर की दुकान, ऑटो इलेक्ट्रीशियन और गैराज के लिए, हिंदी और English में।

पास का काम पाएं
• काम चाहिए तो एक बटन से ऑनलाइन जाएं। जब चाहें ऑफलाइन हो जाएं।
• तेज़ आवाज़ के साथ पूरी स्क्रीन पर खराबी, ट्रक और दूरी दिखती है।
• काम लें या मना करें। फैसला आपका।
• जो आता है वही चुनें: टायर, इंजन, बैटरी, ब्रेक, क्लच, बिजली, गर्म होना।
• कितनी दूर जाएंगे, किस समय और रात में काम करेंगे या नहीं, सब आप तय करें।
• छुट्टी पर हैं? तारीख डालें, तब तक काम नहीं आएगा।

भरोसे के साथ काम करें
• ट्रक तक का रास्ता देखें, ड्राइवर को कॉल या संदेश करें।
• पहुंचने पर ड्राइवर का कोड डालें।
• मज़दूरी और पार्ट्स का पूरा अनुमान भेजें। मंज़ूरी के बाद काम शुरू करें।
• खराबी, पूरे काम और पार्ट्स के बिल की फोटो रखें, ताकि बाद में झगड़ा कम हो।
• हाईवे पर रहते हुए आपातकाल बटन और सुरक्षा की जांच।

फोन पर बिल बनाएं
• हर काम का साफ बिल बनाएं, जिसमें पार्ट्स, मज़दूरी, छूट और मरम्मत की वारंटी हो। GST नंबर हो तो GST भी जोड़ें।
• अपने ग्राहकों का बिल भी बनाएं, बिना कमीशन।
• बिल बुक में देखें किसने पैसे दिए और किसके बाकी हैं। बिल शेयर करें या याद दिलाएं।

ऑनलाइन या नकद, साफ हिसाब
• ऐप के काम का पैसा ग्राहक ऑनलाइन (UPI, कार्ड या नेट बैंकिंग) या नकद देता है।
• ऑनलाइन पैसा पहले MechanicDost के पास आता है। फिर कमीशन काटकर आपका हिस्सा आपको भेजा जाता है, और कितना मिलना है यह ऐप में दिखता है।
• आज, इस हफ्ते और इस महीने की कमाई देखें, खर्च जोड़ें और जानें कि कितना बचा।
• कमीशन मज़दूरी, आने के खर्च और रात के खर्च पर लगता है, पार्ट्स पर नहीं। हर कमीशन ऐप में लिखा रहता है।

अपना नाम बनाएं
• ग्राहक आपके काम को रेटिंग देते हैं, जो आपकी प्रोफाइल पर दिखती है।
• सही फोटो, सही दाम और हाईवे सुरक्षा की छोटी सीख।

कैसे जुड़ें
1. Google से साइन इन करें और अपना मोबाइल नंबर डालें।
2. गैराज, हुनर, औज़ार और जिन ट्रकों पर काम आता है वह जोड़ें।
3. एक फोटो पहचान पत्र और पते का सबूत डालें। हमारी टीम की मंज़ूरी के बाद काम आने लगेगा।

लोकेशन
ऑनलाइन रहने पर ऐप पास का काम ढूंढने के लिए आपकी लोकेशन लेता है। ग्राहक उसे तभी देखता है जब आप उसके काम पर जा रहे हों।

कहां चलता है
हम दिल्ली से जयपुर हाईवे से शुरू कर रहे हैं और आगे के रास्ते जोड़ रहे हैं। काम कितना मिलेगा, यह आपके पास खराब होने वाले ट्रकों पर है। हम तय कमाई का वादा नहीं करते।

आप ट्रक चलाते हैं या ट्रक मालिक हैं? हमारा दूसरा ऐप MechanicDost देखें।

तस्वीरों में दिखे नाम, काम, समय और रेटिंग सिर्फ उदाहरण हैं।`,
      shots: [
        ['b-repair-02-job-alert', 'पास का काम आते ही\nफोन बजेगा'],
        ['b-repair-01-online', 'काम चाहिए?\nऑनलाइन जाएं'],
        ['b-repair-04-on-the-way', 'ट्रक तक का\nसीधा रास्ता'],
        ['b-repair-07-estimate', 'फोन से ही\nअनुमान भेजें'],
        ['c-daily-05-own-bill', 'हर ग्राहक का\nसाफ बिल बनाएं'],
        ['c-daily-03-bill-book', 'किसने पैसे दिए,\nकिसके बाकी'],
        ['c-daily-10-skills', 'जो काम आता है\nवही मिलेगा'],
        ['c-daily-11-hours', 'समय आपका,\nमर्ज़ी आपकी'],
      ],
      alt: ['नए काम की खबर, खराबी, दूरी और पहुंचने का समय', 'मैकेनिक की होम स्क्रीन, ऑनलाइन', 'नक्शे पर मैकेनिक से ट्रक तक का रास्ता', 'मज़दूरी और पार्ट्स के अनुमान का फॉर्म', 'गैराज के नाम, काम, पार्ट्स और वारंटी वाला तैयार बिल', 'बिल बुक, जिसमें मिले और बाकी पैसे दिखते हैं', 'आप क्या ठीक करते हैं, यह चुनने की तस्वीरें', 'काम का समय, रात का काम और छुट्टी'],
      feature: 'ट्रक मरम्मत का काम\nआपके पास',
      video: { title: 'MechanicDost Partner: ट्रक मैकेनिक के लिए पास का काम', description: 'MechanicDost Partner से हाईवे पर काम कैसे मिलता है: ऑनलाइन जाएं, काम लें, ट्रक तक पहुंचें, अनुमान भेजें, मरम्मत करें, बिल बनाएं और ऑनलाइन या नकद पैसे पाएं।\n\nभारत के ट्रक मैकेनिक के लिए, हिंदी और English में। नाम, समय और रेटिंग उदाहरण हैं।', captions: { scene: 'हाईवे के\nट्रक मैकेनिक?', home: 'ऑनलाइन जाएं', alert: 'पास का काम आते ही\nफोन बजेगा', way: 'ट्रक तक का\nरास्ता देखें', code: 'पहुंचने का\nकोड डालें', check: 'खराबी जांचें,\nफोटो लें', estimate: 'मंज़ूरी के लिए\nअनुमान भेजें', repair: 'मरम्मत करें,\nफोटो रखें', bill: 'फोन पर ही\nबिल बनाएं', done: 'काम पूरा।\nपैसे ऑनलाइन या नकद', end: 'हाईवे का काम,\nहिंदी और English में' } },
    },
  },
};

/**
 * Demo amounts are hidden, because the rates in the app are placeholders.
 * [x, y, width, height, kind] in app units (412 x 892). The ink inside the box is found by the code.
 * A key that ends in @hi is used for Hindi, where the layout differs.
 * bar: a plain bar replaces the amount. first / last: a button keeps only its first or last word.
 */
const rows = (...ys) => ys.map((y) => [280, y, 102, 26, 'bar']);
export const HIDE = {
  driver: {
    'f-owner-13-approve': [...rows(272, 303, 334, 380), [205, 838, 150, 34, { en: 'first', hi: 'last' }]],
    'b-repair-10-estimate': [[60, 264, 325, 28, 'bar'], ...rows(332, 363, 394, 440), [205, 838, 150, 34, { en: 'first', hi: 'last' }]],
    'b-repair-12-repair-in-progress': rows(272, 303, 334, 380),
    'b-repair-17-sent-to-owner': rows(100, 131, 162, 193, 239),
  },
  mechanic: {
    'b-repair-01-online': [[95, 448, 150, 30, 'bar'], [290, 450, 95, 24, 'bar']],
    'b-repair-02-job-alert': [[60, 449, 292, 38, 'bar']],
    'b-repair-07-estimate': [[30, 84, 130, 32, 'bar'], [18, 134, 200, 22, 'bar'], [157, 266, 65, 26, 'bar'], [319, 266, 53, 26, 'bar'], [45, 394, 130, 25, 'bar'], [300, 466, 83, 26, 'bar'], [300, 619, 83, 25, 'bar'], [300, 792, 100, 26, 'bar']],
    'b-repair-10-photos-and-bill': [[30, 536, 100, 20, 'bar'], ...rows(688, 719, 750, 795)],
    'b-repair-10-photos-and-bill@hi': [[30, 515, 100, 20, 'bar'], ...rows(667, 698, 729, 776)],
    'b-repair-12-make-the-bill': [...rows(57, 78, 109, 155), [30, 351, 100, 26, 'bar'], [300, 792, 100, 26, 'bar']],
    'b-repair-12-make-the-bill@hi': [...rows(88, 119, 150, 196), [30, 392, 100, 26, 'bar'], [300, 792, 100, 26, 'bar']],
    'b-repair-16-job-complete': rows(507, 538, 569, 600, 646),
    'c-daily-03-bill-book': [[25, 109, 120, 30, 'bar'], [200, 109, 120, 30, 'bar'], ...[238, 353, 468, 583, 698].map((y) => [310, y, 77, 26, 'bar'])],
    // The phone number is made up, but it could belong to someone.
    'c-daily-05-own-bill': [[25, 155, 150, 18, 'bar'], ...[299, 330, 380].map((y) => [280, y, 98, 26, 'bar'])],
  },
};
export const hidden = (app, name, lang) => HIDE[app][`${name}@${lang}`] ?? HIDE[app][name];
