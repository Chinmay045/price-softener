<p align="center">
  <img src="icons/icon128.png" alt="Price Softener icon" width="96">
</p>

<h1 align="center">Price Softener</h1>

<p align="center">
  <b>Keep gift prices private while shopping with family, in any currency.</b><br>
  A Chrome extension that shows a softer, lower price on product pages, while checkout and payment always show the real one.
</p>

---

## Why

You want to buy a new phone, TV or appliance for your parents or grandparents. You find the right one, show it to them, and the conversation stops at the price: *"So expensive? Don't waste money on me."*

Price Softener lets you browse together while the conversation stays on what they like rather than what it costs. Prices on product pages look lower **on your screen only**. When you reach checkout, the real price comes back, and you pay exactly what the store charges.

## Features

- **Adjustable reduction**: show prices 0–90% lower using a slider
- **Any currency**: ₹, $, €, £, ¥, AED, CHF, R$ and many more, written the way each country writes them (₹1,29,999 · $1,299.99 · 1.299,99 € · 1 299,00 €)
- **Natural-looking prices**: rounded to believable endings, so ₹97,499 shows as ₹96,999 and $974.99 shows as $969.99
- **Consistent discounts**: M.R.P. and savings amounts are lowered by the same percentage, so "13% off" still adds up
- **Leaves small amounts alone**: delivery fees and prices below a limit you set (default about ₹1,000, or the same in your currency) are not changed
- **Instant on/off**: press <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>H</kbd>, or use the switch in the popup
- **Real price at payment**: checkout, address and payment pages always show the actual price, and this cannot be turned off
- **Any shop, your choice**: open the popup on any shopping site and click **Enable on this site**
- **Discreet**: nothing is added to the page; the softened price looks like the shop's own. Unpin the icon to keep it out of sight
- **Private**: no account, no tracking, no data collection

## Where it works

**Automatically** on these shops:

| Region | Shops |
|---|---|
| India | Amazon.in, Flipkart, Croma, Reliance Digital, Vijay Sales, Tata CLiQ, JioMart, Myntra, AJIO, Nykaa |
| Amazon worldwide | .com, .co.uk, .de, .fr, .it, .es, .nl, .se, .pl, .com.be, .ca, .com.mx, .com.br, .com.au, .co.jp, .sg, .ae, .sa, .eg, .com.tr |
| eBay | .com, .co.uk, .de, .com.au, .ca, .fr, .it, .es |
| Others | Walmart (US, CA), Target, Best Buy (US, CA), Costco, Etsy, AliExpress, Noon, Argos, Currys, John Lewis |

**On any other shop:** click the extension icon and press **Enable on this site**. Chrome asks you to allow that one site, and prices there are softened from then on. Use **Remove** in the same place to switch a site off again. The extension never runs on sites you haven't chosen, so your bank, bills and other pages are never touched.

> **Tested** with mock pages for Amazon's price widget (India, US, Germany), split prices such as `$` + `1,299` + `99`, and rupee, dollar, euro, yen and dirham formats. Real shop layouts change often: if prices don't change on a shop, please [open an issue](../../issues).

## Installation

### From source (developer mode)

1. Download this repository: click **Code → Download ZIP** and unzip it, or run:
   ```bash
   git clone https://github.com/Chinmay045/price-softener.git
   ```
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `price-softener` folder.
5. Pin the extension from the puzzle-piece menu in the toolbar.

### From the Chrome Web Store

**[➜ Add to Chrome from the Chrome Web Store](https://chromewebstore.google.com/detail/jdnfopjffeggehgedjcocgbcodhokmbh)** (free)

## How to use

1. Click the ₹ icon in the toolbar (or in the puzzle-piece menu if it's unpinned).
2. On a shop that isn't in the list above, press **Enable on this site**.
3. Drag the slider to choose how much lower prices should look. Open tabs update straight away.
4. Browse product pages with your family as usual.
5. Add to cart and go to checkout. The real price is shown there, and that is the amount you pay.

### Settings

| Setting | Default | What it does |
|---|---|---|
| On/off switch | On | Turns price softening on or off |
| Show prices lower by | 25% | How much lower prices should look (0–90%) |
| Round to natural endings | On | Rounds to prices like ₹24,999 or $969.99, keeping the original cents |
| Show real prices in the cart too | Off | Shows real prices on the cart page as well |
| Currency | Auto | Currency for the popup's sample price and the limit below. Auto uses the prices on the page you're viewing, then the site's country domain, then your location (time zone). Pages are always softened in their own currency. |
| Only change prices above | about ₹1,000 | Leaves smaller amounts untouched; shown in the currency above |

You can change the keyboard shortcut at `chrome://extensions/shortcuts`.

## How it works

- A content script finds price text on the page and rewrites what is **displayed**, keeping the page's own number style (separators, decimals, symbol position). It handles Amazon's price widget, prices split over several elements (`$` + `1,299` + `99`), plain text prices, and prices that load later.
- New prices are changed before the page is drawn, so the real price doesn't flash on screen.
- The real price of every changed element is remembered, so switching off or changing the percentage restores the page exactly.
- Nothing is sent to the store. Your cart, order and payment are never touched.
- Pages whose address looks like checkout, payment, billing, shipping, address or order confirmation (including `pay.` / `checkout.` subdomains and Amazon's `/gp/buy` and `/cpe` pages), and any page with a card-number field, always show real prices.
- Sites added with **Enable on this site** use Chrome's optional site access, granted one site at a time.

## Project structure

```
price-softener/
├── manifest.json       Extension configuration (Manifest V3)
├── pricing.js          Shared price detection and lowering logic
├── content.js          Rewrites prices on store pages; checkout detection
├── background.js       Default settings, shortcut, sites enabled from the popup
├── popup.html/.css/.js Settings popup
├── icons/              Extension icons (16, 32, 48, 128 px)
└── store/              Chrome Web Store listing text and privacy policy
```

## Adding another store

Users can add any shop themselves with **Enable on this site**. To make a shop work automatically for everyone:

1. Add the site to `content_scripts.matches` in [`manifest.json`](manifest.json).
2. If its checkout or payment addresses aren't caught by `isPaymentPage()` in [`content.js`](content.js), add a pattern there.
3. Reload the extension at `chrome://extensions` and check a product page **and** the checkout page.

## Building for the Chrome Web Store

Zip the extension files (not the `store/` folder or this README) with forward-slash paths, so that `manifest.json` sits at the top of the zip. Listing text and the privacy policy are in [`store/`](store).

## Privacy

Price Softener collects no data. Your settings are kept in Chrome's own storage in your browser. See the full [privacy policy](store/PRIVACY_POLICY.md).

## Responsible use

This extension is meant for gifts **you** pay for. The real price is always shown at checkout and payment, so no one ever pays an amount they didn't see. Please don't install it on someone else's browser without telling them.
