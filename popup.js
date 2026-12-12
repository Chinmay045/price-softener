const { DEFAULTS, RATES, lowerAmount, maskString } = self.PriceSoftener;

const el = (id) => document.getElementById(id);
let settings = { ...DEFAULTS };

// ---------- the user's own currency, for the preview and the threshold ----------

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
const NO_CENTS = new Set(['INR', 'JPY', 'KRW', 'VND', 'IDR', 'CLP', 'HUF', 'COP', 'TWD']);

function localCurrency() {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return REGION_CURRENCY[region] || 'USD';
  } catch (e) {
    return 'USD';
  }
}

const CURRENCY = localCurrency();
const RATE = RATES[CURRENCY] || 1;
const DIGITS = NO_CENTS.has(CURRENCY) ? 0 : 2;
const money = new Intl.NumberFormat(navigator.language + '-u-nu-latn', {
  style: 'currency', currency: CURRENCY, minimumFractionDigits: DIGITS, maximumFractionDigits: DIGITS
});

// A gift worth about ₹1,30,000 in the local currency, with a believable ending.
const SAMPLE = (() => {
  const v = 129999 / RATE;
  const step = v >= 10000 ? 1000 : v >= 1000 ? 100 : v >= 100 ? 10 : 1;
  const base = Math.max(1, Math.round(v / step) * step - 1);
  return DIGITS ? base + 0.99 : base;
})();

function softSample() {
  const real = money.format(SAMPLE);
  const soft = maskString(real, settings);
  if (soft !== real || settings.percent <= 0) return soft;
  return money.format(lowerAmount(SAMPLE, settings, CURRENCY, DIGITS));
}

// ---------- settings ----------

function render() {
  el('enabled').checked = settings.enabled;
  el('percent').value = settings.percent;
  el('percentLabel').textContent = settings.percent + '%';
  el('natural').checked = settings.natural;
  el('realInCart').checked = settings.realInCart;
  el('minAmount').value = Math.round(settings.minAmount / RATE);
  el('previewReal').textContent = money.format(SAMPLE);
  el('previewSoft').textContent = softSample();
  document.body.classList.toggle('off', !settings.enabled);
}

function save(patch) {
  settings = { ...settings, ...patch };
  render();
  chrome.storage.sync.set(patch);
}

const symbolPart = money.formatToParts(0).find((p) => p.type === 'currency');
el('minSymbol').textContent = symbolPart ? '(' + symbolPart.value + ')' : '';

chrome.storage.sync.get(DEFAULTS).then((stored) => {
  settings = stored;
  render();
});

el('enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }));
el('natural').addEventListener('change', (e) => save({ natural: e.target.checked }));
el('realInCart').addEventListener('change', (e) => save({ realInCart: e.target.checked }));
// The threshold is stored in rupees and shown in the local currency.
el('minAmount').addEventListener('change', (e) =>
  save({ minAmount: Math.max(0, Number(e.target.value) || 0) * RATE }));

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

async function initSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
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

initSite();
