import { describe, expect, it } from 'vitest';
import { sheetDragAction, sheetFollow } from './sheetDrag';

describe('przeciąganie panelu za kreskę', () => {
  it('krótki ruch to nic (zostaje dotknięcie)', () => {
    expect(sheetDragAction(20, 400)).toBeNull();
    expect(sheetDragAction(-30, 500)).toBeNull();
  });
  it('dłuższy ruch w dół zwija, w górę rozwija', () => {
    expect(sheetDragAction(60, 500)).toBe('down');
    expect(sheetDragAction(-60, 500)).toBe('up');
  });
  it('szybkie machnięcie wystarcza na krótkim odcinku', () => {
    expect(sheetDragAction(30, 40)).toBe('down');
    expect(sheetDragAction(-24, 30)).toBe('up');
    expect(sheetDragAction(10, 5)).toBeNull();
  });
  it('panel idzie za palcem tylko tam, gdzie coś się stanie', () => {
    expect(sheetFollow(80, false, true)).toBe(80);
    expect(sheetFollow(80, true, false)).toBe(12);
    expect(sheetFollow(-200, true, false)).toBe(-60);
    expect(sheetFollow(-200, false, true)).toBe(-12);
  });
});
