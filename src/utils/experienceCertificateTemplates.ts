import {
  CompanySettings,
  Employee,
  ExperienceCertificateData,
  ExperienceCertificateTemplateId,
  Language,
} from '../types';

export interface CertificateTemplateMeta {
  id: ExperienceCertificateTemplateId;
  nameBn: string;
  nameEn: string;
  descBn: string;
  accentHex: string;
  secondaryHex: string;
  badgeBg: string;
}

export const CERTIFICATE_TEMPLATES: CertificateTemplateMeta[] = [
  {
    id: 'corporate_wave',
    nameBn: 'মডার্ন ওয়েভ (আপনার ডেমো স্টাইল)',
    nameEn: 'Corporate Wave',
    descBn: 'নীল রিবন, ওয়েভ ফুটার ও গোল সিলসহ প্রফেশনাল লেটারহেড',
    accentHex: '#0a2e63',
    secondaryHex: '#0284c7',
    badgeBg: 'from-[#0a2e63] to-[#0284c7]',
  },
  {
    id: 'classic_gold',
    nameBn: 'ক্লাসিক গোল্ড ফ্রেম',
    nameEn: 'Classic Gold Frame',
    descBn: 'ডাবল সোনালি বর্ডার ও কর্নার নকশাসহ অভিজাত সনদ ডিজাইন',
    accentHex: '#1e293b',
    secondaryHex: '#b4832c',
    badgeBg: 'from-[#8c621c] to-[#d4af37]',
  },
  {
    id: 'minimal_executive',
    nameBn: 'মিনিমাল এক্সিকিউটিভ',
    nameEn: 'Minimal Executive',
    descBn: 'পরিচ্ছন্ন সাদা ক্যানভাস ও আধুনিক ভার্টিক্যাল বর্ডার ডিজাইন',
    accentHex: '#0f172a',
    secondaryHex: '#2563eb',
    badgeBg: 'from-[#0f172a] to-[#334155]',
  },
  {
    id: 'royal_emerald',
    nameBn: 'রয়্যাল এমারেল্ড',
    nameEn: 'Royal Emerald',
    descBn: 'সবুজ-এমারেল্ড হেডার ব্যান্ড ও গোল্ডেন হাইলাইট ডিজাইন',
    accentHex: '#065f46',
    secondaryHex: '#0d9488',
    badgeBg: 'from-[#064e3b] to-[#0f766e]',
  },
  {
    id: 'heritage_burgundy',
    nameBn: 'হেরিটেজ বারগান্ডি',
    nameEn: 'Heritage Burgundy',
    descBn: 'হালকা ক্রিম পেপার টোন ও রাজকীয় বারগান্ডি বর্ডার ডিজাইন',
    accentHex: '#6b1d2f',
    secondaryHex: '#9c7130',
    badgeBg: 'from-[#6b1d2f] to-[#9a2a44]',
  },
  {
    id: 'midnight_sapphire',
    nameBn: 'মিডনাইট স্যাফায়ার ও গোল্ড',
    nameEn: 'Midnight Sapphire',
    descBn: 'গাঢ় নেভি হেডার, সোনালি ট্রিম ও কর্পোরেট ফুটার ব্যান্ড',
    accentHex: '#0f2547',
    secondaryHex: '#c89b3c',
    badgeBg: 'from-[#0f2547] to-[#c89b3c]',
  },
  {
    id: 'teal_geometric',
    nameBn: 'টিল জিওমেট্রিক মডার্ন',
    nameEn: 'Teal Geometric',
    descBn: 'আধুনিক কোণাকুনি টিল ও মিন্ট নকশাসহ পরিচ্ছন্ন ডিজাইন',
    accentHex: '#0f766e',
    secondaryHex: '#0891b2',
    badgeBg: 'from-[#115e59] to-[#06b6d4]',
  },
  {
    id: 'indigo_ribbon',
    nameBn: 'ইন্ডিগো প্রস্টিজ রিবন',
    nameEn: 'Indigo Ribbon',
    descBn: 'ইন্ডিগো অ্যাওয়ার্ড রিবন ও পরিপাটি আধুনিক লেটারহেড',
    accentHex: '#312e81',
    secondaryHex: '#4f46e5',
    badgeBg: 'from-[#312e81] to-[#6366f1]',
  },
  {
    id: 'slate_classic',
    nameBn: 'স্লাট এক্সিকিউটিভ ক্লাসিক',
    nameEn: 'Slate Classic',
    descBn: 'চারকোল ও সিলভার ডাবল ফ্রেমের ফরমাল কর্পোরেট ডিজাইন',
    accentHex: '#1f2937',
    secondaryHex: '#64748b',
    badgeBg: 'from-[#111827] to-[#64748b]',
  },
];

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];

export function toBnDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

export function formatCertDate(dateStr: string | undefined, lang: Language): string {
  if (!dateStr) return lang === 'bn' ? '___________' : '___________';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parseInt(parts[0], 10);
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (isNaN(year) || isNaN(monthIdx) || isNaN(day) || monthIdx < 0 || monthIdx > 11) {
    return dateStr;
  }
  if (lang === 'bn') {
    return `${toBnDigits(day)} ${BN_MONTHS[monthIdx]} ${toBnDigits(year)}`;
  }
  return `${day} ${EN_MONTHS[monthIdx]} ${year}`;
}

export function calculateTenureLabel(
  fromDate: string | undefined,
  toDate: string | undefined,
  lang: Language
): string {
  if (!fromDate || !toDate) return '';
  const start = new Date(`${fromDate}T00:00:00`);
  const end = new Date(`${toDate}T00:00:00`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return '';

  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();
  let days = end.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthEnd = new Date(end.getFullYear(), end.getMonth(), 0);
    days += prevMonthEnd.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (lang === 'bn') {
    const parts: string[] = [];
    if (years > 0) parts.push(`${toBnDigits(years)} বছর`);
    if (months > 0) parts.push(`${toBnDigits(months)} মাস`);
    if (days > 0 || parts.length === 0) parts.push(`${toBnDigits(days)} দিন`);
    return parts.join(' ');
  }

  const parts: string[] = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'year' : 'years'}`);
  if (months > 0) parts.push(`${months} ${months === 1 ? 'month' : 'months'}`);
  if (days > 0 || parts.length === 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  return parts.join(', ');
}

export type RolePresetId = 'manager' | 'operator' | 'cutting_binding' | 'design_plate' | 'general';

export const ROLE_PRESET_LABELS: Record<RolePresetId, { bn: string; en: string }> = {
  manager: { bn: 'ম্যানেজার / অ্যাডমিন', en: 'Manager / Admin' },
  operator: { bn: 'অফসেট মেশিনম্যান', en: 'Machine Operator' },
  cutting_binding: { bn: 'কাটিং / বাইন্ডিং / সহকারী', en: 'Cutting / Binding / Helper' },
  design_plate: { bn: 'ডিজাইন / কম্পিউটার / প্লেট', en: 'Design / Pre-press / Plate' },
  general: { bn: 'সাধারণ কর্মচারী', en: 'General Press Staff' },
};

export function getResponsibilitiesPreset(preset: RolePresetId, lang: Language): string[] {
  if (lang === 'en') {
    switch (preset) {
      case 'manager':
        return [
          'Managing and coordinating daily administrative and operational activities.',
          'Coordinating and supervising staff members.',
          'Assisting with daily printing and production-related activities.',
          'Handling customer communication and service coordination.',
          'Maintaining business records, including income and expenditure records.',
          'Performing basic accounting, calculations, and financial record-keeping tasks.',
          'Using computer applications for office documentation and administrative work.',
          'Supporting graphic design and printing-related activities.',
        ];
      case 'operator':
        return [
          'Operating and maintaining offset printing machines safely and efficiently.',
          'Setting up plates, inks, blankets, and paper stock according to job orders.',
          'Ensuring accurate color registration, impression quality, and minimal wastage.',
          'Coordinating daily production schedules with managers and assistant operators.',
          'Monitoring press output, counter readings, and timely completion of print jobs.',
          'Performing routine machine cleaning, lubrication, and basic troubleshooting.',
          'Maintaining discipline, workplace safety, and quality standards.',
        ];
      case 'cutting_binding':
        return [
          'Operating paper cutting and finishing equipment with accuracy and care.',
          'Measuring, trimming, and stacking printed sheets and covers neatly.',
          'Assisting in folding, binding, counting, and packaging finished orders.',
          'Checking finished jobs for neatness, correct counts, and damage prevention.',
          'Handling paper stock, plates, and materials responsibly in the press floor.',
          'Supporting timely dispatch and delivery coordination for valued clients.',
        ];
      case 'design_plate':
        return [
          'Preparing press-ready artwork, book layouts, and cover designs accurately.',
          'Checking typography, color separation, margins, and bleed specifications.',
          'Coordinating plate setting (CTP/PS), proofs, and revision approvals.',
          'Maintaining organized digital archives of client books, jobs, and templates.',
          'Communicating professionally with customers regarding design corrections.',
          'Supporting daily printing production and quality control activities.',
        ];
      case 'general':
      default:
        return [
          'Performing assigned daily printing and press-related duties sincerely.',
          'Assisting senior operators, managers, and production teams when required.',
          'Handling paper, ink, plates, and finished materials carefully.',
          'Maintaining cleanliness, order, and workplace safety standards.',
          'Supporting timely completion and delivery of customer orders.',
        ];
    }
  }

  switch (preset) {
    case 'manager':
      return [
        'দৈনন্দিন প্রশাসনিক ও অপারেশনাল কার্যক্রম দক্ষতার সাথে পরিচালনা ও সমন্বয় করা।',
        'প্রতিষ্ঠানের কর্মচারীদের কাজ তদারকি ও পারস্পরিক সমন্বয় রক্ষা করা।',
        'দৈনিক ছাপা ও প্রোডাকশন-সংক্রান্ত কার্যক্রমে সহায়তা ও তত্ত্বাবধান করা।',
        'গ্রাহকদের সাথে যোগাযোগ রক্ষা এবং সেবা ও অর্ডার সমন্বয় করা।',
        'প্রতিষ্ঠানের আয়-ব্যয়ের হিসাবসহ প্রয়োজনীয় ব্যবসায়িক নথিপত্র সংরক্ষণ করা।',
        'মৌলিক হিসাবরক্ষণ, বিল প্রস্তুত এবং আর্থিক রেকর্ড ব্যবস্থাপনায় অংশগ্রহণ করা।',
        'কম্পিউটার অ্যাপ্লিকেশনের মাধ্যমে অফিস ডকুমেন্টেশন ও প্রশাসনিক কাজ সম্পন্ন করা।',
        'গ্রাফিক ডিজাইন ও প্রিন্টিং-সংক্রান্ত বিভিন্ন কাজে সহায়তা প্রদান করা।',
      ];
    case 'operator':
      return [
        'নিরাপত্তা ও দক্ষতার সাথে অফসেট প্রিন্টিং মেশিন পরিচালনা ও রক্ষণাবেক্ষণ করা।',
        'অর্ডার অনুযায়ী প্লেট, কালি, ব্লাঙ্কেট ও কাগজ সঠিকভাবে সেটিং করা।',
        'কালার রেজিস্ট্রেশন, ছাপার মান এবং কাগজের অপচয় কমানো নিশ্চিত করা।',
        'ম্যানেজার ও সহকারী অপারেটরদের সাথে সমন্বয় করে দৈনিক প্রোডাকশন সম্পন্ন করা।',
        'কাউন্টার রিডিং, ছাপার সংখ্যা এবং নির্ধারিত সময়ে কাজ শেষ করা তদারকি করা।',
        'মেশিন পরিষ্কার-পরিচ্ছন্ন রাখা, লুব্রিকেশন ও প্রাথমিক ত্রুটি মেরামতে সহায়তা করা।',
        'কর্মক্ষেত্রে শৃঙ্খলা, নিরাপত্তা ও মানসম্মত কাজের পরিবেশ বজায় রাখা।',
      ];
    case 'cutting_binding':
      return [
        'সতর্কতা ও সঠিক মাপে পেপার কাটিং ও ফিনিশিং কাজ সম্পন্ন করা।',
        'ছাপানো ফর্মা ও কভার নিখুঁতভাবে কাটিং, ভাঁজ এবং সাজিয়ে রাখা।',
        'বই বাইন্ডিং, গণনা, চেকিং ও প্যাকেজিং কাজে সক্রিয়ভাবে সহায়তা করা।',
        'কাজের পরিচ্ছন্নতা, সঠিক সংখ্যা এবং ক্ষতি প্রতিরোধ নিশ্চিত করা।',
        'কাগজ, প্লেট ও প্রিন্টিং মালামাল দায়িত্বশীলভাবে সংরক্ষণ ও স্থানান্তর করা।',
        'গ্রাহকের অর্ডার নির্ধারিত সময়ে ডেলিভারি ও সমন্বয়ে সহায়তা করা।',
      ];
    case 'design_plate':
      return [
        'বইয়ের লে-আউট, কভার ডিজাইন এবং প্রিন্ট-রেডি ফাইল সঠিকভাবে প্রস্তুত করা।',
        'বানান, ফন্ট, কালার সেপারেশন, মার্জিন ও ব্লিড নিখুঁতভাবে যাচাই করা।',
        'প্লেট সেটিং (CTP/PS), প্রুফ তৈরি এবং সংশোধনী সমন্বয় করা।',
        'গ্রাহকদের বই, ডিজাইন ফাইল ও টেমপ্লেট সুশৃঙ্খলভাবে সংরক্ষণ করা।',
        'ডিজাইন সংশোধন ও অনুমোদনের বিষয়ে গ্রাহকদের সাথে পেশাদারভাবে যোগাযোগ করা।',
        'দৈনিক ছাপা ও প্রোডাকশন টিমের সাথে মান নিয়ন্ত্রণে সহায়তা করা।',
      ];
    case 'general':
    default:
      return [
        'দৈনন্দিন নির্ধারিত প্রিন্টিং ও প্রেস-সংক্রান্ত দায়িত্ব নিষ্ঠার সাথে পালন করা।',
        'প্রয়োজন অনুযায়ী সিনিয়র অপারেটর, ম্যানেজার ও প্রোডাকশন টিমকে সহায়তা করা।',
        'কাগজ, কালি, প্লেট ও প্রস্তুতকৃত মালামাল যত্নসহকারে সংরক্ষণ করা।',
        'কর্মক্ষেত্রে পরিচ্ছন্নতা, শৃঙ্খলা এবং নিরাপত্তা বিধি মেনে চলা।',
        'নির্ধারিত সময়ে গ্রাহকের অর্ডার সম্পন্ন ও ডেলিভারি কাজে সহায়তা করা।',
      ];
  }
}

export function detectRolePreset(designation: string): RolePresetId {
  const lower = (designation || '').toLowerCase();
  if (lower.includes('ম্যানেজার') || lower.includes('manager') || lower.includes('admin') || lower.includes('হিসাব') || lower.includes('ফোরম্যান')) {
    return 'manager';
  }
  if (lower.includes('মেশিন') || lower.includes('অপারেটর') || lower.includes('operator') || lower.includes('মাস্টার') || lower.includes('print')) {
    return 'operator';
  }
  if (lower.includes('কাটিং') || lower.includes('বাইন্ডিং') || lower.includes('সহকারী') || lower.includes('helper') || lower.includes('cutting') || lower.includes('binding')) {
    return 'cutting_binding';
  }
  if (lower.includes('ডিজাইন') || lower.includes('গ্রাফিক') || lower.includes('প্লেট') || lower.includes('design') || lower.includes('plate') || lower.includes('computer')) {
    return 'design_plate';
  }
  return 'manager';
}

export function getCompanyInitials(name: string): string {
  const cleaned = (name || 'PR').trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function buildDefaultIntroParagraph(params: {
  language: Language;
  employeeName: string;
  fatherName: string;
  companyName: string;
  designation: string;
  fromDate: string;
  toDate: string;
  isCurrentlyWorking: boolean;
}): string {
  const { language, employeeName, fatherName, companyName, designation, fromDate, toDate, isCurrentlyWorking } = params;
  const fDate = formatCertDate(fromDate, language);
  const tDate = formatCertDate(toDate, language);
  const emp = employeeName || (language === 'bn' ? '___________' : '___________');
  const comp = companyName || (language === 'bn' ? 'আমাদের প্রতিষ্ঠান' : 'our organization');
  const desig = designation || (language === 'bn' ? 'কর্মচারী' : 'Staff Member');
  const fatherBlank = fatherName ? fatherName : '______________________';

  if (language === 'bn') {
    if (isCurrentlyWorking) {
      return `এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, জনাব ${emp}, পিতা: ${fatherBlank}, ${fDate} তারিখ থেকে অদ্যাবধি ${comp}-এ "${desig}" পদে সুনামের সাথে কর্মরত আছেন।`;
    }
    return `এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, জনাব ${emp}, পিতা: ${fatherBlank}, ${fDate} তারিখ থেকে ${tDate} তারিখ পর্যন্ত ${comp}-এ "${desig}" পদে নিষ্ঠার সাথে কর্মরত ছিলেন।`;
  }

  if (isCurrentlyWorking) {
    return `This is to certify that Mr. ${emp}, son of ${fatherBlank}, has been employed at ${comp} as a ${desig} since ${fDate} and is currently working with our organization.`;
  }
  return `This is to certify that Mr. ${emp}, son of ${fatherBlank}, was employed at ${comp} as a ${desig} from ${fDate} to ${tDate}.`;
}

export function getDefaultAppreciationNote(language: Language): string {
  if (language === 'bn') {
    return 'তাঁর কর্মদক্ষতা, সততা ও আন্তরিক অবদানে আমাদের প্রতিষ্ঠান অত্যন্ত সন্তুষ্ট ও আনন্দিত; তাঁর মতো একজন নিষ্ঠাবান সহকর্মীর বিদায়ে আমরা আন্তরিকভাবে দুঃখিত।';
  }
  return 'Our organization is genuinely pleased with and appreciative of his dedication, performance, and valuable contributions, and we are truly sorry to see such a sincere colleague leave.';
}

export function generateDefaultRefNo(companyName: string, employee: Employee, issueDate: string): string {
  const initials = getCompanyInitials(companyName).replace(/[^A-Za-z0-9]/g, '') || 'EC';
  const ym = (issueDate || new Date().toISOString().split('T')[0]).slice(0, 7);
  const idDigits = (employee.employeeId || '').replace(/\D/g, '').slice(-3) || '001';
  return `${initials}/EC/${ym}/${idDigits.padStart(3, '0')}`;
}

export function createDefaultCertificateData(
  employee: Employee,
  settings: CompanySettings,
  language: Language = 'en',
  existingTemplate?: ExperienceCertificateTemplateId
): ExperienceCertificateData {
  const today = new Date().toISOString().split('T')[0];
  const fromDate = employee.joiningDate || today;
  const isCurrentlyWorking = employee.isActive && !employee.resignationDate;
  const toDate = employee.resignationDate || today;
  const issueDate = today;

  const companyName = language === 'en'
    ? (settings.nameEn || settings.name || 'Makka Printers')
    : (settings.name || settings.nameEn || 'মক্কা প্রিন্টার্স');

  const companyNameForInitials = settings.nameEn || settings.name || 'MP';
  const initials = getCompanyInitials(companyNameForInitials);
  const preset = detectRolePreset(employee.designation);

  const locationShort = (() => {
    const addr = settings.address || '';
    const parts = addr.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) return parts.slice(-2).join(', ');
    return addr || (language === 'bn' ? 'ঢাকা, বাংলাদেশ' : 'Dhaka, Bangladesh');
  })();

  const hasSealImage = Boolean(settings.ownerSealUrl);

  return {
    language,
    templateId: existingTemplate || 'corporate_wave',
    refNo: generateDefaultRefNo(companyNameForInitials, employee, issueDate),
    issueDate,
    heading: language === 'bn' ? 'কর্মঅভিজ্ঞতার সনদপত্র' : 'EXPERIENCE CERTIFICATE',
    salutation: language === 'bn' ? 'যাহার জন্য প্রযোজ্য' : 'TO WHOM IT MAY CONCERN',
    companyName,
    companyTagline:
      language === 'bn'
        ? 'প্রিন্টিং • ডিজাইন • পাবলিশিং'
        : 'PRINTING • DESIGN • PUBLISHING',
    companyAddress: settings.address || '',
    companyPhone: settings.phone || '',
    companyEmail: settings.email || '',
    employeeName: employee.name || '',
    fatherName: employee.fatherName || '',
    designation: employee.designation || '',
    fromDate,
    toDate,
    isCurrentlyWorking,
    introParagraph: buildDefaultIntroParagraph({
      language,
      employeeName: employee.name || '',
      fatherName: employee.fatherName || '',
      companyName,
      designation: employee.designation || '',
      fromDate,
      toDate,
      isCurrentlyWorking,
    }),
    responsibilitiesTitle:
      language === 'bn'
        ? 'কর্মকালীন সময়ে তাঁর প্রধান দায়িত্বসমূহ ছিল নিম্নরূপ:'
        : 'During his employment, his key responsibilities have included:',
    responsibilities: getResponsibilitiesPreset(preset, language),
    closingParagraph1:
      language === 'bn'
        ? 'কর্মকালীন সময়ে তিনি অত্যন্ত দায়িত্বশীলতা, নিষ্ঠা, সততা এবং পেশাদারিত্বের সাথে তাঁর অর্পিত দায়িত্ব পালন করেছেন। প্রতিষ্ঠানে তাঁর আচরণ, নিয়মানুবর্তিতা ও চারিত্রিক গুণাবলি ছিল অত্যন্ত প্রশংসনীয় ও সন্তোষজনক।'
        : 'Throughout his tenure, he has consistently demonstrated exemplary responsibility, dedication, integrity, and professionalism in carrying out his duties. His conduct, discipline, and character were found to be highly commendable.',
    includeAppreciationNote: false,
    appreciationNote: getDefaultAppreciationNote(language),
    closingParagraph2:
      language === 'bn'
        ? 'তাঁর অনুরোধক্রমে চাকরি ও অন্যান্য পেশাগত প্রয়োজনে এই কর্মঅভিজ্ঞতার সনদপত্র প্রদান করা হলো।'
        : 'This certificate is issued upon his request for future employment and other professional purposes.',
    wishLine:
      language === 'bn'
        ? 'আমরা তাঁর উজ্জ্বল ভবিষ্যৎ, সুস্বাস্থ্য ও উত্তরোত্তর সাফল্য কামনা করি।'
        : 'We wholeheartedly wish him every success and prosperity in his future endeavors.',
    sincerelyLabel: language === 'bn' ? 'বিনীত,' : 'Sincerely,',
    signatoryName: settings.owner?.name || '',
    signatoryTitle: language === 'bn' ? 'মালিক / স্বত্বাধিকারী' : 'Owner / Proprietor',
    signatoryCompany: companyName,
    footerTagline:
      language === 'bn'
        ? 'উন্নত ভবিষ্যতের জন্য আপনার বিশ্বস্ত প্রিন্টিং পার্টনার'
        : 'Your Printing Partner for a Better Tomorrow',
    sealAndSignatureMode: 'both',
    sealSource: hasSealImage ? 'uploaded' : 'auto',
    sealPosition: 'beside',
    autoSealTopText: (settings.nameEn || settings.name || 'COMPANY').toUpperCase().slice(0, 26),
    autoSealCenterText: initials.slice(0, 4),
    autoSealBottomText: locationShort.slice(0, 26),
    showHeader: true,
    showFooter: true,
    signatureAlign: 'left',
    showRefLabel: true,
    showDateLabel: true,
  };
}
