// Garment templates, spoken field names and plausible ranges (inches, adult women).
// Aliases cover Hindi (Devanagari + Roman), Hinglish and English, because Web Speech
// hi-IN returns Devanagari while Wispr Flow / typing usually returns Roman script.

export const FIELDS = {
  chest: {
    en: 'Chest', hi: 'सीना', roman: 'seena',
    aliases: ['seena', 'sina', 'seene', 'chhati', 'chati', 'chest', 'bust', 'सीना', 'सीने', 'छाती', 'चेस्ट'],
    bounds: [26, 56],
  },
  waist: {
    en: 'Waist', hi: 'कमर', roman: 'kamar',
    aliases: ['kamar', 'kamr', 'waist', 'कमर', 'वेस्ट'],
    bounds: [20, 52],
  },
  hip: {
    en: 'Hip', hi: 'हिप', roman: 'hip',
    aliases: ['hip', 'hips', 'seat', 'kulha', 'हिप', 'सीट', 'कूल्हा', 'कूल्हे'],
    bounds: [28, 60],
  },
  shoulder: {
    en: 'Shoulder', hi: 'कंधा', roman: 'kandha',
    aliases: ['kandha', 'kandhe', 'shoulder', 'sholdar', 'कंधा', 'कन्धा', 'कंधे', 'शोल्डर'],
    bounds: [11, 19],
  },
  length: {
    en: 'Length', hi: 'लंबाई', roman: 'lambai',
    aliases: ['lambai', 'lambaai', 'length', 'लंबाई', 'लम्बाई', 'लेंथ',
      'kurta lambai', 'kameez lambai', 'blouse lambai', 'कुर्ता लंबाई', 'कमीज लंबाई', 'ब्लाउज लंबाई'],
    bounds: [12, 50],
  },
  sleeve_length: {
    en: 'Sleeve length', hi: 'बाजू लंबाई', roman: 'baju',
    aliases: ['baju', 'bazu', 'baaju', 'aasteen', 'asteen', 'sleeve', 'sleeve length', 'baju lambai',
      'बाजू', 'बाज़ू', 'आस्तीन', 'स्लीव', 'बाजू लंबाई'],
    bounds: [3, 25],
  },
  sleeve_round: {
    en: 'Sleeve round', hi: 'बाजू घेरा', roman: 'baju ghera',
    aliases: ['baju ghera', 'baju gehra', 'baju gahra', 'baju gola', 'baju mori', 'ghera', 'gola', 'sleeve round', 'bicep',
      'बाजू घेरा', 'बाजू गहरा', 'बाजू गोला', 'घेरा', 'गोला'],
    bounds: [8, 18],
  },
  armhole: {
    en: 'Armhole', hi: 'आर्महोल', roman: 'armhole',
    aliases: ['armhole', 'arm hole', 'bagal', 'aarmhol', 'आर्महोल', 'आर्म होल', 'बगल'],
    bounds: [12, 24],
  },
  front_neck: {
    en: 'Front neck', hi: 'आगे गला', roman: 'gala aage',
    aliases: ['gala aage', 'aage gala', 'gala', 'front neck', 'neck front', 'neck',
      'गला आगे', 'आगे गला', 'गला', 'फ्रंट नेक', 'नेक'],
    bounds: [4, 11],
  },
  back_neck: {
    en: 'Back neck', hi: 'पीछे गला', roman: 'gala peeche',
    aliases: ['gala peeche', 'peeche gala', 'gala piche', 'piche gala', 'back neck', 'neck back',
      'गला पीछे', 'पीछे गला', 'बैक नेक'],
    bounds: [4, 12],
  },
  salwar_length: {
    en: 'Salwar length', hi: 'सलवार लंबाई', roman: 'salwar lambai',
    aliases: ['salwar', 'salwar lambai', 'salwar length', 'pajama', 'pajama lambai', 'pyjama',
      'सलवार', 'सलवार लंबाई', 'पजामा', 'पजामा लंबाई'],
    bounds: [30, 48],
  },
  mohri: {
    en: 'Mohri (bottom)', hi: 'मोहरी', roman: 'mohri',
    aliases: ['mohri', 'mori', 'mohari', 'bottom', 'मोहरी', 'मोरी', 'बॉटम'],
    bounds: [5, 16],
  },
  thigh: {
    en: 'Thigh', hi: 'जांघ', roman: 'jangh',
    aliases: ['jangh', 'jaangh', 'thigh', 'जांघ', 'जाँघ', 'थाई'],
    bounds: [16, 36],
  },
};

export const GARMENTS = {
  blouse: {
    en: 'Blouse', hi: 'ब्लाउज',
    aliases: ['blouse', 'blaouj', 'ब्लाउज', 'ब्लाउज़'],
    fields: ['chest', 'waist', 'shoulder', 'length', 'sleeve_length', 'sleeve_round', 'armhole', 'front_neck', 'back_neck'],
    bounds: { length: [12, 20] },
  },
  suit: {
    en: 'Salwar-kameez', hi: 'सलवार-कमीज',
    aliases: ['suit', 'salwar kameez', 'salwar suit', 'kurta', 'kameez', 'kurti', 'सूट', 'सलवार कमीज', 'कुर्ता', 'कमीज', 'कुर्ती'],
    fields: ['chest', 'waist', 'hip', 'shoulder', 'length', 'sleeve_length', 'armhole', 'front_neck', 'back_neck',
      'salwar_length', 'mohri', 'thigh'],
    bounds: { length: [26, 50] },
  },
};

export function boundsFor(field, garment) {
  const g = GARMENTS[garment];
  return (g && g.bounds && g.bounds[field]) || FIELDS[field].bounds;
}

// Pairs that speech recognisers confuse in Hindi and Indian English.
export const CONFUSABLE_PAIRS = [
  [26, 36], [29, 39], [32, 42], [14, 40], [23, 33], [27, 37], [28, 38], [35, 45], [34, 44], [25, 35],
  [13, 30], [15, 50], [16, 60], [17, 70], [18, 80], [19, 90],
];

export const DAYS = {
  Monday: ['somvar', 'somvaar', 'monday', 'सोमवार'],
  Tuesday: ['mangalvar', 'mangalvaar', 'tuesday', 'मंगलवार'],
  Wednesday: ['budhvar', 'budhvaar', 'wednesday', 'बुधवार'],
  Thursday: ['guruvar', 'guruvaar', 'veervar', 'brihaspativar', 'thursday', 'गुरुवार', 'वीरवार'],
  Friday: ['shukravar', 'shukravaar', 'friday', 'शुक्रवार'],
  Saturday: ['shanivar', 'shanivaar', 'saturday', 'शनिवार'],
  Sunday: ['ravivar', 'ravivaar', 'itvaar', 'itvar', 'sunday', 'रविवार', 'इतवार'],
  Tomorrow: ['kal', 'tomorrow', 'कल'],
  'Day after tomorrow': ['parso', 'parson', 'परसों', 'परसो'],
};

export const COMMANDS = {
  undo: ['galat', 'galt', 'phir se', 'fir se', 'wrong', 'undo', 'गलत', 'ग़लत', 'फिर से', 'दोबारा', 'dobara'],
  save: ['save', 'save karo', 'review', 'sunao', 'naap sunao', 'सेव', 'सेव करो', 'रिव्यू', 'सुनाओ', 'नाप सुनाओ'],
  send: ['bhej do', 'bhejo', 'bhej', 'send', 'share', 'भेज दो', 'भेजो', 'भेज', 'शेयर'],
  recall: ['purana naap', 'purani naap', 'pichhla naap', 'pichla naap', 'old measurement', 'last time',
    'पुराना नाप', 'पुरानी नाप', 'पिछला नाप'],
  newCustomer: ['naya customer', 'nayi customer', 'new customer', 'naya grahak', 'नया कस्टमर', 'नई कस्टमर', 'नया ग्राहक', 'न्यू कस्टमर'],
  delivery: ['delivery', 'dilivery', 'dena hai', 'डिलीवरी', 'डिलिवरी', 'देना है'],
  open: ['kholo', 'kholiye', 'khol do', 'dikhao', 'open', 'ka naap', 'ki naap', 'खोलो', 'खोलिए', 'खोल दो', 'दिखाओ', 'का नाप', 'की नाप', 'ओपन'],
  yes: ['haan', 'han', 'haa', 'ha', 'ji haan', 'yes', 'sahi', 'sahi hai', 'theek', 'theek hai', 'thik hai', 'ok', 'okay',
    'हां', 'हाँ', 'हा', 'जी हां', 'सही', 'सही है', 'ठीक', 'ठीक है', 'ओके'],
  no: ['nahi', 'nahin', 'na', 'no', 'नहीं', 'नही', 'ना'],
};

// Words that may sit between a field name and its value ("kamar nahi, saadhe teentees").
export const FILLERS = ['nahi', 'nahin', 'hai', 'ka', 'ki', 'ke', 'is', 'ab', 'karo', 'likho', 'hoga', 'aayega', 'wala', 'vala',
  'नहीं', 'नही', 'है', 'का', 'की', 'के', 'अब', 'करो', 'लिखो', 'होगा', 'आएगा', 'वाला', 'मेरा', '=', '-'];
