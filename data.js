'use strict';
/*
  كل البيانات الوهمية هنا. عدّلها أو استبدلها بالبيانات الحقيقية ثم أعد تشغيل السيرفر.
  إحداثيات الخريطة على لوحة عرضها 360 وارتفاعها 520 (x من اليسار، y من الأعلى).
*/

module.exports = {
  restaurant: {
    name: 'إيفيليا',
    address: 'حلب، الموكامبو، بجانب مسبح الاتحاد',
    phone: '+963946100111',
    map: 'https://maps.google.com/?q=36.21642,37.12402',
  },

  // مواعيد الحجز (بالدقائق من منتصف الليل)
  hours: {
    firstSlot: 12 * 60,     // أول موعد 12:00
    lastSlot: 23 * 60,      // آخر موعد 23:00
    step: 30,               // كل نصف ساعة
    duration: 120,          // مدة الجلسة
    daysAhead: 14,          // الحجز المسبق حتى أسبوعين
    timeZone: 'Asia/Damascus',
  },

  // رمز الموظف لتسجيل الوصول. غيّره قبل أي استخدام حقيقي.
  staffPin: process.env.STAFF_PIN || '1234',

  addons: [
    { id: 'screen',  label: 'شاشة عرض' },
    { id: 'coffee',  label: 'ضيافة قهوة عند الوصول' },
    { id: 'flowers', label: 'تنسيق ورد على الطاولة' },
  ],

  // photo = اسم الصورة في public/img (مقاس 480×600)
  zones: {
    hall:    { name: 'الصالة الرئيسية', photo: 'hall',    desc: 'قلب المطعم، بين الأعمدة الذهبية والإضاءة الدافئة.' },
    window:  { name: 'واجهة النوافذ',   photo: 'window',  desc: 'إطلالة على المدينة من خلف الواجهة الزجاجية.' },
    terrace: { name: 'التراس',          photo: 'terrace', desc: 'جلسة في الهواء الطلق على أطراف الحديقة.' },
    garden:  { name: 'الحديقة',         photo: 'terrace', desc: 'بين الأشجار والنافورة، تحت أضواء معلّقة.' },
    vip:     { name: 'قاعة VIP',        photo: 'vip',     desc: 'خصوصية كاملة لعشاء عمل أو مناسبة عائلية.' },
    meeting: { name: 'قاعة الاجتماعات', photo: 'meeting', desc: 'طاولة لعشرة أشخاص مع شاشة عرض.' },
    quiet:   { name: 'الصالة الهادئة',  photo: 'quiet',   desc: 'هدوء للعمل أو لحديث طويل.' },
  },

  // المساحات: الأدوار داخل المبنى، والجلسات الخارجية بجانبه
  // level: رقم الدور (0 الأرضي)، outdoor: مساحة مفتوحة تُرسم بجانب المبنى
  floors: [
    {
      id: 'ground',
      name: 'الدور الأرضي',
      short: 'الأرضي',
      icon: 'ground',
      level: 0,
      // المساحات المرسومة على الخريطة
      rooms: [
        { x: 12, y: 12, w: 336, h: 496, label: 'الصالة الرئيسية', labelY: 238 },
      ],
      // نوافذ (خطوط على الجدران)
      windows: [[36, 12, 150, 12], [210, 12, 324, 12], [348, 50, 348, 300], [12, 50, 12, 300]],
      doors:   [{ x: 156, y: 508, w: 48, label: 'المدخل' }, { x: 160, y: 12, w: 40, label: '' }],
      props: [
        { type: 'counter', x: 22, y: 448, w: 100, h: 34, label: 'الكاشير' },
        { type: 'stairs',  x: 262, y: 436, w: 74, h: 60, label: 'للأول' },
        { type: 'column',  x: 118, y: 238 },
        { type: 'column',  x: 244, y: 238 },
        { type: 'plant',   x: 30,  y: 412 },
        { type: 'plant',   x: 330, y: 412 },
      ],
      tables: [
        { id: 'W1', zone: 'window', shape: 'square', x: 62,  y: 66, seats: 4, features: ['view', 'power'] },
        { id: 'W2', zone: 'window', shape: 'square', x: 130, y: 66, seats: 4, features: ['view'] },
        { id: 'W3', zone: 'window', shape: 'square', x: 230, y: 66, seats: 4, features: ['view'] },
        { id: 'W4', zone: 'window', shape: 'square', x: 298, y: 66, seats: 4, features: ['view', 'power'] },

        { id: 'H1', zone: 'hall', shape: 'rect', x: 76,  y: 158, w: 62, h: 30, seats: 6, features: [] },
        { id: 'H2', zone: 'hall', shape: 'round', x: 181, y: 160, seats: 4, features: [] },
        { id: 'H3', zone: 'hall', shape: 'rect', x: 286, y: 158, w: 62, h: 30, seats: 6, features: ['power'] },
        { id: 'H4', zone: 'hall', shape: 'square', x: 62,  y: 322, seats: 4, features: [] },
        { id: 'H5', zone: 'hall', shape: 'rect', x: 181, y: 326, w: 90, h: 32, seats: 8, features: [] },
        { id: 'H6', zone: 'hall', shape: 'square', x: 298, y: 322, seats: 4, features: [] },
        { id: 'H7', zone: 'hall', shape: 'round', x: 181, y: 420, seats: 2, features: [] },
      ],
    },
    {
      id: 'first',
      name: 'الدور الأول',
      short: 'الأول',
      icon: 'first',
      level: 1,
      rooms: [
        { x: 12,  y: 12,  w: 190, h: 200, label: 'قاعة VIP' },
        { x: 202, y: 12,  w: 146, h: 200, label: 'قاعة الاجتماعات' },
        { x: 12,  y: 212, w: 336, h: 296, label: 'الصالة الهادئة' },
      ],
      windows: [[12, 50, 12, 180], [238, 12, 312, 12], [12, 260, 12, 450], [348, 260, 348, 420]],
      doors:   [{ x: 130, y: 212, w: 44, label: '' }, { x: 244, y: 212, w: 44, label: '' }],
      props: [
        { type: 'stairs', x: 262, y: 436, w: 74, h: 60, label: 'للأرضي' },
        { type: 'screen', x: 248, y: 15,  w: 54, h: 5 },
        { type: 'plant',  x: 30,  y: 30 },
        { type: 'plant',  x: 30,  y: 488 },
      ],
      tables: [
        { id: 'V1', zone: 'vip', shape: 'rect', x: 108, y: 80,  w: 90, h: 34, seats: 8, features: ['private', 'quiet', 'power'] },
        { id: 'V2', zone: 'vip', shape: 'round', x: 108, y: 162, seats: 4, features: ['private', 'quiet'] },

        { id: 'M1', zone: 'meeting', shape: 'rect', x: 275, y: 118, w: 46, h: 124, seats: 10, features: ['private', 'quiet', 'power', 'screen'] },

        { id: 'Q1', zone: 'quiet', shape: 'round', x: 66,  y: 268, seats: 2, features: ['quiet', 'view', 'power'] },
        { id: 'Q2', zone: 'quiet', shape: 'square', x: 181, y: 268, seats: 4, features: ['quiet', 'power'] },
        { id: 'Q3', zone: 'quiet', shape: 'round', x: 296, y: 268, seats: 2, features: ['quiet', 'view'] },
        { id: 'Q4', zone: 'quiet', shape: 'square', x: 66,  y: 362, seats: 4, features: ['quiet', 'view', 'power'] },
        { id: 'Q5', zone: 'quiet', shape: 'rect', x: 228, y: 362, w: 62, h: 30, seats: 6, features: ['quiet', 'power'] },
        { id: 'Q6', zone: 'quiet', shape: 'round', x: 90,  y: 450, seats: 2, features: ['quiet'] },
        { id: 'Q7', zone: 'quiet', shape: 'square', x: 190, y: 450, seats: 4, features: ['quiet'] },
      ],
    },
    {
      id: 'outdoor',
      name: 'الجلسات الخارجية',
      short: 'الخارجية',
      icon: 'outdoor',
      level: 0,
      outdoor: true,
      rooms: [
        { x: 12, y: 12,  w: 336, h: 236, label: 'الحديقة', outdoor: true, lawn: true, labelY: 32 },
        { x: 12, y: 248, w: 336, h: 260, label: 'التراس', outdoor: true, labelY: 268 },
      ],
      windows: [],
      // باب التراس يقابل باب الصالة الخلفي
      doors:   [{ x: 160, y: 508, w: 40, label: 'إلى الصالة' }],
      // أضواء معلقة فوق الجلسات
      lights: [[24, 128, 336, 128], [24, 352, 336, 352]],
      props: [
        { type: 'tree',      x: 36,  y: 40 },
        { type: 'tree',      x: 324, y: 40 },
        { type: 'tree',      x: 36,  y: 222 },
        { type: 'tree',      x: 324, y: 222 },
        { type: 'fountain',  x: 180, y: 120 },
        { type: 'plant',     x: 30,  y: 488 },
        { type: 'plant',     x: 330, y: 488 },
      ],
      tables: [
        { id: 'G1', zone: 'garden', shape: 'round', x: 82,  y: 84,  seats: 4, features: ['open', 'quiet'] },
        { id: 'G2', zone: 'garden', shape: 'round', x: 278, y: 84,  seats: 4, features: ['open', 'quiet'] },
        { id: 'G3', zone: 'garden', shape: 'round', x: 82,  y: 172, seats: 2, features: ['open'] },
        { id: 'G4', zone: 'garden', shape: 'rect',  x: 278, y: 172, w: 62, h: 30, seats: 6, features: ['open'] },

        { id: 'T1', zone: 'terrace', shape: 'round',  x: 70,  y: 306, seats: 2, features: ['open'] },
        { id: 'T2', zone: 'terrace', shape: 'round',  x: 144, y: 306, seats: 2, features: ['open'] },
        { id: 'T3', zone: 'terrace', shape: 'square', x: 222, y: 306, seats: 4, features: ['open'] },
        { id: 'T4', zone: 'terrace', shape: 'round',  x: 296, y: 306, seats: 2, features: ['open'] },
        { id: 'T5', zone: 'terrace', shape: 'rect',   x: 104, y: 410, w: 62, h: 30, seats: 6, features: ['open', 'power'] },
        { id: 'T6', zone: 'terrace', shape: 'rect',   x: 256, y: 410, w: 62, h: 30, seats: 6, features: ['open'] },
      ],
    },
  ],

  // أسماء المميزات كما تظهر للعميل
  features: {
    quiet: 'هادئة',
    power: 'مقبس كهرباء',
    private: 'خصوصية',
    screen: 'شاشة عرض',
    view: 'على النافذة',
    open: 'في الهواء الطلق',
  },

  // حجوزات وهمية تتكرر كل يوم حتى تظهر الخريطة ممتلئة جزئياً: [رقم الطاولة، وقت البداية بالدقائق]
  demoBusy: [
    ['T3', 19 * 60], ['T1', 20 * 60], ['G2', 20 * 60], ['T5', 19 * 60 + 30], ['G4', 21 * 60], ['W1', 13 * 60], ['W1', 20 * 60], ['W2', 19 * 60 + 30],
    ['W4', 21 * 60], ['H1', 14 * 60], ['H2', 20 * 60], ['H3', 19 * 60], ['H5', 20 * 60 + 30],
    ['H6', 13 * 60 + 30], ['H4', 21 * 60 + 30], ['V1', 20 * 60], ['V2', 15 * 60],
    ['M1', 12 * 60], ['M1', 17 * 60], ['Q1', 18 * 60], ['Q4', 19 * 60], ['Q5', 16 * 60], ['Q2', 21 * 60],
  ],
};
