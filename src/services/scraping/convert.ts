export function convertValue(raw: any, dataType?: string): any {
  if (!dataType) return raw;
  if (dataType === 'number') {
    const num = Number(String(raw).replace('.', '').replace(',', '.').trim());
    return Number.isFinite(num) ? num : null;
  }
  if (dataType === 'boolean') {
    const s = String(raw).trim().toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'no') return false;
    return Boolean(s);
  }
  return raw;
}

export function extractByRegex(raw: any, pattern?: string): any {
  if (!pattern) return raw;
  try {
    const input = String(raw);
    const re = new RegExp(pattern);
    const match = input.match(re);
    if (!match) return raw;
    return match[1] != null ? match[1] : match[0];
  } catch (_) {
    return raw;
  }
}
