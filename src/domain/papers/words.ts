// Implements: FR-DOC-01 | Doc: docs/plans/2026-12-30-part10b-documents-and-counter-steps.md §7
// The words printed on papers, the same everywhere, in Hindi and English.
import { rupeesInWords } from '@/domain/inWords';

export type Language = 'BOTH' | 'HI' | 'EN';
export type Pair = [hi: string, en: string];

export const L = {
  ticket: ['पर्चा', 'Ticket'],
  receipt: ['रसीद', 'Receipt'],
  date: ['दिनांक', 'Date'],
  number: ['क्रमांक', 'No.'],
  name: ['नाम', 'Name'],
  relation: ['पिता / पति', 'Father / husband'],
  address: ['पता', 'Address'],
  phone: ['मोबाइल', 'Mobile'],
  idProof: ['पहचान पत्र', 'ID'],
  principal: ['मूलधन', 'Principal'],
  principalPaid: ['मूलधन जमा', 'Principal paid'],
  interest: ['ब्याज', 'Interest'],
  interestPaid: ['ब्याज जमा', 'Interest paid'],
  discount: ['छूट', 'Discount'],
  paid: ['जमा', 'Paid'],
  received: ['कुल जमा', 'Received'],
  balance: ['बाकी', 'Balance'],
  balancePrincipal: ['बाकी मूलधन', 'Principal still open'],
  mode: ['भुगतान', 'Paid by'],
  rate: ['भाव', 'Rate'],
  interestRate: ['ब्याज दर', 'Interest rate'],
  dueDate: ['अंतिम तिथि', 'Due date'],
  weight: ['वज़न', 'Weight'],
  gross: ['कुल वज़न', 'Gross'],
  stone: ['नग', 'Stone'],
  net: ['शुद्ध वज़न', 'Net'],
  purity: ['शुद्धता', 'Purity'],
  ornament: ['गहना', 'Ornament'],
  amount: ['राशि', 'Amount'],
  price: ['कीमत', 'Price'],
  total: ['कुल', 'Total'],
  value: ['मूल्य', 'Value'],
  total_due: ['कुल बाकी', 'Total due'],
  newAmount: ['नई राशि', 'Money given now'],
  loanNow: ['अब कुल मूलधन', 'Principal now'],
  promised: ['वादा तिथि', 'Promised date'],
  reason: ['कारण', 'Reason'],
  vendor: ['साहूकार', 'Financier'],
  packet: ['पैकेट', 'Packet'],
  lot: ['लॉट', 'Lot'],
  seal: ['सील', 'Seal'],
  order: ['ऑर्डर', 'Order'],
  item: ['वस्तु', 'Item'],
  advance: ['अग्रिम', 'Advance'],
  delivery: ['देने की तिथि', 'Delivery date'],
  karigar: ['कारीगर', 'Karigar'],
  metalGiven: ['धातु दी', 'Metal given'],
  metalBack: ['धातु वापस', 'Metal returned'],
  labour: ['मज़दूरी', 'Labour'],
  loss: ['घटत', 'Loss'],
  recovered: ['नीलामी में मिले', 'Fetched at auction'],
  costs: ['खर्च', 'Costs'],
  surplus: ['आपको देय', 'Payable to you'],
  shortfall: ['कम पड़े', 'Short'],
  dues: ['गिरवी का हिसाब', 'Loan dues'],
  paidToYou: ['आपको दिए', 'Paid to you'],
  paidByYou: ['आपसे लिए', 'Received from you'],
  onUdhari: ['उधारी में', 'Added to udhari'],
  waived: ['माफ़', 'Waived'],
  kept: ['आपके खाते में अग्रिम', 'Kept as your advance'],
  setOff: ['गहनों की कीमत से', 'Set off from the price'],
  party: ['पक्ष', 'Party'],
  note: ['विवरण', 'Details'],
  pieces: ['नग', 'Pieces'],
  signCustomer: ['ग्राहक के हस्ताक्षर / अंगूठा', 'Customer'],
  signShop: ['दुकान के लिए', 'For the shop'],
  signWitness: ['गवाह', 'Witness'],
  signReceiver: ['प्राप्तकर्ता', 'Receiver'],
  signSeller: ['बेचने वाले के हस्ताक्षर / अंगूठा', 'Seller'],
} satisfies Record<string, Pair>;

export type LabelKey = keyof typeof L;

export const say = (pair: Pair, language: Language) => (language === 'HI' ? pair[0] : language === 'EN' ? pair[1] : `${pair[0]} · ${pair[1]}`);

// Hindi says each number below a hundred in its own way
const HINDI = [
  '', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस', 'ग्यारह', 'बारह', 'तेरह', 'चौदह', 'पंद्रह', 'सोलह', 'सत्रह', 'अठारह', 'उन्नीस',
  'बीस', 'इक्कीस', 'बाईस', 'तेईस', 'चौबीस', 'पच्चीस', 'छब्बीस', 'सत्ताईस', 'अट्ठाईस', 'उनतीस', 'तीस', 'इकतीस', 'बत्तीस', 'तैंतीस', 'चौंतीस', 'पैंतीस', 'छत्तीस', 'सैंतीस', 'अड़तीस', 'उनतालीस',
  'चालीस', 'इकतालीस', 'बयालीस', 'तैंतालीस', 'चवालीस', 'पैंतालीस', 'छियालीस', 'सैंतालीस', 'अड़तालीस', 'उनचास', 'पचास', 'इक्यावन', 'बावन', 'तिरपन', 'चौवन', 'पचपन', 'छप्पन', 'सत्तावन', 'अट्ठावन', 'उनसठ',
  'साठ', 'इकसठ', 'बासठ', 'तिरसठ', 'चौंसठ', 'पैंसठ', 'छियासठ', 'सड़सठ', 'अड़सठ', 'उनहत्तर', 'सत्तर', 'इकहत्तर', 'बहत्तर', 'तिहत्तर', 'चौहत्तर', 'पचहत्तर', 'छिहत्तर', 'सतहत्तर', 'अठहत्तर', 'उन्यासी',
  'अस्सी', 'इक्यासी', 'बयासी', 'तिरासी', 'चौरासी', 'पचासी', 'छियासी', 'सत्तासी', 'अट्ठासी', 'नवासी', 'नब्बे', 'इक्यानवे', 'बानवे', 'तिरानवे', 'चौरानवे', 'पचानवे', 'छियानवे', 'सत्तानवे', 'अट्ठानवे', 'निन्यानवे',
];

function hindi(n: number): string {
  const crore = Math.floor(n / 1_00_00_000);
  const lakh = Math.floor((n % 1_00_00_000) / 1_00_000);
  const thousand = Math.floor((n % 1_00_000) / 1000);
  const hundred = Math.floor((n % 1000) / 100);
  return [
    crore ? `${hindi(crore)} करोड़` : '',
    lakh ? `${HINDI[lakh]} लाख` : '',
    thousand ? `${HINDI[thousand]} हज़ार` : '',
    hundred ? `${HINDI[hundred]} सौ` : '',
    HINDI[n % 100],
  ]
    .filter(Boolean)
    .join(' ');
}

export function rupeesInHindi(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e13) return '';
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  return [rupees ? `${hindi(rupees)} रुपये` : '', paise ? `${HINDI[paise]} पैसे` : ''].filter(Boolean).join(' और ') + ' मात्र';
}

export const amountInWords = (amount: number, language: Language) =>
  amount <= 0 ? '' : say([rupeesInHindi(amount), `${rupeesInWords(amount)} only`], language);
