import { describe, it, expect } from 'vitest';
import { transliterateWord, transliterateToHindi } from './hindiEngine';

describe('Indic Hindi Phonetic Transliteration Engine', () => {
  it('correctly transliterates common customer names from dictionary', () => {
    expect(transliterateWord('ramesh')).toBe('रमेश');
    expect(transliterateWord('suresh')).toBe('सुरेश');
    expect(transliterateWord('narayan')).toBe('नारायण');
    expect(transliterateWord('sharma')).toBe('शर्मा');
    expect(transliterateWord('soni')).toBe('सोनी');
    expect(transliterateWord('jain')).toBe('जैन');
  });

  it('correctly transliterates common sarafa jewelry items', () => {
    expect(transliterateWord('anguthi')).toBe('अंगूठी');
    expect(transliterateWord('haar')).toBe('हार');
    expect(transliterateWord('payal')).toBe('पायल');
    expect(transliterateWord('kangan')).toBe('कंगन');
    expect(transliterateWord('jhumka')).toBe('झुमका');
    expect(transliterateWord('mangalsutra')).toBe('मंगलसूत्र');
  });

  it('correctly transliterates financial sarafa terms', () => {
    expect(transliterateWord('girvi')).toBe('गिरवी');
    expect(transliterateWord('byaj')).toBe('ब्याज');
    expect(transliterateWord('jangad')).toBe('जांगड़');
    expect(transliterateWord('udhar')).toBe('उधार');
    expect(transliterateWord('khata')).toBe('खाता');
  });

  it('transliterates full customer phrases and titles', () => {
    expect(transliterateToHindi('ramesh kumar sharma')).toBe('रमेश कुमार शर्मा');
    expect(transliterateToHindi('narayan soni')).toBe('नारायण सोनी');
  });
});
