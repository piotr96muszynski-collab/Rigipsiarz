import { describe, expect, it } from 'vitest';
import { parseResume } from './resume';

describe('powrót do projektu po odświeżeniu', () => {
  it('czyta projekt i zakładkę', () => {
    expect(parseResume('{"id":"p1","tab":"list"}')).toEqual({ id: 'p1', tab: 'list' });
  });
  it('nieznana zakładka – sam projekt', () => {
    expect(parseResume('{"id":"p1","tab":"elements"}')).toEqual({ id: 'p1', tab: undefined });
  });
  it('brak albo zepsuty wpis – lista projektów', () => {
    expect(parseResume(null)).toBeNull();
    expect(parseResume('nie json')).toBeNull();
    expect(parseResume('{"tab":"plan"}')).toBeNull();
  });
});
