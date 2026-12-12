// Shared price math, used by the content script, popup and background worker.
// Understands prices in most world currencies and number styles:
//   ₹1,29,999   $1,299.99   1.299,99 €   1 299,00 €   ¥129,800   CHF 1'299.50   AED 4,999
(function (root) {
  const DEFAULTS = {
    enabled: true,
    percent: 25,        // how much lower prices should look
    natural: true,      // round to believable endings like 84,999 or 14.99
    minAmount: 1000,    // leave small amounts alone; stored in rupees, see RATES
    realInCart: false,  // also show real prices on the cart page
    currency: 'auto'    // popup's display currency: 'auto' or a code like 'INR'
  };

  // Rough value of one unit in rupees. Only used to decide whether a price is
  // above the "only change prices above" threshold, so approximate is fine.
  const RATES = {
    INR: 1, USD: 88, EUR: 102, GBP: 117, JPY: 0.58, CNY: 12.3, AUD: 58, CAD: 63,
    NZD: 52, SGD: 68, HKD: 11.3, TWD: 2.8, AED: 24, SAR: 23.5, QAR: 24, KWD: 287,
    BHD: 234, OMR: 229, CHF: 110, SEK: 9.3, NOK: 8.7, DKK: 13.7, PLN: 24, CZK: 4,
    HUF: 0.25, RON: 20, TRY: 2.1, ILS: 24, EGP: 1.8, ZAR: 5, NGN: 0.06, KES: 0.68,
    BRL: 16, MXN: 4.8, ARS: 0.09, CLP: 0.093, COP: 0.022, PEN: 23.5, KRW: 0.062,
    RUB: 1.1, MYR: 21, IDR: 0.0054, THB: 2.7, PHP: 1.5, VND: 0.0034, PKR: 0.31,
    BDT: 0.72, LKR: 0.29, NPR: 0.62
  };

  // Symbols and local abbreviations -> currency code.
  const SYMBOLS = {
    '₹': 'INR', '₨': 'INR', 'Rs.': 'INR', 'Rs': 'INR', 'RS.': 'INR', 'RS': 'INR',
    'rs.': 'INR', 'rs': 'INR', 'R.s.': 'INR', 'inr': 'INR', 'Inr': 'INR',
    'Rupees': 'INR', 'Rupee': 'INR', 'rupees': 'INR', 'rupee': 'INR', 'RUPEES': 'INR', 'RUPEE': 'INR',
    'US$': 'USD', 'US $': 'USD', '$': 'USD',
    'C$': 'CAD', 'CA$': 'CAD', 'A$': 'AUD', 'AU$': 'AUD', 'AU $': 'AUD',
    'NZ$': 'NZD', 'S$': 'SGD', 'HK$': 'HKD', 'NT$': 'TWD', 'R$': 'BRL', 'MX$': 'MXN',
    '€': 'EUR', '£': 'GBP', '¥': 'JPY', '￥': 'JPY', '円': 'JPY', '元': 'CNY',
    '₩': 'KRW', '₽': 'RUB', '₺': 'TRY', '₪': 'ILS', '₱': 'PHP', '฿': 'THB',
    '₫': 'VND', '₦': 'NGN', 'E£': 'EGP',
    'zł': 'PLN', 'kr.': 'DKK', 'kr': 'SEK', 'Kč': 'CZK', 'Ft': 'HUF', 'lei': 'RON',
    'RM': 'MYR', 'Rp': 'IDR', 'KSh': 'KES',
    'د.إ': 'AED', 'ر.س': 'SAR', 'ر.ق': 'QAR', 'د.ك': 'KWD', 'ج.م': 'EGP'
  };

  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const TOKENS = [...Object.keys(SYMBOLS), ...Object.keys(RATES)]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join('|');

  const SP = '[ \\u00A0\\u202F]';
  // Digits with optional grouping (1,29,999 / 1.299 / 1 299 / 1'299) and decimals.
  const NUM = `\\d{1,3}(?:[,.'’]\\d{2,3}|${SP}\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?`;

  // Short forms after the number: ₹2.5 lakh, Rs 1.2 crore, $50K.
  const UNITS = { lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, L: 1e5, crore: 1e7, crores: 1e7, cr: 1e7, Cr: 1e7, k: 1e3, K: 1e3 };
  const UNIT_SRC = Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|');

  // Symbol before the number (optionally with a short form), or after it.
  const PRICE_SRC =
    `(?<![A-Za-z])(${TOKENS})(${SP}?)(${NUM})(?!\\d)(?:(${SP}?)(${UNIT_SRC})\\.?(?![A-Za-z]))?` +
    `|(?<![\\d.,])(${NUM})(${SP}?)(${TOKENS})(?![A-Za-z])`;
  const PRICE_RE = new RegExp(PRICE_SRC, 'g');
  const PRICE_ONLY_RE = new RegExp(`^\\s*(?:${PRICE_SRC})\\s*$`);
  // Cheap pre-check: does this text mention a currency at all?
  const HINT_RE = new RegExp(TOKENS);

  function currencyOf(token) {
    const t = token.trim();
    return SYMBOLS[t] || (RATES[t] ? t : 'USD');
  }

  // Works out the value of a number string and how it was written, so the
  // softened number can be written the same way.
  function parseNumber(raw) {
    const seps = [...raw.matchAll(/\D/g)];
    let decIndex = -1;
    if (seps.length) {
      const last = seps[seps.length - 1];
      const tail = raw.length - last.index - 1;
      const sameKind = seps.filter((m) => m[0] === last[0]).length;
      if ((last[0] === '.' || last[0] === ',') && tail <= 2 && sameKind === 1) {
        decIndex = last.index;
      }
    }
    const intPart = decIndex >= 0 ? raw.slice(0, decIndex) : raw;
    const frac = decIndex >= 0 ? raw.slice(decIndex + 1) : '';
    const groupSep = intPart.match(/\D/);
    const groups = intPart.split(/\D/);
    const value = parseFloat(intPart.replace(/\D/g, '') + (frac ? '.' + frac : ''));
    return {
      value,
      style: {
        thou: groupSep ? groupSep[0] : '',
        dec: decIndex >= 0 ? raw[decIndex] : (groupSep && groupSep[0] === ',' ? '.' : ','),
        decimals: frac.length,
        indian: groups.length > 2 && groups.slice(1, -1).some((g) => g.length === 2)
      }
    };
  }

  function formatNumber(v, style) {
    let [i, f] = v.toFixed(style.decimals).split('.');
    if (style.thou) {
      if (style.indian && i.length > 3) {
        const head = i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, style.thou);
        i = head + style.thou + i.slice(-3);
      } else {
        i = i.replace(/\B(?=(\d{3})+(?!\d))/g, style.thou);
      }
    }
    return f ? i + style.dec + f : i;
  }

  // Believable endings: 84,999 / 8,499 / 849 / 84, keeping the original's cents
  // (so $1,299.99 becomes $969.99 and 1.299,00 € becomes 969,00 €).
  function naturalize(v, cents) {
    const step = v >= 10000 ? 1000 : v >= 1000 ? 100 : v >= 100 ? 10 : 1;
    let base = step === 1 ? Math.floor(v) : Math.round(v / step) * step - 1;
    if (base < 1) base = Math.max(1, Math.floor(v));
    return base + cents;
  }

  function lowerAmount(n, s, currency = 'INR', decimals = 0) {
    if (!isFinite(n) || s.percent <= 0) return n;
    if (n * (RATES[currency] || 1) < s.minAmount) return n;
    let v = n * (1 - s.percent / 100);
    const unit = Math.pow(10, -decimals);
    const cents = decimals > 0 ? Math.round((n % 1) / unit) * unit : 0;
    v = s.natural ? naturalize(v, cents) : Math.round(v / unit) * unit;
    v = Math.max(decimals > 0 ? 0.01 : 1, v);
    return v < n ? v : n;
  }

  // Kept for older callers: Indian-style formatting.
  function formatINR(n, decimals) {
    return n.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  // Softens one price given its currency token and number string.
  function softenParts(token, num, s, unit) {
    const { value, style } = parseNumber(num);
    if (unit && value < 1000) {
      // "2.5 lakh": check the threshold on the full amount, keep the short form.
      const mult = UNITS[unit.replace('.', '')] || 1;
      if (lowerAmount(value * mult, s, currencyOf(token), 0) === value * mult) return null;
      const v = value * (1 - s.percent / 100);
      let out = v < 10 ? Math.round(v * 10) / 10 : Math.round(v);
      out = Math.max(0.1, out);
      const decimals = Number.isInteger(out) ? 0 : 1;
      return out < value ? formatNumber(out, { ...style, decimals, dec: style.decimals ? style.dec : '.' }) : null;
    }
    const low = lowerAmount(value, s, currencyOf(token), style.decimals);
    return low === value ? null : formatNumber(low, style);
  }

  // Splits a PRICE_RE / PRICE_ONLY_RE match into its parts.
  function partsOf(m) {
    return m[1] !== undefined
      ? { before: true, token: m[1], space: m[2], num: m[3], unitSpace: m[4] || '', unit: m[5] || '' }
      : { before: false, token: m[8], space: m[7], num: m[6], unitSpace: '', unit: '' };
  }

  function maskString(str, s) {
    return str.replace(PRICE_RE, (...m) => {
      const p = partsOf(m);
      const out = softenParts(p.token, p.num, s, p.unit);
      if (out === null) return m[0];
      const rest = m[0].slice(m[0].indexOf(p.num, p.before ? p.token.length : 0) + p.num.length);
      return p.before ? p.token + p.space + out + rest : out + p.space + p.token;
    });
  }

  root.PriceSoftener = {
    DEFAULTS, RATES, SYMBOLS, PRICE_RE, PRICE_ONLY_RE, HINT_RE,
    currencyOf, parseNumber, formatNumber, lowerAmount, formatINR, softenParts, partsOf, maskString,
    parseAmount: (str) => parseNumber(String(str)).value
  };
})(typeof self !== 'undefined' ? self : globalThis);
