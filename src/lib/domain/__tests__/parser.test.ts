import { describe, expect, it } from 'vitest';
import { parseRequestFallback } from '../parser';
import { IntakeOutputSchema } from '../types';

describe('parseRequestFallback (multilingual + edge cases)', () => {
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

  it('4. parses Telugu medicine + hospital request', () => {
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

  it('6. parses Hindi Devanagari numerals and drinking water', () => {
    const res = parseRequestFallback('एलुरु में ६० लोगों को पीने का पानी चाहिए');
    expect(res.primary.language).toBe('Hindi');
    expect(res.primary.location_id).toBe('E');
    expect(res.primary.need_type).toBe('water');
    expect(res.primary.people_count).toBe(60);
  });

  it('7. parses Hindi pregnant women + medicine request', () => {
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

  it('17. handles empty string input safely', () => {
    const res = parseRequestFallback('');
    expect(res.primary.location_id).toBeNull();
    expect(res.primary.confidence).toBeLessThan(0.6);
    expect(IntakeOutputSchema.safeParse(res.primary).success).toBe(true);
  });

  it('18. handles whitespace-only input safely', () => {
    const res = parseRequestFallback('   \n\t  ');
    expect(res.primary.location_id).toBeNull();
    expect(res.primary.confidence).toBeLessThan(0.6);
  });

  it('19. handles gibberish / unknown place name without guessing', () => {
    const res = parseRequestFallback('asdfghjkl 99999 zzzzz');
    expect(res.primary.location_id).toBeNull();
    expect(res.primary.confidence).toBeLessThan(0.6);
  });

  it('20. clamps excessive people count to 5000', () => {
    const res = parseRequestFallback('Khammam needs water for 999999 people');
    expect(res.primary.people_count).toBe(5000);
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

  it('23. validates every output against IntakeOutputSchema', () => {
    const samples = [
      'ఖమ్మంలో నీరు లేదు',
      'Bhadrachalam lo mandulu kavali',
      'राजमहेंद्रवरम में बोट चाहिए',
      'Unknown place help',
    ];
    for (const s of samples) {
      const res = parseRequestFallback(s);
      expect(IntakeOutputSchema.safeParse(res.primary).success).toBe(true);
    }
  });
});

