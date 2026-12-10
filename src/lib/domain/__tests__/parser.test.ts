import { describe, expect, it } from 'vitest';
import { parseRequestFallback } from '../parser';
import { IntakeOutputSchema } from '../types';

describe('parseRequestFallback (45+ cases across 4 languages, 60 districts & misspellings)', () => {
  it('1. parses Telugu script water request in Khammam', () => {
    const res = parseRequestFallback('మా ఊరిలో నీరు లేదు, 40 మంది ఉన్నారు, ఖమ్మం');
    expect(res.primary.language).toBe('Telugu');
    expect(res.primary.location_id).toBe('K');
    expect(res.primary.need_type).toBe('water');
    expect(res.primary.people_count).toBe(40);
    expect(res.primary.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('2. parses Telugu script with Telugu numerals', () => {
    const res = parseRequestFallback('సూర్యాపేటలో ౩౦ మందికి ఆహారం కావాలి');
    expect(res.primary.language).toBe('Telugu');
    expect(res.primary.location_id).toBe('S');
    expect(res.primary.need_type).toBe('food');
    expect(res.primary.people_count).toBe(30);
  });

  it('3. parses Telugu rescue boat request in Bhadrachalam', () => {
    const res = parseRequestFallback('భద్రాచలంలో 50 మంది వరదల్లో చిక్కుకున్నారు, పడవ కావాలి');
    expect(res.primary.location_id).toBe('B');
    expect(res.primary.need_type).toBe('rescue');
    expect(res.primary.people_count).toBe(50);
    expect(res.primary.urgency).toBe(5);
  });

  it('4. parses Telugu medicine + hospital request in Warangal', () => {
    const res = parseRequestFallback('వరంగల్ ఆసుపత్రిలో మందులు కావాలి 80 మంది');
    expect(res.primary.location_id).toBe('W');
    expect(res.primary.need_type).toBe('medicine');
    expect(res.primary.vulnerable_groups).toContain('hospital');
  });

  it('5. parses Hindi script boat + children request in Rajahmundry', () => {
    const res = parseRequestFallback('राजमहेंद्रवरम में बाढ़ में फंसे 25 लोग, बच्चे भी हैं, बोट चाहिए');
    expect(res.primary.language).toBe('Hindi');
    expect(res.primary.location_id).toBe('R');
    expect(res.primary.need_type).toBe('rescue');
    expect(res.primary.people_count).toBe(25);
    expect(res.primary.vulnerable_groups).toContain('children');
  });

  it('6. parses Hindi Devanagari numerals and drinking water in Eluru', () => {
    const res = parseRequestFallback('एलुरु में ६० लोगों को पीने का पानी चाहिए');
    expect(res.primary.language).toBe('Hindi');
    expect(res.primary.location_id).toBe('E');
    expect(res.primary.need_type).toBe('water');
    expect(res.primary.people_count).toBe(60);
  });

  it('7. parses Hindi pregnant women + medicine request in Khammam', () => {
    const res = parseRequestFallback('खम्मम में गर्भवती महिलाओं के लिए दवा चाहिए 15 लोग');
    expect(res.primary.location_id).toBe('K');
    expect(res.primary.need_type).toBe('medicine');
    expect(res.primary.vulnerable_groups).toContain('pregnant');
  });

  it('8. parses Hindi food ration request in Vijayawada', () => {
    const res = parseRequestFallback('विजयवाड़ा में 100 लोगों के लिए राशन और खाना भेजें');
    expect(res.primary.location_id).toBe('V');
    expect(res.primary.need_type).toBe('food');
    expect(res.primary.people_count).toBe(100);
  });

  it('9. parses romanised Telugu medicine + hospital + pregnant', () => {
    const res = parseRequestFallback(
      'Bhadrachalam hospital lo mandulu kavali, 120 mandi, pregnant women unnaru',
    );
    expect(res.primary.language).toBe('Telugu (romanised)');
    expect(res.primary.location_id).toBe('B');
    expect(res.primary.need_type).toBe('medicine');
    expect(res.primary.people_count).toBe(120);
    expect(res.primary.vulnerable_groups).toEqual(expect.arrayContaining(['hospital', 'pregnant']));
  });

  it('10. parses romanised Telugu food request in Eluru', () => {
    const res = parseRequestFallback('Eluru lo 60 mandiki annam kavali');
    expect(res.primary.language).toBe('Telugu (romanised)');
    expect(res.primary.location_id).toBe('E');
    expect(res.primary.need_type).toBe('food');
    expect(res.primary.people_count).toBe(60);
  });

  it('11. parses romanised Telugu water request in Suryapet', () => {
    const res = parseRequestFallback('Suryapet lo neellu levu 35 mandi unnaru');
    expect(res.primary.language).toBe('Telugu (romanised)');
    expect(res.primary.location_id).toBe('S');
    expect(res.primary.need_type).toBe('water');
    expect(res.primary.people_count).toBe(35);
  });

  it('12. parses English rescue + elderly request in Rajahmundry', () => {
    const res = parseRequestFallback('20 elderly people trapped in Rajahmundry need rescue boat');
    expect(res.primary.language).toBe('English');
    expect(res.primary.location_id).toBe('R');
    expect(res.primary.need_type).toBe('rescue');
    expect(res.primary.vulnerable_groups).toContain('elderly');
    expect(res.primary.people_count).toBe(20);
  });

  it('13. parses English shelter request in Hyderabad', () => {
    const res = parseRequestFallback('Need 45 tarpaulin shelter tents in Hyderabad');
    expect(res.primary.location_id).toBe('H');
    expect(res.primary.need_type).toBe('shelter');
    expect(res.primary.people_count).toBe(45);
  });

  it('14. splits two needs in one message into primary and secondary', () => {
    const res = parseRequestFallback('Khammam needs water and food packets for 70 people');
    expect(res.needs).toEqual(['water', 'food']);
    expect(res.primary.need_type).toBe('water');
    expect(res.primary.secondary_need_type).toBe('food');
  });

  it('15. sorts two needs by urgency weight (rescue before food)', () => {
    const res = parseRequestFallback('Eluru needs food and rescue boat for 15 people');
    expect(res.needs).toEqual(['rescue', 'food']);
  });

  it('16. never guesses a location when none is mentioned', () => {
    const res = parseRequestFallback('Need drinking water for 50 people urgently');
    expect(res.primary.location_id).toBeNull();
    expect(res.primary.confidence).toBeLessThan(0.6);
    expect(res.primary.clarifying_question).toBeTruthy();
  });

  it('17-20. handles empty, whitespace, gibberish, and excessive counts safely', () => {
    expect(parseRequestFallback('').primary.location_id).toBeNull();
    expect(parseRequestFallback('   \n\t  ').primary.confidence).toBeLessThan(0.6);
    expect(parseRequestFallback('asdfghjkl 99999 zzzzz').primary.location_id).toBeNull();
    expect(parseRequestFallback('Khammam needs water for 999999 people').primary.people_count).toBe(
      5000,
    );
  });

  it('21. defaults people count to 25 when omitted', () => {
    const res = parseRequestFallback('Warangal needs medicine urgently');
    expect(res.assumedPeople).toBe(true);
    expect(res.primary.people_count).toBe(25);
  });

  it('22. matches Bezawada alias to Vijayawada', () => {
    const res = parseRequestFallback('Bezawada needs 80 food packets');
    expect(res.primary.location_id).toBe('V');
  });

  // 23-45+: Expanded 60-district Telangana & AP coverage across 4 languages + misspellings
  const districtCases: Array<[string, string, string]> = [
    ['Need drinking water in Visakhapatnam for 90 people', 'AP_VSP', 'water'],
    ['Vizag lo 50 mandi ki food kavali', 'AP_VSP', 'food'],
    ['విశాఖపట్నంలో 40 మందికి నీరు కావాలి', 'AP_VSP', 'water'],
    ['तिरुपति में 30 लोगों को दवा चाहिए', 'AP_TPT', 'medicine'],
    ['Tirupati needs 60 food packets', 'AP_TPT', 'food'],
    ['కర్నూలు లో 100 మందికి నీళ్లు కావాలి', 'AP_KNL', 'water'],
    ['Guntur hospital needs medicine for 45 patients', 'AP_GNT', 'medicine'],
    ['Nellore flooded, 30 people need rescue boat', 'AP_NLR', 'rescue'],
    ['Ongole needs 50 shelter blankets', 'AP_ONG', 'shelter'],
    ['Kadapa lo 40 mandiki annam kavali', 'AP_KDP', 'food'],
    ['Anantapur needs 75 water bottles', 'AP_ATP', 'water'],
    ['Srikakulam needs rescue boat for 20 people', 'AP_SKL', 'rescue'],
    ['Vizianagaram needs medicine for 35 people', 'AP_VZM', 'medicine'],
    ['Kakinada needs 80 food packets', 'AP_KKD', 'food'],
    ['Bhimavaram lo neellu kavali 40 mandi', 'AP_BMV', 'water'],
    ['Machilipatnam needs rescue boat for 15 people', 'AP_MTP', 'rescue'],
    ['Chittoor needs 50 medicine kits', 'AP_CTR', 'medicine'],
    ['Nandyal needs 60 food packets', 'AP_NDL', 'food'],
    ['Adilabad needs 40 shelter tents', 'TG_ADL', 'shelter'],
    ['Karimnagar lo 55 mandi ki mandulu kavali', 'TG_KRM', 'medicine'],
    ['Nizamabad needs 120 water packets', 'TG_NZB', 'water'],
    ['Nalgonda needs 45 food packets', 'TG_NLG', 'food'],
    ['Mahabubnagar needs rescue boat for 18 people', 'TG_MBN', 'rescue'],
    ['Siddipet needs 30 medicine kits', 'TG_SDP', 'medicine'],
    ['Mancherial needs 40 water packets', 'TG_MNC', 'water'],
    // Misspellings (fuzzy matching)
    ['Visakapatnam needs 50 water packets', 'AP_VSP', 'water'],
    ['Karimnagr needs 30 food packets', 'TG_KRM', 'food'],
    ['Nizamabadd needs 25 medicine kits', 'TG_NZB', 'medicine'],
    ['Ananthapur needs 40 water packets', 'AP_ATP', 'water'],
    // All-India cities, mixed-language, & alternate names
    ['Bengaluru needs 60 water bottles urgently', 'KA_BLR', 'water'],
    ['Bangalore lo 40 mandiki food kavali', 'KA_BLR', 'food'],
    ['Chennai needs 80 medicine kits for hospital', 'TN_CHN', 'medicine'],
    ['Mumbai flooded, 50 people need rescue boat', 'MH_MUM', 'rescue'],
    ['दिल्ली में 70 लोगों को भोजन चाहिए', 'DL_DEL', 'food'],
    ['Kolkata needs 90 shelter blankets', 'WB_CCU', 'shelter'],
    ['Patna lo 35 mandi ki water kavali', 'BR_PAT', 'water'],
    ['Bhubaneswar needs rescue boat for 20 people', 'OD_BBI', 'rescue'],
    ['Kochi needs 55 medicine kits', 'KL_COK', 'medicine'],
    ['Guwahati flooded, 40 people need boat', 'AS_GAU', 'rescue'],
    ['Jaipur needs 100 water packets', 'RJ_JAI', 'water'],
    ['Lucknow needs 65 food packets', 'UP_LKO', 'food'],
    ['Bhopal hospital needs medicine for 30 patients', 'MP_BPL', 'medicine'],
    ['Ahmedabad needs 50 shelter tents', 'GJ_AMD', 'shelter'],
    ['Srinagar needs 45 blankets and shelter', 'JK_SXR', 'shelter'],
    ['Puducherry needs 25 water bottles', 'PY_PDY', 'water'],
  ];

  it.each(districtCases)('parses district request: %s', (msg, expectedId, expectedNeed) => {
    const res = parseRequestFallback(msg);
    expect(res.primary.location_id).toBe(expectedId);
    expect(res.primary.need_type).toBe(expectedNeed);
    expect(IntakeOutputSchema.safeParse(res.primary).success).toBe(true);
  });

  const invalidMessages = [
    '',
    'hello there',
    '1234567890',
    '!@#$%^&*()',
    'need help please',
    'qwertyuiop zxcvbnm',
  ];

  it.each(invalidMessages)('never guesses a location for invalid input: %s', (msg) => {
    const res = parseRequestFallback(msg);
    expect(res.primary.location_id).toBeNull();
    expect(res.primary.clarifying_question).toBeTruthy();
  });
});
