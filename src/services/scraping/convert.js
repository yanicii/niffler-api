'use strict';

function convertValue(raw, dataType) {
  if (!dataType) return raw;
  if (dataType === 'number') {
    const num = Number(String(raw).replace(/,/g, '.').trim());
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

module.exports = { convertValue };
