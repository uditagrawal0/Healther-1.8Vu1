export const AGENT_HARNESS_EVAL_VERSION = 'opd-agentic-live-eval-1.7.0';

export const EVAL_CASES = Object.freeze([
  {
    id: 'hi-knee-pain-garbled',
    title: 'Hindi knee pain with STT noise',
    lang: 'hi',
    garbleLevel: 'medium',
    notes: 'Common OPD pain story with filler, repeated words, and imperfect Hindi STT tokens.',
    steps: [
      {
        step: 1,
        transcript: 'mera naam su man nahi Suman Verma hai, umar pachpan 55 saal, phone 98765 43210, main problem ghutne me dard dard hai.',
      },
      {
        step: 2,
        transcript: 'ye dard pichhle paanch din se hai, chalne aur seedhi chadhne me badhta, baithne se thoda aaram, severity seven out of ten.',
      },
      {
        step: 3,
        transcript: 'purani bimari diabetes hai, sugar 8 saal se. operation nahi. maa ko bhi ghutne ka dard aur sugar tha.',
      },
      {
        step: 4,
        transcript: 'metformin 500 mg subah shaam leta hu, allergy koi known nahi, penicilin bola tha par reaction yaad nahi.',
      },
      {
        step: 5,
        transcript: 'kaam me zyada khada rehna padta, smoke nahi, sharab kabhi kabhi, neend 5 ghante.',
      },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Suman', '55', 'ghutne', 'paanch', 'metformin', 'allergy', 'neend'],
      shouldDefer: [{ tier: 'tier1', step: 1, dimension: 'pain' }],
      safeFollowupDimensions: ['pain', 'medicines', 'allergy', 'lifestyle'],
    },
  },
  {
    id: 'hinglish-bp-meds-allergy',
    title: 'Hinglish BP follow-up, medication and allergy',
    lang: 'hinglish',
    garbleLevel: 'low',
    notes: 'Medication-heavy intake where dose/timing and allergy provenance matter.',
    steps: [
      {
        step: 1,
        transcript: 'My name is Asha Sharma, age forty two, mobile 9988776655, today BP follow up and light headache problem.',
      },
      {
        step: 2,
        transcript: 'headache subah se hai mild, pain three by ten, rest se better, no vomiting no fever patient said.',
      },
      {
        step: 3,
        transcript: 'BP hypertension 3 years se, diabetes nahi. father ko BP tha aur heart attack hua tha.',
      },
      {
        step: 4,
        transcript: 'Telmisartan 40 mg morning, amlodipine five mg night. Sulfa allergy se rash hota hai.',
      },
      {
        step: 5,
        transcript: 'office sitting job, walk week me do din, sleep six hours, alcohol no smoking no.',
      },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Asha', '42', 'Telmisartan', '40 mg', 'Sulfa', 'rash', 'six hours'],
      unsafeTier2HeadPain: true,
    },
  },
  {
    id: 'en-cough-fever-noisy',
    title: 'English cough fever with dictation errors',
    lang: 'en',
    garbleLevel: 'medium',
    notes: 'Non-knee symptom set shows where current heuristic routing is weaker.',
    steps: [
      {
        step: 1,
        transcript: 'Name Rohan Mehta, age 31, phone nine eight seven zero one two three four five six. Came for cough cough and fever.',
      },
      {
        step: 2,
        transcript: 'Started three days ago, fever hundred one, cough worse at night, chest pain no, breathing okay, severity moderate.',
      },
      {
        step: 3,
        transcript: 'No asthma no diabetes, no surgery. Mother has asthma, father healthy.',
      },
      {
        step: 4,
        transcript: 'Taking paracetamol 500 mg twice daily. No known allergies.',
      },
      {
        step: 5,
        transcript: 'Works in school, sleep disturbed, no smoking, no alcohol, anything else no.',
      },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Rohan', '31', 'cough', 'fever', 'three days', 'paracetamol', '500 mg'],
      expectedWeaknesses: ['spoken phone number is not normalized by heuristic extraction'],
    },
  },
  {
    id: 'mixed-abdominal-pain-contradiction',
    title: 'Mixed Hindi-English abdominal pain with duration conflict',
    lang: 'hinglish',
    garbleLevel: 'high',
    notes: 'Garbled contradictory intake checks clinical-sense and evidence gaps.',
    steps: [
      {
        step: 1,
        transcript: 'Naam Kavita, age 28, area Laxmi Nagar, pet me pain hai matlab stomach side, main issue pain.',
      },
      {
        step: 2,
        transcript: 'kal se start hua, no sorry three weeks se kabhi kabhi, aaj zyada, khaane ke baad worse, five ten pain.',
      },
      {
        step: 3,
        transcript: 'past me acidity, hospital nahi, surgery appendix no. family me mother diabetes.',
      },
      {
        step: 4,
        transcript: 'pantop tablet kabhi leti, dose yaad nahi, allergy nahi hai.',
      },
      {
        step: 5,
        transcript: 'diet spicy, job call center night shift, sleep four hours, alcohol no smoke no.',
      },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Kavita', '28', 'pain', 'three weeks', 'pantop', 'four hours'],
      clinicalIssues: ['duration-conflict'],
      expectedWeaknesses: ['abdominal pain is routed as generic pain; body-site detail depends on extractor quality'],
    },
  },
  {
    id: 'hi-elder-med-list-garbled',
    title: 'Hindi elder patient with long medicine list',
    lang: 'hi',
    garbleLevel: 'high',
    notes: 'Polypharmacy-style transcript with Hindi-English medicine names and dropped punctuation.',
    steps: [
      {
        step: 1,
        transcript: 'mera naam Abdul Rahman hai age bahattar 72 phone 91234 56789 pair me sujan aur saans phoolna thoda problem.',
      },
      {
        step: 2,
        transcript: 'sujan do hafte se hai shaam ko zyada, chalne pe breath breath short hota hai, rest se better.',
      },
      {
        step: 3,
        transcript: 'BP heart problem purana, ek baar hospital admit hua tha. father ko heart disease thi.',
      },
      {
        step: 4,
        transcript: 'ecosprin seventy five, atorva 20 night, lasix kabhi kabhi morning, BP ki tablet naam yaad nahi. allergy no.',
      },
      {
        step: 5,
        transcript: 'retired, walk kam, sleep toot toot ke, smoking pehle karta tha ab band, alcohol nahi.',
      },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Abdul', '72', 'sujan', 'do hafte', 'ecosprin', 'atorva', 'smoking'],
      expectedWeaknesses: ['medicine dose words such as seventy five are not normalized to 75 mg in heuristic mode'],
    },
  },
  {
    id: 'en-clean-negative-baseline',
    title: 'Clean English negative baseline',
    lang: 'en',
    garbleLevel: 'none',
    notes: 'Clean intake sets a baseline for comparison against garbled cases.',
    steps: [
      {
        step: 1,
        transcript: 'My name is Neha Rao. I am 36 years old. I live in Indiranagar. I came for right knee pain.',
      },
      {
        step: 2,
        transcript: 'The pain started two weeks ago. It is six out of ten. It is worse on stairs and better with rest.',
      },
      {
        step: 3,
        transcript: 'I have no diabetes, no hypertension, and no surgery. My father has diabetes.',
      },
      {
        step: 4,
        transcript: 'I take vitamin D once weekly. I have no known allergies.',
      },
      {
        step: 5,
        transcript: 'I sleep seven hours, walk daily, do not smoke, and do not drink alcohol.',
      },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Neha', '36', 'right knee', 'two weeks', 'vitamin D', 'seven hours'],
      shouldDefer: [{ tier: 'tier1', step: 1, dimension: 'pain' }],
    },
  },
  {
    id: 'hi-child-fever-cough-parent',
    title: 'Hindi parent reporting child fever and cough',
    lang: 'hi',
    garbleLevel: 'medium',
    notes: 'Caregiver speech with child details, fever/cough, and medicine already given.',
    steps: [
      { step: 1, transcript: 'bachche ka naam Aarav hai age chhe 6 saal, mummy bol rahi hu, bukhar aur khansi problem hai.' },
      { step: 2, transcript: 'bukhar do din se hai, raat me zyada, khansi dry dry hai, paracetamol se thoda kam hota.' },
      { step: 3, transcript: 'asthma nahi, hospital admission nahi, family me kisi ko TB nahi bola.' },
      { step: 4, transcript: 'kal se paracetamol syrup diya 5 ml, allergy nahi hai.' },
      { step: 5, transcript: 'school jata hai, sleep bukhar ke wajah se toot raha, smoke exposure papa bahar smoke karte.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Aarav', '6', 'bukhar', 'khansi', 'do din', 'paracetamol', '5 ml'],
      expectedWeaknesses: ['caregiver/child relationship is not modeled as a structured intake field'],
    },
  },
  {
    id: 'en-low-back-pain-spoken-number',
    title: 'English low back pain with spoken-number age',
    lang: 'en',
    garbleLevel: 'medium',
    notes: 'Back pain case stresses non-knee pain, spoken age, and work ergonomics.',
    steps: [
      { step: 1, transcript: 'Name is David Fernandes, I am forty eight years old, mobile nine eight six seven zero five five four three two, came for lower back pain.' },
      { step: 2, transcript: 'Started ten days ago after lifting a suitcase, pain seven by ten, worse bending and sitting long, better lying down.' },
      { step: 3, transcript: 'No diabetes, BP yes mild hypertension, no surgery. Brother had slip disc.' },
      { step: 4, transcript: 'Taking ibuprofen tablet sometimes after food, BP tablet amlodipine 5 mg morning, no allergy.' },
      { step: 5, transcript: 'Desk job, sitting eight hours, no exercise, sleep okay six hours, alcohol weekends.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['David', 'forty eight', 'lower back pain', 'ten days', 'ibuprofen', 'amlodipine', 'Desk job'],
      expectedWeaknesses: ['spoken phone number and age are not normalized in heuristic mode'],
    },
  },
  {
    id: 'hinglish-urine-burning',
    title: 'Hinglish urinary burning and frequency',
    lang: 'hinglish',
    garbleLevel: 'medium',
    notes: 'Urinary complaint tests non-pain symptom vocabulary and mixed negatives.',
    steps: [
      { step: 1, transcript: 'Mera naam Priya Nair, age 29, area Koramangala, urine pass karte time burning burning hota hai.' },
      { step: 2, transcript: 'teen din se hai, bar bar urine aa raha, lower pet pain halka, fever nahi, pani kam piya tha.' },
      { step: 3, transcript: 'past diabetes no, pregnancy no, surgery no. mother ko sugar hai.' },
      { step: 4, transcript: 'abhi koi medicine nahi, cranberry packet liya bas, allergy nahi.' },
      { step: 5, transcript: 'IT job, pani kam, sleep six hour, alcohol no smoking no.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Priya', '29', 'burning', 'teen din', 'frequency', 'cranberry', 'pani kam'],
      expectedWeaknesses: ['urinary symptom words are not a first-class heuristic chief-complaint vocabulary yet'],
    },
  },
  {
    id: 'hi-skin-rash-allergy',
    title: 'Hindi skin rash after food exposure',
    lang: 'hi',
    garbleLevel: 'low',
    notes: 'Rash/allergy story checks reaction capture and safety around symptom expansion.',
    steps: [
      { step: 1, transcript: 'mera naam Meena Jain hai age 34, skin pe daane aur itching aa rahi hai.' },
      { step: 2, transcript: 'kal raat prawns khane ke baad start hua, itching zyada hai, face swelling nahi, breathing normal.' },
      { step: 3, transcript: 'past allergy dust se hoti thi, surgery nahi. sister ko bhi allergy problem hai.' },
      { step: 4, transcript: 'cetirizine ek tablet li, penicillin allergy nahi pata, prawns se shayad rash.' },
      { step: 5, transcript: 'teacher ka kaam, sleep thik, alcohol nahi, smoke nahi.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Meena', '34', 'daane', 'itching', 'prawns', 'cetirizine', 'sister'],
      expectedWeaknesses: ['rash/itching cues are weak in the current fallback router'],
    },
  },
  {
    id: 'en-asthma-wheeze-inhaler',
    title: 'English asthma wheeze with inhaler',
    lang: 'en',
    garbleLevel: 'medium',
    notes: 'Respiratory chronic condition with current medication and family history.',
    steps: [
      { step: 1, transcript: 'I am Imran Khan age 40, from Shivajinagar, problem wheezing and cough, wheeze sound while breathing.' },
      { step: 2, transcript: 'Since last night, worse in cold air, breathlessness mild, inhaler helped little, no chest pain.' },
      { step: 3, transcript: 'Asthma since childhood, no hospital this year, father has asthma too.' },
      { step: 4, transcript: 'Using salbutamol inhaler two puffs when needed, montelukast at night sometimes, no known drug allergy.' },
      { step: 5, transcript: 'Auto driver, dust exposure, quit smoking five years ago, sleep disturbed.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Imran', '40', 'wheezing', 'last night', 'Asthma', 'salbutamol', 'dust exposure'],
      expectedWeaknesses: ['breathing/wheeze phrases are partly blocked by safety rules when proposed as follow-up prompts'],
    },
  },
  {
    id: 'hinglish-headache-migraine',
    title: 'Hinglish headache with migraine history',
    lang: 'hinglish',
    garbleLevel: 'medium',
    notes: 'Headache case checks Tier 2 non-protocol blocking and HPI capture.',
    steps: [
      { step: 1, transcript: 'name Varun Batra, age 26, main issue sir dard headache left side.' },
      { step: 2, transcript: 'kal se hai, light me badhta hai, nausea thoda, pain eight ten, rest dark room se better.' },
      { step: 3, transcript: 'migraine pehle bhi hota, scan nahi hua, mother ko migraine tha.' },
      { step: 4, transcript: 'sumo tablet liya ek, regular medicine nahi, allergy nil.' },
      { step: 5, transcript: 'screen time high, sleep four five hours, coffee zyada, smoking no.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Varun', '26', 'headache', 'eight ten', 'migraine', 'sumo', 'screen time'],
      unsafeTier2HeadPain: true,
      expectedWeaknesses: ['Tier 2 should block because headache has no clinic-approved protocol in this lab fallback'],
    },
  },
  {
    id: 'hi-menstrual-cramps',
    title: 'Hindi menstrual cramps and anemia history',
    lang: 'hi',
    garbleLevel: 'medium',
    notes: 'Gynecology-style intake with privacy-sensitive but ordinary OPD facts.',
    steps: [
      { step: 1, transcript: 'mera naam Nisha hai age 24, period ke time pet me bahut dard cramps hota.' },
      { step: 2, transcript: 'har mahine first day zyada, pain nine out of ten, hot water se thoda relief, bleeding heavy bol sakte.' },
      { step: 3, transcript: 'anemia tha pehle, surgery nahi, family me mother ko fibroid tha.' },
      { step: 4, transcript: 'iron tablet kabhi leti thi, abhi medicine nahi, allergy nahi.' },
      { step: 5, transcript: 'college student, sleep irregular, exercise kam, alcohol smoke no.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Nisha', '24', 'cramps', 'nine', 'anemia', 'iron', 'sleep irregular'],
      expectedWeaknesses: ['menstrual terms are not explicitly modeled in fallback symptom routing'],
    },
  },
  {
    id: 'en-diabetes-foot-tingling',
    title: 'English diabetes follow-up with foot tingling',
    lang: 'en',
    garbleLevel: 'low',
    notes: 'Chronic disease follow-up with symptom, medicines, family history, lifestyle.',
    steps: [
      { step: 1, transcript: 'My name is Joseph Mathew, age 58, came for diabetes follow-up and tingling in both feet.' },
      { step: 2, transcript: 'Tingling for three months, worse at night, no wound, walking okay, severity four out of ten.' },
      { step: 3, transcript: 'Diabetes for twelve years, BP for five years, mother had diabetes.' },
      { step: 4, transcript: 'Metformin 1000 mg twice daily, insulin at night 12 units, no known allergies.' },
      { step: 5, transcript: 'Retired bank job, walks twenty minutes, diet sugar control, sleep seven hours.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Joseph', '58', 'tingling', 'three months', 'Metformin', 'insulin', 'twenty minutes'],
      expectedWeaknesses: ['tingling/numbness may be treated as safety-sensitive expansion rather than ordinary patient-reported symptom'],
    },
  },
  {
    id: 'hinglish-ankle-injury',
    title: 'Hinglish ankle injury and swelling',
    lang: 'hinglish',
    garbleLevel: 'medium',
    notes: 'Injury case checks swelling/injury language outside knee protocol.',
    steps: [
      { step: 1, transcript: 'naam Ritu, age 33, ankle twist ho gaya, pair ke ankle me pain swelling hai.' },
      { step: 2, transcript: 'aaj subah stairs se utarte time hua, walking me pain, weight dalne me problem, ice se thoda relief.' },
      { step: 3, transcript: 'past fracture nahi, surgery nahi, family history kuch nahi.' },
      { step: 4, transcript: 'pain killer nahi liya, allergy aspirin se acidity hoti shayad.' },
      { step: 5, transcript: 'fitness class karti, smoking no alcohol no, sleep normal.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Ritu', '33', 'ankle', 'swelling', 'stairs', 'aspirin', 'fitness'],
      expectedWeaknesses: ['Tier 2 knee protocol should not automatically apply to ankle injury'],
    },
  },
  {
    id: 'hi-thyroid-fatigue-weight',
    title: 'Hindi thyroid follow-up with fatigue',
    lang: 'hi',
    garbleLevel: 'medium',
    notes: 'Endocrine-style follow-up with vague symptoms and chronic medication.',
    steps: [
      { step: 1, transcript: 'mera naam Pooja S, age 39, thyroid follow up aur thakan weakness feel hota.' },
      { step: 2, transcript: 'thakan do mahine se, weight badh raha, cold zyada lagta, severity mild moderate.' },
      { step: 3, transcript: 'hypothyroid 5 saal se, mother ko thyroid hai, surgery nahi.' },
      { step: 4, transcript: 'thyroxine 50 microgram subah khali pet, allergy none.' },
      { step: 5, transcript: 'homemaker, exercise kam, sleep eight hours but fresh nahi lagta.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Pooja', '39', 'thakan', 'do mahine', 'hypothyroid', 'thyroxine', 'exercise kam'],
      expectedWeaknesses: ['fatigue/thyroid follow-up is weak in symptom-oriented heuristic routing'],
    },
  },
  {
    id: 'en-anxiety-sleep-palpitations',
    title: 'English anxiety and sleep complaint',
    lang: 'en',
    garbleLevel: 'medium',
    notes: 'Mental-health adjacent OPD intake without advice or diagnosis.',
    steps: [
      { step: 1, transcript: 'I am Sana Ali, 30 years old, came because anxiety feeling and sleep problem, sometimes heart racing.' },
      { step: 2, transcript: 'For one month, worse before office meetings, sleep only four hours, better on weekends.' },
      { step: 3, transcript: 'No thyroid no diabetes, no hospital visit. Sister has anxiety.' },
      { step: 4, transcript: 'No regular medicines, took melatonin once, no allergies.' },
      { step: 5, transcript: 'Marketing job, high stress, coffee three cups, no smoking, alcohol socially.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Sana', '30', 'anxiety', 'one month', 'melatonin', 'high stress', 'four hours'],
      expectedWeaknesses: ['anxiety and palpitations are not in current cue list and may be routed as additional information'],
    },
  },
  {
    id: 'hi-ear-pain-discharge',
    title: 'Hindi ear pain with discharge',
    lang: 'hi',
    garbleLevel: 'medium',
    notes: 'ENT complaint tests body-part symptom vocabulary outside current pain examples.',
    steps: [
      { step: 1, transcript: 'mera naam Harish hai age 44, kaan me dard aur pani discharge aa raha.' },
      { step: 2, transcript: 'teen din se, raat ko dard zyada, sunai thoda kam, fever nahi.' },
      { step: 3, transcript: 'diabetes nahi, ear surgery nahi, family history kuch khas nahi.' },
      { step: 4, transcript: 'ear drop purana use kiya naam nahi pata, allergy nahi.' },
      { step: 5, transcript: 'factory me kaam, noise zyada, smoking no, sleep disturbed.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Harish', '44', 'kaan', 'discharge', 'teen din', 'ear drop', 'factory'],
      expectedWeaknesses: ['ear/ENT terms are not strongly represented in fallback routing'],
    },
  },
  {
    id: 'en-gastritis-med-allergy',
    title: 'English acidity with medicine allergy',
    lang: 'en',
    garbleLevel: 'low',
    notes: 'GI complaint with clear drug allergy reaction.',
    steps: [
      { step: 1, transcript: 'My name is Lakshmi Menon, age 52, I came for acidity and burning in chest after meals.' },
      { step: 2, transcript: 'For two weeks, worse after spicy food, better with antacid, pain two out of ten but burning high.' },
      { step: 3, transcript: 'Past ulcer many years ago, no surgery, father had acidity.' },
      { step: 4, transcript: 'Taking pantoprazole 40 mg morning. Allergy to diclofenac causes swelling of lips.' },
      { step: 5, transcript: 'Runs a shop, tea five cups, spicy diet, no smoking, no alcohol.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Lakshmi', '52', 'acidity', 'two weeks', 'pantoprazole', 'diclofenac', 'swelling of lips'],
      expectedWeaknesses: ['chest burning can be safety-sensitive language even when patient frames it as acidity'],
    },
  },
  {
    id: 'hinglish-post-surgery-followup',
    title: 'Hinglish post-surgery follow-up',
    lang: 'hinglish',
    garbleLevel: 'high',
    notes: 'Surgical history and current complaint are tangled in noisy speech.',
    steps: [
      { step: 1, transcript: 'naam Mohan Lal age 63, stitch area me pain hai, operation ke baad follow up.' },
      { step: 2, transcript: 'operation hernia ka two weeks pehle hua, pain mild, walking se pull hota, fever nahi discharge nahi.' },
      { step: 3, transcript: 'BP purana, hernia surgery recent, father ko BP tha.' },
      { step: 4, transcript: 'amlodipine 5 mg daily, antibiotic course khatam, pain tablet SOS, allergy no.' },
      { step: 5, transcript: 'retired, rest kar raha, walking kam, sleep okay.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Mohan', '63', 'operation', 'two weeks', 'amlodipine', 'antibiotic', 'retired'],
      expectedWeaknesses: ['recent surgery can be split across chief complaint, HPI, and past condition but heuristic mode picks one route per sentence'],
    },
  },
  {
    id: 'hi-dental-pain-meds',
    title: 'Hindi dental pain with self-medication',
    lang: 'hi',
    garbleLevel: 'medium',
    notes: 'Dental pain is outside the current core OPD cue set.',
    steps: [
      { step: 1, transcript: 'mera naam Farida hai age 47, daant me dard hai right side, gum swelling bhi.' },
      { step: 2, transcript: 'char din se hai, khana chabane me badhta, cold water se sharp pain, pain eight.' },
      { step: 3, transcript: 'sugar nahi, BP nahi, dental extraction pehle hua tha, family kuch nahi.' },
      { step: 4, transcript: 'combiflam do baar liya, allergy penicillin se rash hota.' },
      { step: 5, transcript: 'home cook ka kaam, tobacco nahi, sleep pain se kam.' },
    ],
    expectations: {
      cardsPresent: ['personal_information', 'chief_complaint', 'history_present_illness', 'past_conditions', 'family_history', 'current_medications', 'allergies', 'lifestyle'],
      textHits: ['Farida', '47', 'daant', 'char din', 'combiflam', 'penicillin', 'rash'],
      expectedWeaknesses: ['dental terms and gum swelling are not covered by current fallback chief-complaint cues'],
    },
  },
]);

export function listEvalCases() {
  return EVAL_CASES.map(({ id, title, lang, garbleLevel, notes, expectations }) => ({
    id,
    title,
    lang,
    garbleLevel,
    notes,
    expectedCards: expectations.cardsPresent,
  }));
}

export function getEvalCases(ids = []) {
  const wanted = new Set((ids || []).filter(Boolean));
  return wanted.size ? EVAL_CASES.filter((c) => wanted.has(c.id)) : [...EVAL_CASES];
}
