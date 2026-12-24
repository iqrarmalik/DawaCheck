// Seed data for DawaCheck.
// IMPORTANT: brand names, manufacturers, prices, pharmacy names and community reports below
// are an ILLUSTRATIVE SAMPLE DATASET (flagged is_sample: true and labelled "Sample" in the UI).
// They are written into MongoDB once, when the database is empty; after that the website
// reads everything from the database and admins manage it from the admin console.
// Active ingredients, strengths and dosage forms are real, common medicines.
// Real DRAP prices are loaded by an admin through the CSV price upload (FR-10),
// which replaces the sample flag on every row it imports.
import { q, col, nowIso } from '../server/db/index.js';
import { hashPassword } from '../server/lib/security.js';
import { unitForForm, matchKey, nameKey } from '../server/lib/medicines.js';
import { randomBytes } from 'node:crypto';

export const SAMPLE_SOURCE = 'DawaCheck sample dataset (illustrative, not DRAP)';

// Deterministic pseudo-random generator so every install gets the same dataset.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [ingredient, strength, form, pack size, typical price per unit (Rs), category, NTI?]
const GROUPS = [
  ['Paracetamol', '500 mg', 'Tablet', 20, 7, 'Pain & fever'],
  ['Paracetamol', '120 mg/5 ml', 'Syrup', 60, 1.6, 'Pain & fever'],
  ['Ibuprofen', '400 mg', 'Tablet', 20, 6, 'Pain & fever'],
  ['Ibuprofen', '100 mg/5 ml', 'Suspension', 90, 1.8, 'Pain & fever'],
  ['Diclofenac Sodium', '50 mg', 'Tablet', 20, 5, 'Pain & fever'],
  ['Naproxen', '500 mg', 'Tablet', 20, 12, 'Pain & fever'],
  ['Mefenamic Acid', '500 mg', 'Tablet', 20, 9, 'Pain & fever'],
  ['Tramadol', '50 mg', 'Capsule', 10, 14, 'Pain & fever'],
  ['Cetirizine', '10 mg', 'Tablet', 10, 12, 'Allergy relief'],
  ['Loratadine', '10 mg', 'Tablet', 10, 14, 'Allergy relief'],
  ['Fexofenadine', '120 mg', 'Tablet', 10, 30, 'Allergy relief'],
  ['Fexofenadine', '180 mg', 'Tablet', 10, 40, 'Allergy relief'],
  ['Levocetirizine', '5 mg', 'Tablet', 10, 16, 'Allergy relief'],
  ['Desloratadine', '5 mg', 'Tablet', 10, 22, 'Allergy relief'],
  ['Montelukast', '10 mg', 'Tablet', 14, 30, 'Respiratory'],
  ['Omeprazole', '20 mg', 'Capsule', 14, 22, 'Digestive health'],
  ['Omeprazole', '40 mg', 'Capsule', 14, 35, 'Digestive health'],
  ['Esomeprazole', '20 mg', 'Tablet', 14, 25, 'Digestive health'],
  ['Esomeprazole', '40 mg', 'Tablet', 14, 38, 'Digestive health'],
  ['Pantoprazole', '40 mg', 'Tablet', 14, 30, 'Digestive health'],
  ['Lansoprazole', '30 mg', 'Capsule', 14, 28, 'Digestive health'],
  ['Famotidine', '20 mg', 'Tablet', 20, 6, 'Digestive health'],
  ['Domperidone', '10 mg', 'Tablet', 30, 4, 'Digestive health'],
  ['Ondansetron', '4 mg', 'Tablet', 10, 20, 'Digestive health'],
  ['Loperamide', '2 mg', 'Capsule', 10, 6, 'Digestive health'],
  ['Mebeverine', '135 mg', 'Tablet', 30, 12, 'Digestive health'],
  ['Hyoscine Butylbromide', '10 mg', 'Tablet', 20, 5, 'Digestive health'],
  ['Lactulose', '3.35 g/5 ml', 'Syrup', 120, 2.3, 'Digestive health'],
  ['Oral Rehydration Salts', '20.5 g', 'Sachet', 10, 20, 'Digestive health'],
  ['Amoxicillin', '500 mg', 'Capsule', 20, 14, 'Infections'],
  ['Amoxicillin', '250 mg/5 ml', 'Suspension', 90, 2, 'Infections'],
  ['Amoxicillin + Clavulanic Acid', '625 mg', 'Tablet', 6, 45, 'Infections'],
  ['Amoxicillin + Clavulanic Acid', '1 g', 'Tablet', 6, 65, 'Infections'],
  ['Azithromycin', '500 mg', 'Tablet', 6, 70, 'Infections'],
  ['Azithromycin', '200 mg/5 ml', 'Suspension', 15, 18, 'Infections'],
  ['Ciprofloxacin', '500 mg', 'Tablet', 10, 25, 'Infections'],
  ['Levofloxacin', '500 mg', 'Tablet', 10, 35, 'Infections'],
  ['Clarithromycin', '500 mg', 'Tablet', 10, 65, 'Infections'],
  ['Cefixime', '400 mg', 'Capsule', 5, 85, 'Infections'],
  ['Cephalexin', '500 mg', 'Capsule', 12, 18, 'Infections'],
  ['Ceftriaxone', '1 g', 'Injection', 1, 300, 'Infections'],
  ['Metronidazole', '400 mg', 'Tablet', 20, 3.5, 'Infections'],
  ['Doxycycline', '100 mg', 'Capsule', 10, 12, 'Infections'],
  ['Fluconazole', '150 mg', 'Capsule', 1, 140, 'Infections'],
  ['Albendazole', '400 mg', 'Tablet', 2, 25, 'Infections'],
  ['Amlodipine', '5 mg', 'Tablet', 30, 8, 'Heart & blood pressure'],
  ['Amlodipine', '10 mg', 'Tablet', 30, 12, 'Heart & blood pressure'],
  ['Losartan Potassium', '50 mg', 'Tablet', 20, 14, 'Heart & blood pressure'],
  ['Valsartan', '80 mg', 'Tablet', 14, 22, 'Heart & blood pressure'],
  ['Bisoprolol', '5 mg', 'Tablet', 30, 11, 'Heart & blood pressure'],
  ['Atenolol', '50 mg', 'Tablet', 28, 5, 'Heart & blood pressure'],
  ['Atorvastatin', '10 mg', 'Tablet', 30, 12, 'Heart & blood pressure'],
  ['Atorvastatin', '20 mg', 'Tablet', 30, 18, 'Heart & blood pressure'],
  ['Rosuvastatin', '10 mg', 'Tablet', 20, 20, 'Heart & blood pressure'],
  ['Clopidogrel', '75 mg', 'Tablet', 30, 18, 'Heart & blood pressure'],
  ['Aspirin', '75 mg', 'Tablet', 30, 2.5, 'Heart & blood pressure'],
  ['Furosemide', '40 mg', 'Tablet', 20, 3, 'Heart & blood pressure'],
  ['Spironolactone', '25 mg', 'Tablet', 20, 7, 'Heart & blood pressure'],
  ['Warfarin', '5 mg', 'Tablet', 28, 6, 'Heart & blood pressure', true],
  ['Digoxin', '0.25 mg', 'Tablet', 30, 3, 'Heart & blood pressure', true],
  ['Metformin', '500 mg', 'Tablet', 50, 3, 'Diabetes'],
  ['Metformin', '850 mg', 'Tablet', 50, 4.5, 'Diabetes'],
  ['Glimepiride', '2 mg', 'Tablet', 20, 10, 'Diabetes'],
  ['Gliclazide', '80 mg', 'Tablet', 30, 6, 'Diabetes'],
  ['Sitagliptin', '50 mg', 'Tablet', 14, 55, 'Diabetes'],
  ['Sitagliptin + Metformin', '50 mg/500 mg', 'Tablet', 14, 60, 'Diabetes'],
  ['Empagliflozin', '10 mg', 'Tablet', 14, 95, 'Diabetes'],
  ['Levothyroxine', '50 mcg', 'Tablet', 30, 7, 'Thyroid care', true],
  ['Levothyroxine', '100 mcg', 'Tablet', 30, 9, 'Thyroid care', true],
  ['Carbimazole', '5 mg', 'Tablet', 30, 4, 'Thyroid care'],
  ['Phenytoin', '100 mg', 'Capsule', 30, 4, 'Brain & nerves', true],
  ['Carbamazepine', '200 mg', 'Tablet', 30, 7, 'Brain & nerves', true],
  ['Sodium Valproate', '500 mg', 'Tablet', 30, 16, 'Brain & nerves', true],
  ['Levetiracetam', '500 mg', 'Tablet', 30, 30, 'Brain & nerves'],
  ['Pregabalin', '75 mg', 'Capsule', 14, 25, 'Brain & nerves'],
  ['Gabapentin', '300 mg', 'Capsule', 30, 17, 'Brain & nerves'],
  ['Lithium Carbonate', '400 mg', 'Tablet', 30, 6, 'Mental health', true],
  ['Escitalopram', '10 mg', 'Tablet', 14, 20, 'Mental health'],
  ['Sertraline', '50 mg', 'Tablet', 20, 18, 'Mental health'],
  ['Fluoxetine', '20 mg', 'Capsule', 14, 14, 'Mental health'],
  ['Amitriptyline', '25 mg', 'Tablet', 30, 2, 'Mental health'],
  ['Salbutamol', '100 mcg/dose', 'Inhaler', 1, 380, 'Respiratory'],
  ['Salbutamol', '2 mg/5 ml', 'Syrup', 120, 0.9, 'Respiratory'],
  ['Budesonide + Formoterol', '160/4.5 mcg', 'Inhaler', 1, 2200, 'Respiratory'],
  ['Ambroxol', '30 mg/5 ml', 'Syrup', 120, 1.1, 'Cough & cold'],
  ['Dextromethorphan', '15 mg/5 ml', 'Syrup', 120, 1.2, 'Cough & cold'],
  ['Calcium Carbonate + Vitamin D3', '600 mg/400 IU', 'Tablet', 30, 9, 'Vitamins & minerals'],
  ['Cholecalciferol', '50000 IU', 'Capsule', 5, 40, 'Vitamins & minerals'],
  ['Folic Acid', '5 mg', 'Tablet', 30, 1.5, 'Vitamins & minerals'],
  ['Ferrous Fumarate', '305 mg', 'Capsule', 30, 6, 'Vitamins & minerals'],
  ['Clotrimazole', '1%', 'Cream', 20, 6, 'Skin care'],
  ['Hydrocortisone', '1%', 'Cream', 15, 8, 'Skin care'],
  ['Fusidic Acid', '2%', 'Cream', 15, 22, 'Skin care'],
  ['Mupirocin', '2%', 'Ointment', 15, 30, 'Skin care'],
  ['Permethrin', '5%', 'Cream', 30, 9, 'Skin care'],
  ['Moxifloxacin', '0.5%', 'Drops', 5, 60, 'Eye care'],
  ['Ciprofloxacin', '0.3%', 'Drops', 5, 25, 'Eye care'],
  ['Tamsulosin', '0.4 mg', 'Capsule', 14, 25, "Men's health"],
  ['Norethisterone', '5 mg', 'Tablet', 30, 5, "Women's health"],
  ['Prednisolone', '5 mg', 'Tablet', 20, 2, 'Other'],
  ['Allopurinol', '100 mg', 'Tablet', 30, 4, 'Other'],
  ['Tacrolimus', '1 mg', 'Capsule', 30, 90, 'Other', true]
];

// The eight medicines from the approved design prototype keep their names, slugs and prices.
const PROTOTYPE = [
  { slug: 'reliva-500', brand: 'Reliva 500', ingredient: 'Paracetamol', strength: '500 mg', form: 'Tablet', pack: 20, mrp: 180, maker: 'Cedar Health', tone: 'mint' },
  { slug: 'parasure-500', brand: 'ParaSure 500', ingredient: 'Paracetamol', strength: '500 mg', form: 'Tablet', pack: 20, mrp: 130, maker: 'Clearwell Labs', tone: 'peach' },
  { slug: 'paraease-500', brand: 'ParaEase 500', ingredient: 'Paracetamol', strength: '500 mg', form: 'Tablet', pack: 20, mrp: 98, maker: 'Northstar Pharma', tone: 'blue' },
  { slug: 'allerfree-10', brand: 'AllerFree 10', ingredient: 'Cetirizine', strength: '10 mg', form: 'Tablet', pack: 10, mrp: 150, maker: 'Cedar Health', tone: 'violet' },
  { slug: 'ceticare-10', brand: 'CetiCare 10', ingredient: 'Cetirizine', strength: '10 mg', form: 'Tablet', pack: 10, mrp: 100, maker: 'Northstar Pharma', tone: 'mint' },
  { slug: 'gastromate-20', brand: 'GastroMate 20', ingredient: 'Omeprazole', strength: '20 mg', form: 'Capsule', pack: 14, mrp: 350, maker: 'Clearwell Labs', tone: 'peach' },
  { slug: 'omecare-20', brand: 'OmeCare 20', ingredient: 'Omeprazole', strength: '20 mg', form: 'Capsule', pack: 14, mrp: 270, maker: 'Northstar Pharma', tone: 'blue' },
  { slug: 'thyracare-50', brand: 'ThyraCare 50', ingredient: 'Levothyroxine', strength: '50 mcg', form: 'Tablet', pack: 30, mrp: 240, maker: 'Cedar Health', tone: 'violet' }
];

const MAKERS = ['Cedar Health', 'Clearwell Labs', 'Northstar Pharma', 'Bluefern Therapeutics', 'Saffron Lane Labs', 'Mintgrove Pharma',
  'Kestrel Life Sciences', 'Harbourline Pharma', 'Amberfield Health', 'Riverstone Labs', 'Opal Crescent Pharma', 'Juniper Ridge Medica'];
const PREFIX = ['Zeno', 'Velo', 'Norva', 'Calyx', 'Orvi', 'Trina', 'Lumo', 'Sorel', 'Briva', 'Kesto', 'Ondra', 'Virel', 'Pelora', 'Quenta', 'Ravo',
  'Silva', 'Tavio', 'Umbra', 'Xelo', 'Yara', 'Dremo', 'Fenna', 'Gavio', 'Hilo', 'Isora', 'Jurel', 'Mavo', 'Nexo', 'Olvi', 'Pirro', 'Corva', 'Delmo',
  'Evra', 'Folio', 'Glyde', 'Helio', 'Ivo', 'Kavi', 'Lento', 'Moxa'];
const SUFFIX = ['quin', 'dex', 'vel', 'tor', 'lix', 'mar', 'zan', 'cort', 'vix', 'mel', 'dor', 'lan', 'rex', 'sil', 'tra', 'nova', 'pil', 'ryn'];
const TONES = ['mint', 'peach', 'blue', 'violet'];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const dayIso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
const roundPrice = (n) => (n >= 200 ? Math.round(n / 5) * 5 : Math.max(1, Math.round(n)));

export function buildMedicines() {
  const rand = rng(20261214);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const used = new Set(PROTOTYPE.map((p) => p.brand.toLowerCase().split(' ')[0]));
  const meds = PROTOTYPE.map((p) => ({ ...p, category: GROUPS.find((g) => g[0] === p.ingredient)[5], nti: p.ingredient === 'Levothyroxine' }));
  for (const [ingredient, strength, form, pack, unitPrice, category, nti] of GROUPS) {
    const already = meds.filter((m) => m.ingredient === ingredient && m.strength === strength && m.form === form).length;
    const count = Math.max(0, 4 + Math.floor(rand() * 4) - already + (already ? 1 : 0));
    for (let i = 0; i < count; i++) {
      let name;
      do { name = pick(PREFIX) + pick(SUFFIX); } while (used.has(name.toLowerCase()));
      used.add(name.toLowerCase());
      const label = strength.match(/^[\d.]+/)?.[0] || '';
      const brand = `${name}${label && !strength.includes('/') && !strength.includes('%') ? ' ' + label : ''}`;
      // The first brand behaves like an originator brand (dearest); others vary widely.
      const factor = i === 0 && !already ? 1.3 + rand() * 0.35 : 0.55 + rand() * 0.75;
      meds.push({
        slug: slugify(`${brand} ${strength} ${form}`), brand, ingredient, strength, form, pack,
        mrp: roundPrice(unitPrice * pack * factor), maker: pick(MAKERS), category, nti: Boolean(nti), tone: pick(TONES)
      });
    }
  }
  return meds.map((m, i) => ({ ...m, priceAge: rand() < 0.08 ? 61 + Math.floor(rand() * 60) : Math.floor(rand() * 45), hadChange: rand() < 0.15, changeFactor: 0.88 + rand() * 0.2, i }));
}

const PHARMACIES = [
  ['Green Cross Pharmacy', 'Islamabad', 'F-8 Markaz', 33.7105, 73.0383, 1],
  ['CarePoint Medical Store', 'Islamabad', 'Blue Area', 33.7104, 73.0601, 1],
  ['WellLife Pharmacy', 'Islamabad', 'G-10 Markaz', 33.6750, 73.0154, 1],
  ['Margalla Medical Store', 'Islamabad', 'F-7 Jinnah Super', 33.7215, 73.0552, 1],
  ['Sehat Ghar Pharmacy', 'Islamabad', 'F-10 Markaz', 33.6960, 73.0130, 1],
  ['Noor Medical Store', 'Islamabad', 'G-9 Markaz', 33.6880, 73.0310, 0],
  ['Raahat Pharmacy', 'Islamabad', 'I-8 Markaz', 33.6680, 73.0760, 1],
  ['Aman Medicos', 'Islamabad', 'E-11 Markaz', 33.6990, 72.9780, 0],
  ['Hayat Pharmacy', 'Islamabad', 'G-6 Aabpara', 33.7065, 73.0890, 1],
  ['Iqra Pharmacy', 'Islamabad', 'F-11 Markaz', 33.6840, 72.9880, 1],
  ['Sukoon Chemists', 'Islamabad', 'PWD Housing', 33.5720, 73.1450, 0],
  ['Baraka Pharmacy', 'Islamabad', 'DHA Phase 2', 33.5320, 73.1530, 1],
  ['CityCare Chemists', 'Lahore', 'Gulberg III', 31.5156, 74.3449, 1],
  ['WellSpring Pharmacy', 'Lahore', 'Model Town', 31.4836, 74.3240, 1],
  ['Crescent Chemists', 'Lahore', 'DHA Phase 5', 31.4635, 74.4083, 1],
  ['Ravi Medicos', 'Lahore', 'Johar Town', 31.4697, 74.2728, 1],
  ['Anarkali Medical Hall', 'Lahore', 'Anarkali', 31.5664, 74.3121, 0],
  ['Liberty Care Pharmacy', 'Lahore', 'Liberty Market', 31.5106, 74.3436, 1],
  ['Shifa Point Pharmacy', 'Lahore', 'Garden Town', 31.5030, 74.3220, 1],
  ['Falah Medical Store', 'Lahore', 'Allama Iqbal Town', 31.5142, 74.2865, 0],
  ['Rehmat Medical Store', 'Lahore', 'Faisal Town', 31.4807, 74.3070, 1],
  ['Cantt Chemists', 'Lahore', 'Cantt', 31.5205, 74.3870, 1],
  ['Saba Chemists', 'Lahore', 'Wapda Town', 31.4440, 74.2650, 0],
  ['Medicare Corner', 'Lahore', 'Bahria Town', 31.3700, 74.1850, 1],
  ['HealthNest Pharmacy', 'Karachi', 'Clifton Block 5', 24.8138, 67.0300, 1],
  ['Seaside Chemists', 'Karachi', 'Gulshan-e-Iqbal', 24.9180, 67.0971, 1],
  ['Mehran Pharmacy', 'Karachi', 'DHA Phase 6', 24.7960, 67.0650, 1],
  ['Saddar Medical Hall', 'Karachi', 'Saddar', 24.8556, 67.0237, 0],
  ['Zam Zam Medicos', 'Karachi', 'North Nazimabad', 24.9420, 67.0350, 1],
  ['Tariq Road Pharmacy', 'Karachi', 'Tariq Road', 24.8730, 67.0640, 1],
  ['Jauhar Care Chemists', 'Karachi', 'Gulistan-e-Jauhar', 24.9130, 67.1350, 0],
  ['Bahadurabad Pharmacy', 'Karachi', 'Bahadurabad', 24.8810, 67.0700, 1],
  ['Nazimabad Medicos', 'Karachi', 'Nazimabad', 24.9100, 67.0300, 1],
  ['Korangi Medical Store', 'Karachi', 'Korangi', 24.8300, 67.1300, 0],
  ['Malir Health Pharmacy', 'Karachi', 'Malir Cantt', 24.8930, 67.2000, 1],
  ['FB Area Chemists', 'Karachi', 'Federal B Area', 24.9300, 67.0750, 1]
];

export const GUIDES = [
  {
    slug: 'generic', category: 'KNOW YOUR MEDICINES', read_minutes: 4, tone: 'mint', icon: 'capsule',
    title_en: 'What is a generic medicine?',
    title_ur: 'جنرک دوا کیا ہوتی ہے؟',
    excerpt_en: 'A simple explanation of active ingredients, brand names, and why your pharmacist should check a substitution.',
    excerpt_ur: 'فعال جزو، برانڈ نام، اور دوا بدلنے سے پہلے فارماسسٹ سے پوچھنا کیوں ضروری ہے، آسان الفاظ میں۔',
    body_en: `A medicine may be sold under several brand names. The active ingredient (also called the salt) is the substance responsible for its effect, for example paracetamol.

A generic or equivalent brand contains the same active ingredient in the same strength and dosage form. In Pakistan many companies make the same ingredient, so prices for the same treatment can differ a lot.

DawaCheck only groups medicines as equivalents when the active ingredient, strength and dosage form match exactly. Other characteristics, such as modified-release coatings or inactive ingredients, can still matter for some patients.

Never switch a prescribed treatment without checking with your doctor or pharmacist, especially for narrow therapeutic index (NTI) medicines such as levothyroxine, warfarin or anti-epileptic drugs, where small differences can matter.`,
    body_ur: `ایک ہی دوا کئی برانڈ ناموں سے فروخت ہو سکتی ہے۔ فعال جزو (جسے سالٹ بھی کہتے ہیں) وہ مادہ ہے جو اصل اثر کرتا ہے، مثلاً پیراسیٹامول۔

جنرک یا متبادل برانڈ میں وہی فعال جزو، اسی طاقت اور اسی شکل میں ہوتا ہے۔ پاکستان میں کئی کمپنیاں ایک ہی جزو بناتی ہیں، اس لیے ایک ہی علاج کی قیمت میں بڑا فرق ہو سکتا ہے۔

دوا چیک صرف انہی ادویات کو متبادل دکھاتا ہے جن کا فعال جزو، طاقت اور شکل بالکل ایک جیسی ہو۔ کچھ مریضوں کے لیے دیگر خصوصیات، جیسے آہستہ اثر کرنے والی کوٹنگ، بھی اہم ہو سکتی ہیں۔

ڈاکٹر یا فارماسسٹ سے پوچھے بغیر تجویز کردہ دوا کبھی تبدیل نہ کریں، خاص طور پر لیووتھائیروکسین، وارفرین یا مرگی کی ادویات جیسی حساس (NTI) ادویات میں۔`
  },
  {
    slug: 'label', category: 'SMARTER SHOPPING', read_minutes: 3, tone: 'peach', icon: 'file-text',
    title_en: 'How to read a medicine box',
    title_ur: 'دوا کا ڈبہ کیسے پڑھیں',
    excerpt_en: 'Find the active ingredient, strength, dosage form, pack size, and maximum retail price.',
    excerpt_ur: 'فعال جزو، طاقت، دوا کی شکل، پیک سائز اور زیادہ سے زیادہ قیمت تلاش کرنا سیکھیں۔',
    body_en: `Look for the generic name or active ingredient, usually printed under the brand name, then the strength (such as 500 mg) and the dosage form (tablet, capsule, syrup).

Check the pack size carefully before comparing prices. A lower pack price does not always mean a lower price per tablet or per millilitre, which is why DawaCheck compares price per unit.

The maximum retail price (MRP) is printed on the pack. A pharmacy should not charge more than the MRP. Also check the expiry date and the registration number.

If the printed price looks different from the regulated price shown on DawaCheck, check the date of the price on our page: prices are updated monthly from official notifications.`,
    body_ur: `برانڈ نام کے نیچے عموماً جنرک نام یا فعال جزو لکھا ہوتا ہے، اس کے بعد طاقت (مثلاً 500 ملی گرام) اور دوا کی شکل (گولی، کیپسول، شربت) دیکھیں۔

قیمتوں کا موازنہ کرنے سے پہلے پیک سائز غور سے دیکھیں۔ کم قیمت والا پیک ضروری نہیں کہ فی گولی یا فی ملی لیٹر بھی سستا ہو، اسی لیے دوا چیک فی یونٹ قیمت کا موازنہ کرتا ہے۔

زیادہ سے زیادہ پرچون قیمت (MRP) پیک پر چھپی ہوتی ہے۔ فارمیسی کو MRP سے زیادہ قیمت نہیں لینی چاہیے۔ میعاد ختم ہونے کی تاریخ اور رجسٹریشن نمبر بھی ضرور دیکھیں۔

اگر چھپی ہوئی قیمت دوا چیک پر دکھائی گئی سرکاری قیمت سے مختلف ہو تو ہمارے صفحے پر قیمت کی تاریخ دیکھیں: قیمتیں ہر ماہ سرکاری نوٹیفکیشن سے اپ ڈیٹ ہوتی ہیں۔`
  },
  {
    slug: 'rights', category: 'PATIENT RIGHTS', read_minutes: 5, tone: 'blue', icon: 'shield-check',
    title_en: 'What to do if you are overcharged',
    title_ur: 'زیادہ قیمت وصول کی جائے تو کیا کریں',
    excerpt_en: 'Keep your receipt, check the regulated price, and report it responsibly.',
    excerpt_ur: 'رسید سنبھال کر رکھیں، سرکاری قیمت چیک کریں اور ذمہ داری سے رپورٹ کریں۔',
    body_en: `If you think you paid more than the regulated price, first compare the MRP printed on the pack with the price and its date on DawaCheck.

Keep the packaging and your receipt. A photo of the receipt helps our reviewers. DawaCheck removes location data from photos automatically, and only admins can see them.

Submit an overcharge report from the medicine page or your dashboard. Reports are reviewed before they count in the public city statistics, and your identity is never published.

You can also complain to the Drug Regulatory Authority of Pakistan (DRAP) or your provincial health department, which can take action against pharmacies.`,
    body_ur: `اگر آپ کو لگے کہ آپ نے سرکاری قیمت سے زیادہ ادائیگی کی ہے تو پہلے پیک پر چھپی MRP کا دوا چیک پر موجود قیمت اور اس کی تاریخ سے موازنہ کریں۔

پیکنگ اور رسید سنبھال کر رکھیں۔ رسید کی تصویر جائزہ لینے والوں کی مدد کرتی ہے۔ دوا چیک تصاویر سے مقام کا ڈیٹا خود بخود ہٹا دیتا ہے اور انہیں صرف ایڈمن دیکھ سکتے ہیں۔

دوا کے صفحے یا اپنے ڈیش بورڈ سے زیادہ قیمت کی رپورٹ جمع کرائیں۔ رپورٹیں عوامی شہری اعداد و شمار میں شامل ہونے سے پہلے جانچی جاتی ہیں، اور آپ کی شناخت کبھی شائع نہیں کی جاتی۔

آپ ڈرگ ریگولیٹری اتھارٹی آف پاکستان (DRAP) یا اپنے صوبائی محکمہ صحت سے بھی شکایت کر سکتے ہیں جو فارمیسی کے خلاف کارروائی کر سکتے ہیں۔`
  },
  {
    slug: 'stock-reports', category: 'USING DAWACHECK', read_minutes: 3, tone: 'violet', icon: 'map-pin',
    title_en: 'How community stock reports work',
    title_ur: 'کمیونٹی اسٹاک رپورٹس کیسے کام کرتی ہیں',
    excerpt_en: 'Why reports fade after a day, disappear after three days, and how confirmations build trust.',
    excerpt_ur: 'رپورٹس ایک دن بعد مدھم اور تین دن بعد غائب کیوں ہوتی ہیں، اور تصدیق اعتماد کیسے بڑھاتی ہے۔',
    body_en: `Signed-in users can report whether a medicine was in stock or out of stock at a pharmacy. Every report shows how long ago it was made.

Stock changes quickly, so reports fade after 24 hours and are hidden after 72 hours. Old information never looks current.

When another user confirms a report, its confidence score rises. Reports from a verified pharmacist of that pharmacy carry a badge.

Reports can still be wrong. During shortages, call the pharmacy before you travel.`,
    body_ur: `سائن اِن صارفین بتا سکتے ہیں کہ کسی فارمیسی میں دوا دستیاب تھی یا نہیں۔ ہر رپورٹ پر لکھا ہوتا ہے کہ وہ کتنی دیر پہلے دی گئی۔

اسٹاک تیزی سے بدلتا ہے، اس لیے رپورٹیں 24 گھنٹے بعد مدھم اور 72 گھنٹے بعد چھپ جاتی ہیں۔ پرانی معلومات کبھی نئی نظر نہیں آتیں۔

جب کوئی دوسرا صارف رپورٹ کی تصدیق کرتا ہے تو اس کا اعتماد اسکور بڑھ جاتا ہے۔ اس فارمیسی کے تصدیق شدہ فارماسسٹ کی رپورٹ پر خاص نشان ہوتا ہے۔

رپورٹیں پھر بھی غلط ہو سکتی ہیں۔ قلت کے دنوں میں سفر سے پہلے فارمیسی کو فون کر لیں۔`
  }
];

const SAMPLE_USERS = [
  ['Ayesha K.', 'Islamabad'], ['Bilal R.', 'Lahore'], ['Sana M.', 'Karachi'], ['Usman T.', 'Islamabad'],
  ['Hira S.', 'Lahore'], ['Kamran A.', 'Karachi'], ['Zainab F.', 'Lahore'], ['Faisal N.', 'Islamabad']
];

export async function seedCatalog() {
  const meds = buildMedicines();
  // Sample accounts cannot sign in: their password is random and never stored anywhere.
  const sampleHash = await hashPassword(randomBytes(24).toString('hex'));
  const now = nowIso();

  const stored = await q.insertMany('medicines', meds.map((m) => ({
    slug: m.slug, brand: m.brand, ingredient: m.ingredient, strength: m.strength, form: m.form, pack_size: m.pack,
    unit: unitForForm(m.form), mrp: m.mrp, manufacturer: m.maker, category: m.category, nti: Boolean(m.nti),
    price_source: SAMPLE_SOURCE, price_updated: dayIso(m.priceAge), tone: m.tone, is_sample: true,
    match_key: matchKey(m), name_key: nameKey(m), updated_at: now
  })));
  const history = [];
  meds.forEach((m, i) => {
    if (!m.hadChange) return;
    const old = roundPrice(m.mrp * m.changeFactor);
    if (old !== m.mrp) {
      history.push({ medicine_id: stored[i].id, old_mrp: old, new_mrp: m.mrp, source: SAMPLE_SOURCE, changed_by: null, changed_at: new Date(Date.now() - m.priceAge * 86400000).toISOString() });
    }
  });
  await q.insertMany('price_history', history);

  const pharmacies = await q.insertMany('pharmacies', PHARMACIES.map(([name, city, area, lat, lng, verified]) => ({
    name, city, area, address: `${area}, ${city}`, lat, lng, verified: Boolean(verified), is_sample: true
  })));
  await q.insertMany('guides', GUIDES.map((g) => ({ ...g, published: true, updated_at: now })));

  const sampleUser = (name, email, city, extra = {}) => ({
    name, email, phone: null, city, password_hash: sampleHash, role: 'user', pharmacy_id: null,
    email_verified: true, suspended: false, lang: 'en', is_sample: true, ...extra
  });
  const users = SAMPLE_USERS.map(([name, city], i) => sampleUser(name, `community${i + 1}@sample.dawacheck.invalid`, city));
  const carePoint = pharmacies.find((p) => p.name === 'CarePoint Medical Store');
  users.push(sampleUser('Pharmacist (CarePoint)', 'pharmacist@sample.dawacheck.invalid', 'Islamabad', { role: 'pharmacist', pharmacy_id: carePoint.id }));
  const existing = new Set((await q.many('users', { email: { $in: users.map((u) => u.email) } }, { projection: { email: 1 } })).map((u) => u.email));
  await q.insertMany('users', users.filter((u) => !existing.has(u.email)));

  return { medicines: meds.length, pharmacies: PHARMACIES.length, guides: GUIDES.length };
}

/** (Re)creates sample stock and overcharge reports with timestamps relative to now. */
export async function seedActivity() {
  const rand = rng(Date.now() % 100000);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const users = await q.many('users', { is_sample: true }, { projection: { id: 1, city: 1, role: 1, pharmacy_id: 1 } });
  const community = users.filter((u) => u.role === 'user');
  const pharmacist = users.find((u) => u.role === 'pharmacist');
  const popular = await q.many('medicines', {
    is_sample: true,
    category: { $in: ['Pain & fever', 'Allergy relief', 'Digestive health', 'Diabetes', 'Heart & blood pressure', 'Thyroid care', 'Infections'] }
  }, { sort: { id: 1 }, limit: 80 });
  const focus = await q.many('medicines', { slug: { $in: ['reliva-500', 'parasure-500', 'paraease-500', 'allerfree-10', 'ceticare-10', 'gastromate-20', 'omecare-20', 'thyracare-50'] } });
  const pharmacies = await q.many('pharmacies', {});
  if (!community.length || !popular.length || !pharmacies.length) return;
  const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();

  const oldStock = (await q.many('stock_reports', { is_sample: true }, { projection: { id: 1 } })).map((r) => r.id);
  if (oldStock.length) await q.removeMany('report_confirmations', { report_id: { $in: oldStock } });
  await q.removeMany('stock_reports', { is_sample: true });
  await q.removeMany('overcharge_reports', { is_sample: true });

  const stock = [];
  const confirmers = [];
  const addStock = (med, ph, hours) => {
    const local = community.filter((u) => u.city === ph.city);
    const reporter = pick(local.length ? local : community);
    const status = rand() < 0.68 ? 'in' : 'out';
    stock.push({ medicine_id: med.id, pharmacy_id: ph.id, user_id: reporter.id, status, note: '', by_pharmacist: false, moderation: 'visible', is_sample: true, created_at: ago(hours) });
    confirmers.push(community.filter((u) => u.id !== reporter.id && rand() < 0.22).slice(0, 3).map((c) => ({ user_id: c.id, created_at: ago(Math.max(0, hours - 1)) })));
  };
  // Prototype medicines: reports at most pharmacies so the map is useful in every city.
  for (const med of focus) for (const ph of pharmacies) if (rand() < 0.55) addStock(med, ph, rand() < 0.6 ? rand() * 20 : 24 + rand() * 60);
  for (let i = 0; i < 160; i++) addStock(pick(popular), pick(pharmacies), rand() * 96);
  // Verified pharmacist reports for their own pharmacy.
  if (pharmacist) for (const med of focus.slice(0, 5)) {
    stock.push({ medicine_id: med.id, pharmacy_id: pharmacist.pharmacy_id, user_id: pharmacist.id, status: 'in', note: '', by_pharmacist: true, moderation: 'visible', is_sample: true, created_at: ago(rand() * 6) });
    confirmers.push([]);
  }
  const savedStock = await q.insertMany('stock_reports', stock);
  const confirmations = savedStock.flatMap((r, i) => confirmers[i].map((c) => ({ report_id: r.id, ...c })));
  if (confirmations.length) await col('report_confirmations').insertMany(confirmations, { ordered: false });

  // Overcharge reports over the last six months; most approved, a few waiting for moderation.
  const overcharge = [];
  for (let i = 0; i < 70; i++) {
    const med = pick(popular);
    const ph = pick(pharmacies);
    const reporter = pick(community);
    const daysAgo = Math.floor(rand() * 175) + 1;
    const paid = Math.round(med.mrp * (1.06 + rand() * 0.45));
    const status = i < 6 ? 'pending' : rand() < 0.9 ? 'approved' : 'rejected';
    overcharge.push({
      medicine_id: med.id, pharmacy_id: ph.id, user_id: reporter.id, price_paid: paid, mrp_at_time: med.mrp, purchase_date: dayIso(daysAgo),
      receipt_file: null, notes: '', status, reviewed_by: null, reviewed_at: null, is_sample: true, created_at: ago(daysAgo * 24 - 5)
    });
  }
  await q.insertMany('overcharge_reports', overcharge);
}

/** Loads the sample dataset into an empty database (skip with SEED_SAMPLE_DATA=false). */
export async function seedIfEmpty({ force = false } = {}) {
  if (!force && process.env.SEED_SAMPLE_DATA === 'false') return null;
  if (await q.count('medicines') > 0) return null;
  const counts = await seedCatalog();
  if (process.env.SEED_SAMPLE_ACTIVITY !== 'false') await seedActivity();
  return counts;
}
