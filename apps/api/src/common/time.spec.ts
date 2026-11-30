import { parseTimeToMinutes } from './time';

describe('parseTimeToMinutes', () => {
  it('converts one- and two-digit hours with two-digit minutes', () => {
    expect(parseTimeToMinutes('9:05')).toBe(545);
    expect(parseTimeToMinutes('09:05')).toBe(545);
    expect(parseTimeToMinutes('23:59')).toBe(1439);
  });

  it('returns null when the input does not match the accepted HH:MM shape', () => {
    expect(parseTimeToMinutes(' 9:05 ')).toBeNull();
    expect(parseTimeToMinutes('9:5')).toBeNull();
    expect(parseTimeToMinutes('')).toBeNull();
  });
});
