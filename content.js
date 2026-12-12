(() => {
  // The script can be both registered and injected into the same tab; run once.
  if (self.__priceSoftenerLoaded) return;
  self.__priceSoftenerLoaded = true;

  const { DEFAULTS, PRICE_ONLY_RE, HINT_RE, maskString, parseNumber,
          formatNumber, lowerAmount, currencyOf, partsOf } = self.PriceSoftener;

  let settings = { ...DEFAULTS };
  let ready = false;     // don't touch anything until the real settings are loaded
  let stopped = false;   // site access was removed from the popup

  // Every text node we changed -> its real text and the text we wrote.
  const touched = new Map();
  // Text nodes that belong to a price split over several elements -> that element.
  const ownerOf = new WeakMap();

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);

  // ---------- which pages stay real ----------

  function hasPaymentFields() {
    return !!document.querySelector(
      'input[autocomplete^="cc-"], input[name*="cardnumber" i], input[name*="card_number" i], ' +
      'input[id*="cardnumber" i], iframe[title*="card number" i], iframe[src*="checkoutshopper"]'
    );
  }

  function isPaymentPage() {
    const { hostname, pathname } = location;
    if (/(^|\.)amazon\./.test(hostname)) {
      if (/^\/(gp\/buy|checkout|cpe|gp\/checkoutportal|ap\/|gp\/cart\/desktop\/go-to-checkout)/.test(pathname)) return true;
    } else if (hostname.includes('flipkart')) {
      if (/\/(checkout|payments?)(\/|$)/.test(pathname)) return true;
    } else {
      if (/^(pay|checkout|secure|payment|payments)\./.test(hostname)) return true;
      // Anything that looks like checkout, address, payment, billing or order confirmation.
      if (/checkout|payment|\/pay(\/|$)|place-?order|shipping|\/address|billing|trade\/confirm|order\/confirm|\/confirm(ation)?(\/|$)/i.test(pathname)) return true;
    }
    // On any site: a card-number field means this is where money is paid.
    return hasPaymentFields();
  }

  function isCartPage() {
    const { hostname, pathname } = location;
    if (/(^|\.)amazon\./.test(hostname)) return /^\/(gp\/cart|cart)/.test(pathname);
    if (hostname.includes('flipkart')) return /^\/viewcart/.test(pathname);
    return /\/(cart|bag|basket|trolley|viewcart|shopping-?cart|checkout\/cart)(\/|\.|$)/i.test(pathname);
  }

  function isActive() {
    if (!ready || stopped || !settings.enabled) return false;
    if (isPaymentPage()) return false;
    if (settings.realInCart && isCartPage()) return false;
    return true;
  }

  // ---------- reversible text edits ----------

  function originalOf(node) {
    const rec = touched.get(node);
    return rec && node.data === rec.masked ? rec.orig : node.data;
  }

  function applyTo(node, transform) {
    const orig = originalOf(node);
    const masked = transform(orig);
    if (masked === orig) {
      if (node.data !== orig) node.data = orig;
      touched.delete(node);
      return;
    }
    touched.set(node, { orig, masked });
    if (node.data !== masked) node.data = masked;
  }

  function restoreAll() {
    for (const [node, rec] of touched) {
      if (node.isConnected && node.data === rec.masked) node.data = rec.orig;
    }
    touched.clear();
  }

  function pruneDetached() {
    for (const node of touched.keys()) {
      if (!node.isConnected) touched.delete(node);
    }
  }

  function textNodesOf(el) {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }

  const DIGITS_RE = /\d(?:[\d,.'’   ]*\d)?/;

  // ---------- Amazon's price widget (all Amazon countries) ----------
  // <span class="a-price"><span class="a-offscreen">₹1,29,999.00</span>
  //   <span><span class="a-price-symbol">₹</span><span class="a-price-whole">1,29,999<span class="a-price-decimal">.</span></span>
  //   <span class="a-price-fraction">00</span></span></span>
  // The main "price to pay" may leave .a-offscreen empty; then the visible digits are used.

  function directText(el) {
    if (!el) return null;
    for (const child of el.childNodes) {
      if (child.nodeType === Node.TEXT_NODE && /\d/.test(child.data)) return child;
    }
    return null;
  }

  function handleAmazonPrice(el) {
    const wholeNode = directText(el.querySelector('.a-price-whole'));
    if (!wholeNode) return false;
    const offNode = directText(el.querySelector('.a-offscreen'));
    const fracNode = directText(el.querySelector('.a-price-fraction'));
    const symEl = el.querySelector('.a-price-symbol');
    const symbol = symEl ? symEl.textContent.trim() : '';

    const wholeStyle = parseNumber(originalOf(wholeNode).trim()).style;
    const whole = originalOf(wholeNode).replace(/\D/g, '');
    if (!whole) return false;
    const fracDigits = fracNode ? originalOf(fracNode).replace(/\D/g, '') : '';
    const n = parseFloat(whole + (fracDigits ? '.' + fracDigits : ''));
    const decimals = fracDigits.length;
    const low = lowerAmount(n, settings, currencyOf(symbol || '₹'), decimals);

    for (const node of [wholeNode, fracNode, offNode]) if (node) ownerOf.set(node, el);
    if (offNode) applyTo(offNode, (orig) => maskString(orig, settings));
    applyTo(wholeNode, (orig) =>
      low === n ? orig : orig.replace(DIGITS_RE, formatNumber(Math.floor(low), { ...wholeStyle, decimals: 0 }))
    );
    if (fracNode) {
      applyTo(fracNode, (orig) =>
        low === n ? orig : orig.replace(/\d+/, String(Math.round((low % 1) * Math.pow(10, decimals))).padStart(decimals, '0'))
      );
    }
    return true;
  }

  // ---------- prices split over several elements on other shops ----------
  // e.g. <span>$</span><span>1,299</span><sup>99</sup>  or  <b>1.299</b><span>,99 €</span>

  function originalTextOf(el) {
    return textNodesOf(el).map(originalOf).join('');
  }

  // Reads a price spread over an element's text nodes, or returns null.
  function readSplit(el) {
    const nodes = textNodesOf(el);
    const digitNodes = nodes.filter((t) => /\d/.test(originalOf(t)));
    if (!digitNodes.length || digitNodes.length > 2) return null;
    let text = originalTextOf(el);
    if (text.length > 40) return null;
    // "$" + "19" + "99" (cents in their own element, no decimal point): read as 19.99.
    const centsWithoutPoint = digitNodes.length === 2 && /^\d{2}$/.test(originalOf(digitNodes[1]).trim());
    if (centsWithoutPoint) text = text.replace(/(\d)(\s*)(\d{2})(\s*)$/, '$1.$3');
    const m = text.match(PRICE_ONLY_RE);
    if (!m) return null;
    const { token, num, unit } = partsOf(m);
    if (unit) return null;   // "2.5 lakh" split over elements: leave as plain text
    return { nodes, digitNodes, token, num, centsWithoutPoint };
  }

  function findSplitPrice(node) {
    let el = node.parentElement;
    for (let depth = 0; el && depth < 4; depth++, el = el.parentElement) {
      if (el.closest('.a-price')) return null;
      if (el.textContent.length > 60) return null;
      const info = readSplit(el);
      if (!info) continue;
      // A price that sits whole in this one text node is handled as plain text.
      if (info.digitNodes.length === 1 && info.digitNodes[0] === node) return null;
      return el;
    }
    return null;
  }

  function handleSplitPrice(el) {
    const info = readSplit(el);
    if (!info) return;
    const { nodes, digitNodes, token, num, centsWithoutPoint } = info;
    const { value, style } = parseNumber(num);
    const low = lowerAmount(value, settings, currencyOf(token), style.decimals);
    for (const t of nodes) ownerOf.set(t, el);

    if (digitNodes.length === 1) {
      applyTo(digitNodes[0], (orig) =>
        low === value ? orig : orig.replace(DIGITS_RE, formatNumber(low, style)));
      return;
    }
    // Two digit groups: whole part, then cents.
    const [wholeNode, centsNode] = digitNodes;
    const decimals = Math.max(style.decimals, 1);
    applyTo(wholeNode, (orig) => {
      if (low === value) return orig;
      const wholeStyle = { ...style, decimals: 0 };
      return orig.replace(DIGITS_RE, formatNumber(Math.floor(low), wholeStyle));
    });
    applyTo(centsNode, (orig) => {
      if (low === value) return orig;
      const digits = (orig.match(/\d+/) || [''])[0];
      const len = centsWithoutPoint ? digits.length : (digits.length || decimals);
      const cents = String(Math.round((low % 1) * Math.pow(10, len))).padStart(len, '0');
      return orig.replace(/\d+/, cents);
    });
  }

  // ---------- scanning ----------

  function skippable(node) {
    const parent = node.parentElement;
    return !parent || SKIP_TAGS.has(parent.tagName) || parent.isContentEditable;
  }

  function processText(node) {
    if (!node.isConnected || skippable(node)) return;
    const owner = ownerOf.get(node);
    if (owner && owner.isConnected) {
      if (owner.classList.contains('a-price')) handleAmazonPrice(owner);
      else handleSplitPrice(owner);
      return;
    }
    const text = originalOf(node);
    if (!HINT_RE.test(text)) return;
    const split = findSplitPrice(node);
    if (split) handleSplitPrice(split);
    else applyTo(node, (orig) => maskString(orig, settings));
  }

  function processRoot(root) {
    if (root.nodeType === Node.TEXT_NODE) return processText(root);
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    const amazonParent = root.closest('.a-price');
    if (amazonParent) handleAmazonPrice(amazonParent);
    root.querySelectorAll('.a-price').forEach(handleAmazonPrice);

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (skippable(node)) return NodeFilter.FILTER_REJECT;
        return HINT_RE.test(originalOf(node)) || ownerOf.has(node)
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(processText);
  }

  function fullScan() {
    if (!isActive()) {
      if (touched.size) restoreAll();
      return;
    }
    const root = document.body || document.documentElement;
    if (root) processRoot(root);
    pruneDetached();
  }

  let scheduled = false;
  function scheduleFullScan() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; fullScan(); }, 250);
  }

  // ---------- wiring ----------

  // Changes are handled right away, before the page is painted, so the real
  // price doesn't flash on screen. A slower full pass catches anything else.
  new MutationObserver((records) => {
    if (!isActive()) {
      if (touched.size) restoreAll();
      return;
    }
    for (const r of records) {
      if (r.type === 'characterData') processText(r.target);
      else r.addedNodes.forEach(processRoot);
    }
    scheduleFullScan();
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

  // Many shops change pages without a reload.
  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) {
      lastHref = location.href;
      fullScan();
    }
  }, 400);

  chrome.storage.sync.get(DEFAULTS).then((stored) => {
    settings = stored;
    ready = true;
    fullScan();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [key, { newValue }] of Object.entries(changes)) settings[key] = newValue;
    // A new percentage must be computed from the real prices, so start clean.
    restoreAll();
    fullScan();
  });

  // The popup asks open pages to show real prices again when a site is removed.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'price-softener:stop') {
      stopped = true;
      restoreAll();
    }
  });
})();
