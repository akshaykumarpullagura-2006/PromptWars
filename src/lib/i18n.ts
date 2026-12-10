import type { LanguageCode } from './domain/types';

export function formatSimTime(hours: number): string {
  const day = Math.floor(hours / 24) + 1;
  const hh = Math.floor(hours % 24);
  const mm = Math.floor((hours % 1) * 60);
  return `Day ${day}, ${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`;
}

export interface Translations {
  appTitle: string;
  appSubtitle: string;
  loadingWeather: string;
  liveWeather: string;
  weatherOffline: string;
  cycloneDrillOn: string;
  reliefRequests: string;
  intakeHint: string;
  requestPlaceholder: string;
  sendRequest: string;
  fieldReporterMode: string;
  phoneOptional: string;
  useGps: string;
  orders: string;
  noOrders: string;
  whyThisPlan: string;
  hideReasoning: string;
  moveToFront: string;
  approveAirdrop: string;
  overrideDispatch: string;
  agentActivity: string;
  impactSoFar: string;
  peopleReached: string;
  ordersDelivered: string;
  avgResponse: string;
  midTripReplans: string;
  riskyLegsAvoided: string;
  trucksMoving: string;
  warehouses: string;
  trucks: string;
  auditLog: string;
  simulatedBanner: string;
  runDemo: string;
  cycloneDrill: string;
  floodRoad: string;
  breakTruck: string;
  emptyWarehouse: string;
  restock: string;
  reset: string;
  signIn: string;
  signOut: string;
  fallbackBadge: string;
  needsClarification: string;
  roadClear: string;
  roadRisky: string;
  roadClosed: string;
  truckRoute: string;
  tabRequests: string;
  tabMap: string;
  tabAgents: string;
}

export const I18N: Record<LanguageCode, Translations> = {
  en: {
    appTitle: 'ReliefSwarm',
    appSubtitle:
      'Five AI agents coordinate relief for Telangana & Andhra Pradesh. When a road floods, the plan heals itself.',
    loadingWeather: 'Loading weather',
    liveWeather: 'Live weather from Open-Meteo',
    weatherOffline: 'Weather feed offline, using defaults',
    cycloneDrillOn: 'Cyclone drill on (SIMULATED)',
    reliefRequests: 'Relief requests',
    intakeHint:
      'Type a request in Telugu, Hindi, English, or romanised Telugu. The Intake agent turns it into an order.',
    requestPlaceholder: 'Example: ఖమ్మంలో నీరు లేదు, 40 మంది ఉన్నారు',
    sendRequest: 'Send request',
    fieldReporterMode: 'Field reporter details (GPS / Phone)',
    phoneOptional: 'Phone (hashed, never logged)',
    useGps: 'Attach GPS',
    orders: 'Orders',
    noOrders: 'No requests yet. Tap an example above, type your own, or press Run 40s demo.',
    whyThisPlan: 'Why this plan?',
    hideReasoning: 'Hide reasoning',
    moveToFront: 'Move to front',
    approveAirdrop: 'Approve airdrop',
    overrideDispatch: 'Override dispatch',
    agentActivity: 'Agent activity',
    impactSoFar: 'Impact so far',
    peopleReached: 'people reached',
    ordersDelivered: 'orders delivered',
    avgResponse: 'average response',
    midTripReplans: 'mid-trip re-plans',
    riskyLegsAvoided: 'risky legs avoided',
    trucksMoving: 'trucks moving',
    warehouses: 'Warehouses',
    trucks: 'Trucks',
    auditLog: 'Coordinator audit log',
    simulatedBanner: 'SIMULATED CHAOS MODE — Not real emergency data',
    runDemo: 'Run 40s demo',
    cycloneDrill: 'Cyclone drill',
    floodRoad: 'Flood a road',
    breakTruck: 'Break a truck',
    emptyWarehouse: 'Empty a warehouse',
    restock: 'Restock',
    reset: 'Reset',
    signIn: 'Sign in',
    signOut: 'Sign out',
    fallbackBadge: 'Rule-based fallback used',
    needsClarification: 'Needs clarification',
    roadClear: 'Road clear',
    roadRisky: 'Road risky',
    roadClosed: 'Road closed',
    truckRoute: 'Truck route',
    tabRequests: 'Requests',
    tabMap: 'Live Map',
    tabAgents: 'Agents & Stock',
  },
  te: {
    appTitle: 'రిలీఫ్‌స్వార్మ్ (ReliefSwarm)',
    appSubtitle: 'తెలంగాణ మరియు ఆంధ్రప్రదేశ్ విపత్తు సహాయక చర్యలను ఐదు ఏజెంట్లు సమన్వయం చేస్తాయి.',
    loadingWeather: 'వాతావరణం లోడ్ అవుతోంది',
    liveWeather: 'Open-Meteo నుండి ప్రత్యక్ష వాతావరణం',
    weatherOffline: 'వాతావరణ ఫీడ్ ఆఫ్‌లైన్',
    cycloneDrillOn: 'తుఫాను డ్రిల్ ఆన్ (నమూనా)',
    reliefRequests: 'సహాయక అభ్యర్థనలు',
    intakeHint: 'తెలుగు, హిందీ లేదా ఇంగ్లీష్‌లో సందేశం పంపండి.',
    requestPlaceholder: 'ఉదాహరణ: ఖమ్మంలో నీరు లేదు, 40 మంది ఉన్నారు',
    sendRequest: 'అభ్యర్థన పంపండి',
    fieldReporterMode: 'ఫీల్డ్ రిపోర్టర్ వివరాలు (GPS / ఫోన్)',
    phoneOptional: 'ఫోన్ నంబర్ (హాష్ చేయబడుతుంది)',
    useGps: 'GPS జతచేయండి',
    orders: 'ఆర్డర్లు',
    noOrders: 'ఇంకా అభ్యర్థనలు లేవు. పై ఉదాహరణను నొక్కండి లేదా టైప్ చేయండి.',
    whyThisPlan: 'ఈ ప్లాన్ ఎందుకు?',
    hideReasoning: 'కారణం దాచు',
    moveToFront: 'ముందుకు జరుపు',
    approveAirdrop: 'ఎయిర్‌డ్రాప్ ఆమోదించు',
    overrideDispatch: 'డిస్పాచ్ మార్చు',
    agentActivity: 'ఏజెంట్ కార్యకలాపాలు',
    impactSoFar: 'ఇప్పటివరకు ప్రభావం',
    peopleReached: 'ప్రజలకు చేరింది',
    ordersDelivered: 'డెలివరీ అయిన ఆర్డర్లు',
    avgResponse: 'సగటు సమయం',
    midTripReplans: 'మార్గమధ్యలో రీ-ప్లాన్లు',
    riskyLegsAvoided: 'తప్పించిన ప్రమాదకర మార్గాలు',
    trucksMoving: 'తిరుగుతున్న ట్రక్కులు',
    warehouses: 'గిడ్డంగులు',
    trucks: 'ట్రక్కులు',
    auditLog: 'ఆడిట్ లాగ్',
    simulatedBanner: 'నమూనా (SIMULATED) మోడ్ — నిజమైన అత్యవసర డేటా కాదు',
    runDemo: '40 సెకన్ల డెమో',
    cycloneDrill: 'తుఫాను డ్రిల్',
    floodRoad: 'రోడ్డు ముంచండి',
    breakTruck: 'ట్రక్కు పాడుచేయండి',
    emptyWarehouse: 'గిడ్డంగి ఖాళీ చేయండి',
    restock: 'రీస్టాక్',
    reset: 'రీసెట్',
    signIn: 'సైన్ ఇన్',
    signOut: 'సైన్ అవుట్',
    fallbackBadge: 'రూల్-బేస్డ్ ఫాల్‌బ్యాక్ ఉపయోగించబడింది',
    needsClarification: 'స్పష్టత అవసరం',
    roadClear: 'రోడ్డు సురక్షితం',
    roadRisky: 'ప్రమాదకరం',
    roadClosed: 'రోడ్డు మూసివేయబడింది',
    truckRoute: 'ట్రక్కు మార్గం',
    tabRequests: 'అభ్యర్థనలు',
    tabMap: 'లైవ్ మ్యాప్',
    tabAgents: 'ఏజెంట్లు & స్టాక్',
  },
  hi: {
    appTitle: 'रिलीफस्वार्म (ReliefSwarm)',
    appSubtitle: 'तेलंगाना और आंध्र प्रदेश में पाँच AI एजेंट आपदा राहत का समन्वय करते हैं।',
    loadingWeather: 'मौसम लोड हो रहा है',
    liveWeather: 'Open-Meteo से लाइव मौसम',
    weatherOffline: 'मौसम फ़ीड ऑफ़लाइन',
    cycloneDrillOn: 'चक्रवात ड्रिल चालू (सिमुलेटेड)',
    reliefRequests: 'राहत अनुरोध',
    intakeHint: 'तेलुगु, हिंदी या अंग्रेजी में संदेश लिखें।',
    requestPlaceholder: 'उदाहरण: राजमहेंद्रवरम में बाढ़ में फंसे 25 लोग, बोट चाहिए',
    sendRequest: 'अनुरोध भेजें',
    fieldReporterMode: 'फील्ड रिपोर्टर विवरण (GPS / फ़ोन)',
    phoneOptional: 'फ़ोन नंबर (हैश किया जाएगा)',
    useGps: 'GPS जोड़ें',
    orders: 'ऑर्डर',
    noOrders: 'अभी कोई अनुरोध नहीं है। ऊपर दिए गए उदाहरण पर टैप करें।',
    whyThisPlan: 'यह योजना क्यों?',
    hideReasoning: 'कारण छिपाएं',
    moveToFront: 'आगे बढ़ाएं',
    approveAirdrop: 'एयरड्रॉप स्वीकृत करें',
    overrideDispatch: 'डिस्पैच बदलें',
    agentActivity: 'एजेंट गतिविधि',
    impactSoFar: 'अब तक का प्रभाव',
    peopleReached: 'लोगों तक मदद पहुंची',
    ordersDelivered: 'डिलीवर किए गए ऑर्डर',
    avgResponse: 'औसत समय',
    midTripReplans: 'रास्ते में री-प्लान',
    riskyLegsAvoided: 'बचाए गए जोखिम भरे मार्ग',
    trucksMoving: 'चल रहे ट्रक',
    warehouses: 'गोदाम',
    trucks: 'ट्रक',
    auditLog: 'ऑडिट लॉग',
    simulatedBanner: 'सिमुलेटेड (SIMULATED) मोड — वास्तविक आपातकालीन डेटा नहीं',
    runDemo: '40 सेकंड डेमो',
    cycloneDrill: 'चक्रवात ड्रिल',
    floodRoad: 'सड़क पर बाढ़',
    breakTruck: 'ट्रक खराब करें',
    emptyWarehouse: 'गोदाम खाली करें',
    restock: 'रीस्टॉक',
    reset: 'रीसेट',
    signIn: 'साइन इन',
    signOut: 'साइन आउट',
    fallbackBadge: 'नियम-आधारित फ़ॉलबैक उपयोग किया गया',
    needsClarification: 'स्पष्टीकरण आवश्यक',
    roadClear: 'सड़क साफ़',
    roadRisky: 'जोखिम भरा मार्ग',
    roadClosed: 'सड़क बंद',
    truckRoute: 'ट्रक मार्ग',
    tabRequests: 'अनुरोध',
    tabMap: 'लाइव मैप',
    tabAgents: 'एजेंट और स्टॉक',
  },
};

