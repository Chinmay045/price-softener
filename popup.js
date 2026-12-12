const { DEFAULTS, RATES, SYMBOLS, lowerAmount, maskString } = self.PriceSoftener;

const el = (id) => document.getElementById(id);
let settings = { ...DEFAULTS };

// ---------- working out which currency to show ----------
// "Auto" uses, in order: the prices on the page you're looking at, the site's
// country domain (.in, .co.uk, .de...), your location (computer time zone),
// your browser language, and finally US dollars.

const REGION_CURRENCY = {
  IN: 'INR', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', HK: 'HKD',
  JP: 'JPY', CN: 'CNY', KR: 'KRW', TW: 'TWD', AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD',
  BH: 'BHD', OM: 'OMR', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK',
  HU: 'HUF', RO: 'RON', TR: 'TRY', IL: 'ILS', EG: 'EGP', ZA: 'ZAR', NG: 'NGN', KE: 'KES',
  BR: 'BRL', MX: 'MXN', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', RU: 'RUB', MY: 'MYR',
  ID: 'IDR', TH: 'THB', PH: 'PHP', VN: 'VND', PK: 'PKR', BD: 'BDT', LK: 'LKR', NP: 'NPR',
  DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', IE: 'EUR',
  PT: 'EUR', FI: 'EUR', GR: 'EUR', SK: 'EUR', SI: 'EUR', LU: 'EUR', EE: 'EUR', LV: 'EUR',
  LT: 'EUR', HR: 'EUR', CY: 'EUR', MT: 'EUR'
};

// Country domains that differ from their region code.
const DOMAIN_REGION = { uk: 'GB' };

const TIMEZONE_REGION = {
  'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA',
  'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Bahrain': 'BH', 'Asia/Muscat': 'OM',
  'Asia/Singapore': 'SG', 'Asia/Tokyo': 'JP', 'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK',
  'Asia/Taipei': 'TW', 'Asia/Seoul': 'KR', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD',
  'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP', 'Asia/Katmandu': 'NP', 'Asia/Kuala_Lumpur': 'MY',
  'Asia/Jakarta': 'ID', 'Asia/Bangkok': 'TH', 'Asia/Manila': 'PH', 'Asia/Ho_Chi_Minh': 'VN',
  'Asia/Saigon': 'VN', 'Asia/Jerusalem': 'IL', 'Europe/London': 'GB', 'Europe/Dublin': 'IE',
  'Europe/Zurich': 'CH', 'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK',
  'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU', 'Europe/Bucharest': 'RO',
  'Europe/Istanbul': 'TR', 'Europe/Moscow': 'RU', 'Africa/Cairo': 'EG', 'Africa/Johannesburg': 'ZA',
  'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'America/Toronto': 'CA', 'America/Vancouver': 'CA',
  'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
  'America/Mexico_City': 'MX', 'America/Sao_Paulo': 'BR', 'America/Argentina/Buenos_Aires': 'AR',
  'America/Buenos_Aires': 'AR', 'America/Santiago': 'CL', 'America/Bogota': 'CO',
  'America/Lima': 'PE', 'Pacific/Auckland': 'NZ'
};

const DOLLARS = new Set(['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'TWD', 'MXN']);
const NO_CENTS = new Set(['INR', 'JPY', 'KRW', 'VND', 'IDR', 'CLP', 'HUF', 'COP', 'TWD']);

function currencyFromDomain(hostname) {
  const tld = hostname.split('.').pop().toLowerCase();
  const region = DOMAIN_REGION[tld] || tld.toUpperCase();
  return tld.length === 2 ? REGION_CURRENCY[region] || null : null;
}

function currencyFromLocation() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const region = TIMEZONE_REGION[tz] ||
      (tz.startsWith('Europe/') ? 'DE' : tz.startsWith('Australia/') ? 'AU' :
       tz.startsWith('America/') ? 'US' : null);
    return region ? REGION_CURRENCY[region] : null;
  } catch (e) {
    return null;
  }
}

function currencyFromLanguage() {
  try {
    const region = new Intl.Locale(navigator.language).region;
    return region ? REGION_CURRENCY[region] || null : null;
  } catch (e) {
    return null;
  }
}

// Runs inside the shopping page: counts which currency its prices use.
function countPageCurrencies(source, map) {
  const text = (document.body ? document.body.innerText : '').slice(0, 300000);
  const counts = {};
  for (const m of text.matchAll(new RegExp(source, 'g'))) {
    const token = (m[1] || m[2]).trim();
    const code = map[token] || token;
    counts[code] = (counts[code] || 0) + 1;
  }
  return counts;
}

async function currencyFromPage(tab) {
  if (!tab || !/^https?:/.test(tab.url || '')) return null;
  const tokens = [...Object.keys(SYMBOLS), ...Object.keys(RATES)]
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const source = `(?<![A-Za-z])(${tokens})[ \\u00A0\\u202F]?\\d|\\d[ \\u00A0\\u202F]?(${tokens})(?![A-Za-z])`;
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: countPageCurrencies,
      args: [source, SYMBOLS]
    });
    const counts = (result && result.result) || {};
    let best = null;
    for (const [code, n] of Object.entries(counts)) {
      if (RATES[code] && (!best || n > counts[best])) best = code;
    }
    // "$" alone could be any dollar; the site's domain can tell which.
    const domain = currencyFromDomain(new URL(tab.url).hostname);
    if (best === 'USD' && domain && DOLLARS.has(domain)) best = domain;
    if (best === 'JPY' && domain === 'CNY') best = 'CNY';
    return best;
  } catch (e) {
    return null;   // pages Chrome doesn't let extensions read, e.g. the Web Store
  }
}

let autoCurrency = currencyFromLocation() || currencyFromLanguage() || 'USD';

async function detectAutoCurrency(tab) {
  const fromSite = (await currencyFromPage(tab)) ||
    (tab && /^https?:/.test(tab.url || '') ? currencyFromDomain(new URL(tab.url).hostname) : null);
  if (fromSite && fromSite !== autoCurrency) {
    autoCurrency = fromSite;
    fillCurrencyList();
    render();
  }
}

function displayCurrency() {
  return settings.currency && settings.currency !== 'auto' && RATES[settings.currency]
    ? settings.currency : autoCurrency;
}

// ---------- money formatting for the chosen currency ----------

function formatterFor(code) {
  const digits = NO_CENTS.has(code) ? 0 : 2;
  const locale = code === 'INR' ? 'en-IN' : navigator.language;
  return new Intl.NumberFormat(locale + '-u-nu-latn', {
    style: 'currency', currency: code, minimumFractionDigits: digits, maximumFractionDigits: digits
  });
}

// A gift worth about ₹1,30,000 in the chosen currency, with a believable ending.
function sampleFor(code) {
  const v = 129999 / (RATES[code] || 1);
  const step = v >= 10000 ? 1000 : v >= 1000 ? 100 : v >= 100 ? 10 : 1;
  const base = Math.max(1, Math.round(v / step) * step - 1);
  return NO_CENTS.has(code) ? base : base + 0.99;
}

function symbolOf(code) {
  const part = formatterFor(code).formatToParts(0).find((p) => p.type === 'currency');
  return part ? part.value : code;
}

const names = (() => {
  try { return new Intl.DisplayNames(['en'], { type: 'currency' }); } catch (e) { return null; }
})();
const nameOf = (code) => (names && names.of(code)) || code;

const POPULAR = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'SGD', 'CAD', 'AUD', 'JPY'];

function fillCurrencyList() {
  const select = el('currency');
  const others = Object.keys(RATES).filter((c) => !POPULAR.includes(c))
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  const option = (value, label) => `<option value="${value}">${label}</option>`;
  select.innerHTML =
    option('auto', `Auto (${symbolOf(autoCurrency) === autoCurrency ? autoCurrency : symbolOf(autoCurrency) + ' ' + autoCurrency})`) +
    [...POPULAR, ...others].map((c) => option(c, `${nameOf(c)} (${symbolOf(c)})`)).join('');
  select.value = settings.currency || 'auto';
}

// ---------- settings ----------

function render() {
  const code = displayCurrency();
  const money = formatterFor(code);
  const sample = sampleFor(code);
  const rate = RATES[code] || 1;

  el('enabled').checked = settings.enabled;
  el('percent').value = settings.percent;
  el('percentLabel').textContent = settings.percent + '%';
  el('natural').checked = settings.natural;
  el('realInCart').checked = settings.realInCart;
  el('currency').value = settings.currency || 'auto';
  el('minSymbol').textContent = '(' + symbolOf(code) + ')';
  el('minAmount').value = Math.round(settings.minAmount / rate);

  const real = money.format(sample);
  let soft = maskString(real, settings);
  if (soft === real && settings.percent > 0) {
    soft = money.format(lowerAmount(sample, settings, code, NO_CENTS.has(code) ? 0 : 2));
  }
  el('previewReal').textContent = real;
  el('previewSoft').textContent = soft;
  document.body.classList.toggle('off', !settings.enabled);
}

function save(patch) {
  settings = { ...settings, ...patch };
  render();
  chrome.storage.sync.set(patch);
}

el('enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }));
el('natural').addEventListener('change', (e) => save({ natural: e.target.checked }));
el('realInCart').addEventListener('change', (e) => save({ realInCart: e.target.checked }));
el('currency').addEventListener('change', (e) => save({ currency: e.target.value }));
// The threshold is stored in rupees and shown in the chosen currency.
el('minAmount').addEventListener('change', (e) =>
  save({ minAmount: Math.max(0, Number(e.target.value) || 0) * (RATES[displayCurrency()] || 1) }));

// Update the label live while dragging, but only write to storage when released.
el('percent').addEventListener('input', (e) => {
  settings.percent = Number(e.target.value);
  render();
});
el('percent').addEventListener('change', (e) => save({ percent: Number(e.target.value) }));

// ---------- this site ----------

function patternMatches(pattern, url) {
  const m = pattern.match(/^(\*|https?):\/\/([^/]+)\//);
  if (!m) return false;
  const u = new URL(url);
  if (m[1] !== '*' && u.protocol !== m[1] + ':') return false;
  const host = m[2].replace(/\./g, '\\.').replace(/^\*\\\./, '(?:[^.]+\\.)*');
  return new RegExp('^' + host + '$').test(u.hostname);
}

function showSite(state) {
  el('siteStatus').textContent =
    state === 'auto' ? 'Works here automatically' :
    state === 'on' ? 'On for this site' : 'Prices here are not softened yet';
  el('siteEnable').hidden = state !== 'off';
  el('siteRemove').hidden = state !== 'on';
}

async function initSite(tab) {
  if (!tab || !tab.url || !/^https?:/.test(tab.url)) return;
  const url = new URL(tab.url);
  const origin = url.origin + '/*';
  el('siteName').textContent = url.hostname.replace(/^www\./, '');
  el('site').hidden = false;

  const builtIn = chrome.runtime.getManifest().content_scripts[0].matches
    .some((p) => patternMatches(p, tab.url));
  if (builtIn) return showSite('auto');

  showSite((await chrome.permissions.contains({ origins: [origin] })) ? 'on' : 'off');

  // Chrome asks the user to allow this one site; the background script then
  // starts softening prices there, including in tabs already open.
  el('siteEnable').addEventListener('click', async () => {
    if (await chrome.permissions.request({ origins: [origin] })) showSite('on');
  });
  el('siteRemove').addEventListener('click', async () => {
    try { await chrome.tabs.sendMessage(tab.id, { type: 'price-softener:stop' }); } catch (e) {}
    await chrome.permissions.remove({ origins: [origin] });
    showSite('off');
  });
}

// ---------- start ----------

(async () => {
  settings = await chrome.storage.sync.get(DEFAULTS);
  fillCurrencyList();
  render();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  initSite(tab);
  detectAutoCurrency(tab);
})();
