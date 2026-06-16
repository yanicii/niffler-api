import { convertValue, extractByRegex } from './convert';

describe('convertValue', () => {
  describe('no dataType', () => {
    it('returns the raw value unchanged', () => {
      expect(convertValue('hello')).toBe('hello');
      expect(convertValue('1.234,56', undefined)).toBe('1.234,56');
    });
  });

  describe('number (German format)', () => {
    it('parses a plain integer', () => {
      expect(convertValue('42', 'number')).toBe(42);
    });

    it('parses a German decimal (comma as decimal separator)', () => {
      expect(convertValue('1234,56', 'number')).toBe(1234.56);
    });

    it('parses a German-grouped decimal (dot thousands, comma decimal)', () => {
      expect(convertValue('1.234,56', 'number')).toBe(1234.56);
    });

    it('trims surrounding whitespace before parsing', () => {
      expect(convertValue('  58  ', 'number')).toBe(58);
    });

    it('returns null for non-numeric input', () => {
      expect(convertValue('abc', 'number')).toBeNull();
    });

    // Quirk: an empty string coerces to 0 (Number('') === 0), so an empty
    // match yields 0 rather than null. Documented here intentionally.
    it('coerces an empty string to 0', () => {
      expect(convertValue('', 'number')).toBe(0);
    });

    // Known limitation: only the FIRST '.' is stripped, so multi-grouped
    // numbers like "1.234.567,89" do not parse. Pair with `regex` upstream
    // or avoid grouping. This test documents the current behaviour.
    it('does not handle multiple thousands separators', () => {
      expect(convertValue('1.234.567,89', 'number')).toBeNull();
    });
  });

  describe('boolean', () => {
    it('maps truthy tokens to true', () => {
      for (const v of ['true', '1', 'yes', 'TRUE', 'Yes']) {
        expect(convertValue(v, 'boolean')).toBe(true);
      }
    });

    it('maps falsy tokens to false', () => {
      for (const v of ['false', '0', 'no', 'FALSE', 'No']) {
        expect(convertValue(v, 'boolean')).toBe(false);
      }
    });

    it('falls back to string truthiness for other values', () => {
      expect(convertValue('something', 'boolean')).toBe(true);
      expect(convertValue('', 'boolean')).toBe(false);
    });
  });

  it('returns raw for an unknown dataType', () => {
    expect(convertValue('x', 'date')).toBe('x');
  });
});

describe('extractByRegex', () => {
  it('returns the raw value when no pattern is given', () => {
    expect(extractByRegex('2 Zi.')).toBe('2 Zi.');
  });

  it('returns capture group 1 when present', () => {
    expect(extractByRegex('2 Zi.', '(\\d+)\\s*Zi\\.')).toBe('2');
  });

  it('returns the full match when there is no capture group', () => {
    expect(extractByRegex('area: 58 m²', '\\d+')).toBe('58');
  });

  it('returns the raw value when the pattern does not match', () => {
    expect(extractByRegex('no number here', '(\\d+)')).toBe('no number here');
  });

  it('returns the raw value for an invalid regex (swallows the error)', () => {
    expect(extractByRegex('whatever', '([')).toBe('whatever');
  });

  it('composes with convertValue (strip currency, then parse)', () => {
    const stripped = extractByRegex('1.234,56 €', '([\\d\\.]+,?\\d*)\\s*€');
    expect(stripped).toBe('1.234,56');
    expect(convertValue(stripped, 'number')).toBe(1234.56);
  });
});
