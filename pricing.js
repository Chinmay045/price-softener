// Shared price math, used by the content script, popup and background worker.
// Understands prices in most world currencies and number styles:
//   ₹1,29,999   $1,299.99   1.299,99 €   1 299,00 €   ¥129,800   CHF 1'299.50   AED 4,999
(function (root) {
  const DEFAULTS = {
    enabled: true,
    percent: 25,        // how much lower prices should look
    natural: true,      // round to believable endings like 84,999 or 14.99
    minAmount: 1000,    // leave small amounts alone; stored in rupees, see RATES
    realInCart: false   // also show real prices on the cart page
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
    '₹': 'INR', 'Rs.': 'INR', 'Rs': 'INR', '₨': 'INR',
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

  // Symbol before the number, or after it.
  const PRICE_SRC =
    `(?<![A-Za-z])(${TOKENS})(${SP}?)(${NUM})(?!\\d)` +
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
  function softenParts(token, num, s) {
    const { value, style } = parseNumber(num);
    const low = lowerAmount(value, s, currencyOf(token), style.decimals);
    return low === value ? null : formatNumber(low, style);
  }

  function maskString(str, s) {
    return str.replace(PRICE_RE, (match, t1, sp1, n1, n2, sp2, t2) => {
      const out = softenParts(t1 !== undefined ? t1 : t2, t1 !== undefined ? n1 : n2, s);
      if (out === null) return match;
      return t1 !== undefined ? t1 + sp1 + out : out + sp2 + t2;
    });
  }

  root.PriceSoftener = {
    DEFAULTS, RATES, SYMBOLS, PRICE_RE, PRICE_ONLY_RE, HINT_RE,
    currencyOf, parseNumber, formatNumber, lowerAmount, formatINR, softenParts, maskString,
    parseAmount: (str) => parseNumber(String(str)).value
  };
})(typeof self !== 'undefined' ? self : globalThis);
