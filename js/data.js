/* =========================================================================
   SAMPLE TOURS – SITE CONTENT & SETTINGS
   Edit this file to change texts, prices, links, photos and numbers.
   Admin edits are stored as overrides on top of this file (see the admin panel).
   ========================================================================= */

const U = (id, w = 1200) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=75`;

window.SITE_DATA = {
  /* ---------- Company / contact ---------- */
  company: {
    name: 'Sample Tours',
    slogan: 'LUV the Way You Travel',
    tagline: 'Travel with Heart, Arrive with Smile.',
    sub: 'YOUR WORLD, YOUR WAY',
    footerSlogan: 'Luv the Way You Travel',
    email: 'admin@example.com',
    staffEmail: 'staff@example.com',
    hours: 'Mon – Sat 09:00 ~ 21:00 (Sydney Time)',
    copyright: '© 2020–2026 Sample Tours. All rights reserved.',
  },

  /* ---------- Messenger links (replace with real IDs) ---------- */
  messengers: {
    whatsapp: { name: 'WhatsApp', label: 'WhatsApp (English)', url: 'https://wa.me/61400000000' },
    kakao:    { name: 'KakaoTalk', label: 'KakaoTalk (한국어)', url: 'https://pf.kakao.com/_exampletours/chat' },
    zalo:     { name: 'Zalo', label: 'Zalo (Tiếng Việt)', url: 'https://zalo.me/0900000000' },
    line:     { name: 'LINE', label: 'Line (English)', url: 'https://line.me/R/ti/p/@exampletours' },
  },

  /* ---------- Social (replace with real accounts) ---------- */
  social: {
    facebook: 'https://www.facebook.com/exampletours',
    instagram: 'https://www.instagram.com/exampletours',
    youtube: 'https://www.youtube.com/@exampletours',
    tiktok: 'https://www.tiktok.com/@exampletours',
  },

  /* ---------- Affiliate partners (add your affiliate IDs) ---------- */
  affiliate: {
    skyscanner: { base: 'https://www.skyscanner.com.au/transport/flights', associateId: '' },
    tripadvisor: { base: 'https://www.tripadvisor.com.au/Search', partnerId: '' },
    klook: { base: 'https://www.klook.com/en-AU/search/result/', aid: '' },
  },

  /* ---------- Hero (videos to be attached) ----------
     Drop files into assets/video/ as hero-1.mp4 … hero-8.mp4 (720p, < 5MB, muted).
     Until a video exists, its poster photo is shown instead. */
  hero: {
    intervalMs: 3000,
    bgm: 'assets/audio/bgm.mp3', // soft jazz, commercial licence required. Missing file = button hidden.
    slides: [
      { video: 'assets/video/hero-1.mp4', poster: U('1493976040374-85c8e12f0c0e', 1600) }, // Kyoto
      { video: 'assets/video/hero-2.mp4', poster: U('1528127269322-539801943592', 1600) }, // Ha Long Bay
      { video: 'assets/video/hero-3.mp4', poster: U('1538485399081-7191377e8241', 1600) }, // Seoul
      { video: 'assets/video/hero-4.mp4', poster: U('1537996194471-e657df975ab4', 1600) }, // Bali
      { video: 'assets/video/hero-5.mp4', poster: U('1528164344705-47542687000d', 1600) }, // Mt Fuji
      { video: 'assets/video/hero-6.mp4', poster: U('1470004914212-05527e49370b', 1600) }, // Taipei
      { video: 'assets/video/hero-7.mp4', poster: U('1525625293386-3f8f99389edd', 1600) }, // Singapore
      { video: 'assets/video/hero-8.mp4', poster: U('1506973035872-a4ec16b8e8d9', 1600) }, // Sydney
    ],
  },

  /* ---------- "guests booked yesterday" ----------
     mode 'random' = daily number between min and max (same for everyone that day).
     mode 'fixed'  = always show `value`.  mode 'off' = hide.
     ⚠ ACL: advertised numbers should reflect real data. */
  guests: { mode: 'random', min: 500, max: 1500, value: 1321 },

  /* ---------- Stats – keep these backed by real data ---------- */
  stats: [
    { value: 50, suffix: 'K+', label: 'COMPLETED BOOKINGS', icon: 'check' },
    { value: 20, suffix: 'K+', label: 'ACTIVE USERS', icon: 'users' },
    { value: 4.9, suffix: '★', label: 'AVERAGE RATING', icon: 'star', decimals: 1 },
    { value: 10, suffix: '+', label: 'LANGUAGES SUPPORTED', icon: 'globe' },
  ],

  /* ---------- Why Choose Us ---------- */
  why: [
    { icon: 'layers', title: 'Complete all bookings in one go', text: 'Book flights, hotels, tours, airport transfers, taxis and tickets all in one go.' },
    { icon: 'gift', title: 'Sample Point', text: 'Earn points on every Tour, Airport Transfer and Cab bookings.' },
    { icon: 'bolt', title: 'Easy Booking', text: 'Book in just a few taps. Simple, fast, hassle-free.' },
    { icon: 'shield', title: 'Secure Payments', text: 'All transactions are encrypted and processed through trusted gateways.' },
  ],

  /* ---------- Services ---------- */
  services: [
    { id: 'airport', title: 'Airport Transfer', text: 'Private & comfortable rides from the airport to your hotel.', img: U('1464037866556-6812c9d1c72e', 900) },
    { id: 'tour', title: 'Private Driver Tour', text: 'Your own car and driver – go anywhere, at your pace.', img: 'assets/img/service-private-tour.png' },
    { id: 'cab', title: 'Book My Cab', text: 'Quick city rides arranged by chat with our team.', img: U('1449965408869-eaa3f722e40d', 900) },
    { id: 'flight', title: 'Flight', text: 'Compare flights from hundreds of airlines.', img: U('1436491865332-7a61a109cc05', 900) },
    { id: 'hotel', title: 'Hotel', text: 'Hotels & resorts for every budget.', img: U('1566073771259-6a8506099945', 900) },
    { id: 'ticket', title: 'Tickets', text: 'Attractions, theme parks and activities.', img: U('1513407030348-c983a97b98d8', 900) },
  ],

  /* ---------- Regions ---------- */
  regions: [
    { id: 'asia', name: 'Asia', img: U('1528164344705-47542687000d', 700), desc: 'From Tokyo neon to Bali beaches – airport transfers and private drivers across East & South East Asia.' },
    { id: 'europe', name: 'Europe', img: U('1467269204594-9661b134dd2b', 700), desc: 'Paris, London, Rome, Zurich and more – arrive relaxed with a driver waiting for you.' },
    { id: 'oceania', name: 'Oceania', img: U('1523482580672-f109ba8cb9be', 700), desc: 'Sydney, Melbourne, Gold Coast and New Zealand – our home region.' },
    { id: 'north-america', name: 'North America', img: U('1485871981521-5b1fd3805eee', 700), desc: 'San Francisco, Los Angeles, New York, Vancouver and Toronto.' },
    { id: 'middle-east', name: 'Middle East', img: U('1512453979798-5ea266f8880c', 700), desc: 'Dubai, Abu Dhabi, Doha, Istanbul and Riyadh in comfort.' },
  ],

  /* ---------- Countries & airports ---------- */
  countries: [
    { id: 'japan', name: 'Japan', flag: '🇯🇵', region: 'asia', sub: 'East Asia', cur: 'JPY', onsite: 3000, img: 'assets/img/dest-japan.png',
      airports: [['NRT','Narita','Tokyo'],['HND','Haneda','Tokyo'],['NGO','Chubu','Nagoya'],['FUK','Fukuoka','Fukuoka'],['HIJ','Hiroshima','Hiroshima'],['KIX','Kansai','Osaka'],['OKA','Naha','Okinawa'],['FSZ','Shizuoka','Shizuoka'],['CTS','Chitose','Sapporo']] },
    { id: 'korea', name: 'Korea', flag: '🇰🇷', region: 'asia', sub: 'East Asia', cur: 'KRW', onsite: 30000, img: 'assets/img/dest-korea.png',
      airports: [['ICN','Incheon','Seoul'],['GMP','Gimpo','Seoul'],['PUS','Gimhae','Busan'],['TAE','Daegu','Daegu'],['CJU','Jeju','Jeju']] },
    { id: 'china', name: 'China', flag: '🇨🇳', region: 'asia', sub: 'East Asia', cur: 'CNY', onsite: 150, img: 'assets/img/dest-china.png',
      airports: [['PEK','Beijing Capital','Beijing'],['PKX','Daxing','Beijing'],['SHA','Hongqiao','Shanghai'],['PVG','Pudong','Shanghai'],['TFU','Tianfu','Chengdu'],['CTU','Shuangliu','Chengdu'],['TAO','Qingdao','Qingdao'],['CKG','Chongqing','Chongqing'],['KMG','Kunming','Kunming'],['XMN','Xiamen','Xiamen'],['SZX','Shenzhen','Shenzhen'],['HGH','Hangzhou','Hangzhou'],['CAN','Guangzhou','Guangzhou']] },
    { id: 'taiwan', name: 'Taiwan', flag: '🇹🇼', region: 'asia', sub: 'East Asia', cur: 'TWD', onsite: 600, img: U('1470004914212-05527e49370b', 800),
      airports: [['TPE','Taoyuan','Taipei'],['TSA','Songshan','Taipei'],['RMQ','Taichung','Taichung'],['KHH','Kaohsiung','Kaohsiung']] },
    { id: 'thailand', name: 'Thailand', flag: '🇹🇭', region: 'asia', sub: 'South East Asia', cur: 'THB', onsite: 700, img: U('1508009603885-50cf7c579365', 800),
      airports: [['BKK','Suvarnabhumi','Bangkok'],['DMK','Don Mueang','Bangkok'],['CNX','Chiang Mai','Chiang Mai'],['HKT','Phuket','Phuket']] },
    { id: 'malaysia', name: 'Malaysia', flag: '🇲🇾', region: 'asia', sub: 'South East Asia', cur: 'MYR', onsite: 80, img: U('1596422846543-75c6fc197f07', 800),
      airports: [['KUL','KLIA','Kuala Lumpur'],['SZB','Subang','Kuala Lumpur']] },
    { id: 'indonesia', name: 'Indonesia', flag: '🇮🇩', region: 'asia', sub: 'South East Asia', cur: 'IDR', onsite: 200000, img: U('1537996194471-e657df975ab4', 800),
      airports: [['CGK','Jakarta','Jakarta'],['DPS','Denpasar','Bali']] },
    { id: 'philippines', name: 'Philippines', flag: '🇵🇭', region: 'asia', sub: 'South East Asia', cur: 'PHP', onsite: 1000, img: U('1518509562904-e7ef99cdcc86', 800),
      airports: [['MNL','Manila','Manila'],['CEB','Cebu','Cebu']] },
    { id: 'australia', name: 'Australia', flag: '🇦🇺', region: 'oceania', sub: 'Oceania', cur: 'AUD', onsite: 30, img: U('1506973035872-a4ec16b8e8d9', 800),
      airports: [['SYD','Sydney','Sydney'],['MEL','Melbourne','Melbourne'],['OOL','Gold Coast','Gold Coast'],['PER','Perth','Perth']], extraCities: ['Brisbane'] },
    { id: 'new-zealand', name: 'New Zealand', flag: '🇳🇿', region: 'oceania', sub: 'Oceania', cur: 'NZD', onsite: 30, img: U('1507699622108-4be3abd695ad', 800),
      airports: [['AKL','Auckland','Auckland'],['CHC','Christchurch','Christchurch']] },
    { id: 'usa', name: 'USA', flag: '🇺🇸', region: 'north-america', sub: 'North America', cur: 'USD', onsite: 20, img: U('1501594907352-04cda38ebc29', 800),
      airports: [['SFO','San Francisco','San Francisco'],['LAX','Los Angeles','Los Angeles'],['JFK','New York JFK','New York'],['EWR','New York Newark','New York'],['SEA','Seattle','Seattle']] },
    { id: 'canada', name: 'Canada', flag: '🇨🇦', region: 'north-america', sub: 'North America', cur: 'CAD', onsite: 25, img: U('1559511260-66a654ae982a', 800),
      airports: [['YVR','Vancouver','Vancouver'],['YYZ','Toronto','Toronto']] },
    { id: 'france', name: 'France', flag: '🇫🇷', region: 'europe', sub: 'Europe', cur: 'EUR', onsite: 20, img: U('1502602898657-3e91760cbb34', 800),
      airports: [['CDG','Paris CDG','Paris']] },
    { id: 'germany', name: 'Germany', flag: '🇩🇪', region: 'europe', sub: 'Europe', cur: 'EUR', onsite: 20, img: U('1595867818082-083862f3d630', 800),
      airports: [['FRA','Frankfurt','Frankfurt'],['MUC','Munich','Munich']] },
    { id: 'uk', name: 'United Kingdom', flag: '🇬🇧', region: 'europe', sub: 'Europe', cur: 'GBP', onsite: 20, img: U('1513635269975-59663e0ac1ad', 800),
      airports: [['LHR','London Heathrow','London']] },
    { id: 'italy', name: 'Italy', flag: '🇮🇹', region: 'europe', sub: 'Europe', cur: 'EUR', onsite: 20, img: U('1552832230-c0197dd311b5', 800),
      airports: [['MXP','Milan Malpensa','Milan'],['FCO','Rome Fiumicino','Rome']] },
    { id: 'switzerland', name: 'Switzerland', flag: '🇨🇭', region: 'europe', sub: 'Europe', cur: 'CHF', onsite: 20, img: U('1530122037265-a5f1f91d3b99', 800),
      airports: [['ZRH','Zurich','Zurich']] },
    { id: 'uae', name: 'UAE', flag: '🇦🇪', region: 'middle-east', sub: 'Middle East', cur: 'AED', onsite: 80, img: U('1512453979798-5ea266f8880c', 800),
      airports: [['DXB','Dubai','Dubai'],['AUH','Abu Dhabi','Abu Dhabi']] },
    { id: 'qatar', name: 'Qatar', flag: '🇶🇦', region: 'middle-east', sub: 'Middle East', cur: 'QAR', onsite: 80, img: U('1551882547-ff40c63fe5fa', 800),
      airports: [['DOH','Doha','Doha']] },
    { id: 'turkey', name: 'Turkey', flag: '🇹🇷', region: 'middle-east', sub: 'Middle East', cur: 'TRY', onsite: 600, img: U('1524231757912-21f4fe3a7200', 800),
      airports: [['IST','Istanbul','Istanbul']] },
    { id: 'saudi-arabia', name: 'Saudi Arabia', flag: '🇸🇦', region: 'middle-east', sub: 'Middle East', cur: 'SAR', onsite: 80, img: U('1586724237569-f3d0c1dee8c6', 800),
      airports: [['RUH','Riyadh','Riyadh']] },
  ],

  /* City photos (optional – falls back to the country photo) */
  cityImg: {
    Tokyo: U('1540959733332-eab4deabeeaf', 800), Osaka: U('1590559899731-a382839e5549', 800), Seoul: U('1538485399081-7191377e8241', 800),
    Shanghai: U('1474181487882-5abf3f0ba6c2', 800), 'Kuala Lumpur': U('1596422846543-75c6fc197f07', 800), Melbourne: U('1514395462725-fb4566210144', 800),
    Brisbane: U('1566734904496-9309bb1798ae', 800), 'Los Angeles': U('1534190760961-74e8c1c5c3da', 800), 'New York': U('1496442226666-8d4d0e62e6e9', 800),
    Seattle: U('1502175353174-a7a70e73b362', 800), Toronto: U('1517090504586-fde19ea6066f', 800), Bali: U('1555400038-63f5ba517a47', 800),
  },

  /* Airport → destination choices.
     Not listed = "<City> City Centre", "<City> Hotels (city area)". ETC always added → Chat With Us. */
  airportDestinations: {
    NRT: ['Tokyo', 'Kyoto', 'Fuji mountain'],
    HND: ['Tokyo', 'Yokohama', 'Fuji mountain'],
    KIX: ['Osaka', 'Kyoto', 'Nara', 'Kobe'],
    ICN: ['Seoul', 'Incheon', 'Suwon'],
    BKK: ['Bangkok', 'Pattaya', 'Hua Hin'],
    DPS: ['Kuta / Seminyak', 'Ubud', 'Nusa Dua', 'Canggu'],
    SYD: ['Sydney CBD', 'Blue Mountains', 'Bondi'],
    OOL: ['Gold Coast', 'Brisbane', 'Byron Bay'],
  },

  /* Private Driver Tour hours offered on the homepage (admin → Booking tab can pick any of 4–14). */
  tourHours: [4, 6, 8, 10],

  /* Vehicles. price = Pay Now in AUD (deposit).
     Prices pending from Sample – edit here. Tour price = price × hours ÷ 4. */
  vehicles: [
    { id: 'sedan', name: 'Sedan or SUV', pax: 3, bags: 2, price: 30, desc: 'Comfortable for couples and small families.', models: 'Toyota Camry, Hyundai Sonata or similar', img: U('1617469767053-d3b523a0b982', 600) },
    { id: 'minivan', name: 'Minivan – 5', pax: 5, bags: 5, price: 45, desc: 'Great choice for a family or small group.', models: 'Kia Carnival or similar', img: 'assets/img/vehicle-minivan.svg' },
    { id: 'minibus10', name: 'Minibus – 10', pax: 10, bags: 10, price: 80, desc: 'Great choice for groups up to 10 travelers.', models: 'Toyota HiAce or similar', img: 'assets/img/vehicle-minibus10.png' },
    { id: 'minibus16', name: 'Minibus – 16', pax: 16, bags: 16, price: 110, desc: 'Ideal for larger groups and teams.', models: 'Mercedes Sprinter or similar', img: U('1544620347-c4fd4a3d5957', 600) },
  ],

  /* Payment methods */
  payments: ['Credit Card', 'PayPal', 'Apple Pay', 'Google Pay', 'Alipay', 'WeChat Pay'],
  /* Shown at checkout until the admin changes it (admin → Payments). PayPal is off until its
     provider is connected (supabase/functions/_shared/payments/paypal.ts).
     Demo vs live is decided by js/backend-config.js: no backend = demo, no real charge. */
  paymentMethodsEnabled: ['Credit Card', 'Apple Pay', 'Google Pay', 'Alipay', 'WeChat Pay'],

  /* Sample Point: 2% of AUD paid, shown as AUD × 1,000 */
  points: { rate: 0.02, displayMultiplier: 1000 },

  /* Refund policy */
  refund: [
    ['Up to 7 days before the service date', '80% refund of the prepaid amount'],
    ['4 – 6 days before the service date', '50% refund of the prepaid amount'],
    ['Within 3 days of the service date', 'No refund'],
  ],

  /* Currencies – display only, payment is processed in AUD.
     Approx. rates per 1 AUD – replace with a daily exchange-rate API. */
  currencies: {
    AED: 2.40, AUD: 1, BRL: 3.60, CAD: 0.90, CNY: 4.70, EUR: 0.60, GBP: 0.51, HKD: 5.10, IDR: 10500, INR: 55,
    JPY: 98, KRW: 900, MYR: 2.90, NZD: 1.10, PHP: 37, SGD: 0.86, THB: 22, TWD: 21, USD: 0.66, VND: 17000,
  },
};
