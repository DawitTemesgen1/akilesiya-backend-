/**
 * Official ዓምደ ሃይማኖት ሰንበት ት/ቤት ውስጠ ደንብ (መስከረም 2014 ዓ.ም) Preset Structure
 * Used as the 1-click preset for Amdehaymanot and as a customizable template for any Sunday School.
 */

const STAGE_GROUPS = [
  { code: 'dekikan', name_am: 'ደቂቃን', order: 1, grade_step2_approver: 'mikitil_sebsabi' },
  { code: 'hitsanat', name_am: 'ሕፃናት', order: 2, grade_step2_approver: 'mikitil_sebsabi' },
  { code: 'tadagi', name_am: 'ታዳጊ', order: 3, grade_step2_approver: 'sebsabi' },
  { code: 'wetat', name_am: 'ወጣት', order: 4, grade_step2_approver: 'sebsabi' },
  { code: 'golmasa', name_am: 'ጎልማሳ', order: 5, grade_step2_approver: 'sebsabi' },
  { code: 'kideme_gibi', name_am: 'ቅድመ ጊቢ ጉባኤ', order: 6, grade_step2_approver: 'sebsabi' },
  { code: 'atbiya_wetatoch', name_am: 'የአጥቢያ ወጣቶች', order: 7, grade_step2_approver: 'sebsabi' },
];

const SPIRITUAL_CLASSES = [
  'ቅድመ መደበኛ ሀ',
  'ቅድመ መደበኛ ለ',
  '1ኛ ክፍል',
  '2ኛ ክፍል',
  '3ኛ ክፍል',
  '4ኛ ክፍል',
  '5ኛ ክፍል',
  '6ኛ ክፍል',
  '7ኛ ክፍል',
  '8ኛ ክፍል',
  '9ኛ ክፍል',
  '10ኛ ክፍል',
  '11ኛ ክፍል',
  '12ኛ ክፍል',
];

const ATTENDANCE_TYPES_BY_DEPT = {
  mezmur: [
    { code: 'zimare_tinat', name_am: 'ዝማሬ ጥናት', is_custom: false },
    { code: 'awudemihiret', name_am: 'ዓውደ ምሕረት', is_custom: false },
    { code: 'atekalay_tinat', name_am: 'አጠቃላይ ጥናት', is_custom: false },
    { code: 'tsidat', name_am: 'ጽዳት', is_custom: false },
    { code: 'libis_ateba', name_am: 'ልብስ አጠባ', is_custom: false },
    { code: 'bealat_agelgilot', name_am: 'በዓላት አገልግሎት', is_custom: false },
  ],
  abalat_guday: [
    { code: 'ametawi_beal', name_am: 'ዓመታዊ በዓል', is_custom: false },
    { code: 'tekilala_gubae', name_am: 'ጠቅላላ ጉባኤ', is_custom: false },
    { code: 'special_custom', name_am: 'ልዩ መገኘት (ብጁ)', is_custom: true },
  ],
  tmhrt: [
    { code: 'class', name_am: 'መደበኛ ክፍል', is_custom: false },
    { code: 'silitena', name_am: 'ሥልጠና', is_custom: false },
    { code: 'abinet', name_am: 'አብነት ትምህርት', is_custom: false },
    { code: 'leyu_leyu', name_am: 'ልዩ ልዩ (ብጁ)', is_custom: true },
  ],
};

const WUSITE_DENIB_DEPARTMENTS = [
  {
    code: 'kutitir',
    name_am: 'ቁጥጥር ክፍል',
    article_ref: 'አንቀጽ ፳፱',
    is_oversight: 1,
    sort_order: 1,
    default_modules: ['AUDIT_READ', 'ALL_READ_ONLY', 'APPROVAL_INBOX', 'TRASH_RESTORE'],
    sub_departments: [
      { code: 'mikir_tegsats', name_am: 'የምክርና ተግሳጽ ንዑስ ክፍል' },
      { code: 'agelgilot_sinesirat', name_am: 'የአገልግሎት ሥነ-ሥርዓት ንዑስ ክፍል' },
      { code: 'kititil', name_am: 'የክትትል ንዑስ ክፍል' },
    ],
  },
  {
    code: 'abalat_guday',
    name_am: 'አባላት ጉዳይ ክፍል',
    article_ref: 'አንቀጽ ፴፪',
    is_oversight: 0,
    sort_order: 2,
    default_modules: ['MEMBERS', 'MEMBER_PDF', 'FAMILY', 'ATTENDANCE_ABALAT', 'DEVELOPMENT', 'PROFILE_SETUP', 'PLANS'],
    sub_departments: [
      { code: 'kititil', name_am: 'ክትትል ንዑስ ክፍል' },
      { code: 'gile_mahider', name_am: 'የአባላት መረጃ (ግለ ማህደር) ንዑስ ክፍል' },
      { code: 'teliko', name_am: 'ተልዕኮ ንዑስ ክፍል' },
      { code: 'tegbare_ed', name_am: 'ተግባረ ዕድ ንዑስ ክፍል' },
      { code: 'mikir_tegsats', name_am: 'ምክርና ተግሳፅ ንዑስ ክፍል' },
    ],
  },
  {
    code: 'tmhrt',
    name_am: 'ትምህርት ክፍል',
    article_ref: 'አንቀጽ ፳፫',
    is_oversight: 0,
    sort_order: 3,
    default_modules: ['GRADES_ACADEMIC', 'LEARNING_CONTENT', 'ATTENDANCE_TMHRT', 'PLANS'],
    sub_departments: [
      { code: 'sirate_tmhrt', name_am: 'ሥርዓተ ትምህርት ዝግጅትና ክትትል ንዑስ ክፍል' },
      { code: 'tmhrtawi_tsihuf', name_am: 'ትምህርታዊ ጽሑፎች ዝግጅት ንዑስ ክፍል' },
      { code: 'memhiran_mideba', name_am: 'የመምሕራን ምደባና ክትትል ንዑስ ክፍል' },
      { code: 'abinet_tmhrt', name_am: 'የአብነት ትምህርት ንዑስ ክፍል' },
      { code: 'silitena', name_am: 'የሥልጠና ንዑስ ክፍል' },
    ],
  },
  {
    code: 'mezmur',
    name_am: 'መዝሙር ክፍል',
    article_ref: 'አንቀጽ ፳፰',
    is_oversight: 0,
    sort_order: 4,
    default_modules: ['ATTENDANCE_MEZMUR', 'GRADES_MEZMUR', 'PLANS'],
    sub_departments: [
      { code: 'astegni', name_am: 'የመዝሙር ጥናት (አስጠኚ) ንዑስ ክፍል' },
      { code: 'mezmur_attendance', name_am: 'የአባላት ክትትል (አቴንዳስ) ንዑስ ክፍል' },
      { code: 'mezmur_mahider', name_am: 'የመዝሙር ማህደርና መዛግብት ንዑስ ክፍል' },
      { code: 'tselot', name_am: 'የጸሎት ንዑስ ክፍል' },
    ],
  },
  {
    code: 'library',
    name_am: 'ቤተ-መጽሐፍት ክፍል',
    article_ref: 'አንቀጽ ፴፫',
    is_oversight: 0,
    sort_order: 5,
    default_modules: ['LIBRARY', 'LEARNING_CONTENT', 'PLANS'],
    sub_departments: [
      { code: 'bete_mezagibt', name_am: 'ቤተ-መዛግብት ንዑስ ክፍል' },
      { code: 'misil_wedimts', name_am: 'ምስል ወድምፅ ንዑስ ክፍል' },
      { code: 'metsahift_asebasabi', name_am: 'መፅሐፍትን አሰባሳቢ ንዑስ ክፍል' },
    ],
  },
  {
    code: 'ginignunet',
    name_am: 'ግንኙነት ክፍል',
    article_ref: 'አንቀጽ ፳፯',
    is_oversight: 0,
    sort_order: 6,
    default_modules: ['POSTS', 'PLANS'],
    sub_departments: [
      { code: 'mereja_astedader', name_am: 'የመረጃ አስተዳደር ንዑስ ክፍል' },
      { code: 'hizb_ginignunet', name_am: 'ሕዝብ ግንኙነት ንዑስ ክፍል' },
      { code: 'debdabe_doc', name_am: 'ደብዳቤ እና ዶክመንቴሽን ንዑስ ክፍል' },
      { code: 'hitmet', name_am: 'የሕትመት ንዑስ ክፍል' },
    ],
  },
  {
    code: 'kine_tibeb',
    name_am: 'ኪነ-ጥበብ ክፍል',
    article_ref: 'አንቀጽ ፳፬',
    is_oversight: 0,
    sort_order: 7,
    default_modules: ['POSTS', 'PLANS'],
    sub_departments: [
      { code: 'sine_tsihuf', name_am: 'የሥነ ጽሑፍ ንዑስ ክፍል' },
      { code: 'tewnet', name_am: 'የተውኔት ንዑስ ክፍል' },
      { code: 'siil_tibebe_ed', name_am: 'የሥዕል እና ጥበበ-ዕድ ንዑስ ክፍል' },
      { code: 'gibat_zigijit', name_am: 'የግብዓት ዝግጅት ንዑስ ክፍል' },
    ],
  },
  {
    code: 'nibret',
    name_am: 'ንብረት ክፍል',
    article_ref: 'አንቀጽ ፳፭',
    is_oversight: 0,
    sort_order: 8,
    default_modules: ['PLANS'],
    sub_departments: [
      { code: 'nibret_astedader', name_am: 'የንብረት አስተዳደር ንዑስ ክፍል' },
      { code: 'kirs_tibeka', name_am: 'የቅርስ ጥበቃ ንዑስ ክፍል' },
    ],
  },
  {
    code: 'limat',
    name_am: 'ልማት ክፍል',
    article_ref: 'አንቀጽ ፳፮',
    is_oversight: 0,
    sort_order: 9,
    default_modules: ['PLANS'],
    sub_departments: [
      { code: 'muya_agelgilot', name_am: 'የሙያ አገልግሎት ንዑስ ክፍል' },
      { code: 'gebi_masgegna', name_am: 'የገቢ ማስገኛ ንዑስ ክፍል' },
      { code: 'shiyach_gebeya', name_am: 'የሽያጭና ገበያ ጥናት ንዑስ ክፍል' },
      { code: 'tsidat', name_am: 'ጽዳት ንዑስ ክፍል' },
    ],
  },
  {
    code: 'hisab',
    name_am: 'ሒሳብ ክፍል',
    article_ref: 'አንቀጽ ፴',
    is_oversight: 0,
    sort_order: 10,
    default_modules: ['PLANS'],
    sub_departments: [
      { code: 'hisab_shum', name_am: 'ሒሳብ ሹም ንዑስ ክፍል' },
      { code: 'genzeb_yazh', name_am: 'ገንዘብ ያዥ ንዑስ ክፍል' },
    ],
  },
  {
    code: 'meba_mestengido',
    name_am: 'መባና መስተንግዶ ክፍል',
    article_ref: 'አንቀጽ ፴፩',
    is_oversight: 0,
    sort_order: 11,
    default_modules: ['PLANS'],
    sub_departments: [
      { code: 'bego_adragot', name_am: 'የበጎ አድራጎት (ምግባረ ሠናይ) ንዑስ ክፍል' },
      { code: 'meba', name_am: 'መባ ንዑስ ክፍል' },
      { code: 'mestengido', name_am: 'መስተንግዶ ንዑስ ክፍል' },
      { code: 'bete_abraham', name_am: 'ቤተ-አብርሃም ንዑስ ክፍል' },
      { code: 'migib_zigijit', name_am: 'የምግብ ዝግጅት ንዑስ ክፍል' },
    ],
  },
];

module.exports = {
  STAGE_GROUPS,
  SPIRITUAL_CLASSES,
  ATTENDANCE_TYPES_BY_DEPT,
  WUSITE_DENIB_DEPARTMENTS,
};
