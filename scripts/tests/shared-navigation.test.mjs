import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderHtml } from '../html.mjs';
import { getProductLink } from '../../js/features/products.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ORIGIN = 'https://volt-garage.invalid';
const HEADER = '<!-- @include src/partials/header.html -->';
const FOOTER = '<!-- @include src/partials/footer.html -->';
const SHARED_SHELL = `${HEADER}${FOOTER}`;
// The shared shell renders at every document depth, and root-absolute on a fallback document,
// so each entry is checked wherever rootPrefix and pagesPrefix can place its destination.
const DOCUMENTS = ['index.html', 'thank-you.html', 'pages/shop.html', '404.html'];
// A long anchor is wrapped, which leaves its closing tag split as "</a" and the ">" that ends it.
const ANCHOR = /<a\b[^>]*\bhref\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a\s*>/gi;
// The storefront holds no delivery or returns document. Until one exists, naming either topic in
// the shared navigation promises content that the destination does not contain.
const REMOVED_ENTRIES = [
  ['Dostawa', '/pages/checkout.html'],
  ['Zwroty', '/pages/cart.html'],
];
// Every shared destination whose label the page it opens actually answers.
const KEPT_ENTRIES = [
  ['Strona główna', '/index.html'],
  ['Wszystkie produkty', '/pages/shop.html'],
  ['Nowości', '/pages/new-arrivals.html'],
  ['Kolekcje / Kategorie', '/pages/collections.html'],
  ['Promocje', '/pages/promotions.html'],
  ['Formularz kontaktowy', '/pages/contact.html'],
  ['FAQ / Pomoc', '/pages/faq.html'],
  ['Polityka prywatności', '/pages/privacy-policy.html'],
  ['Cookies', '/pages/cookies.html'],
  ['Regulamin', '/pages/terms.html'],
];
const CONTACT_ENTRIES = [
  ['Formularz kontaktowy', '/pages/contact.html'],
  ['FAQ / Pomoc', '/pages/faq.html'],
];
// Wsparcie is the footer half of the header Kontakt dropdown: the same two destinations, so a
// visitor who scrolled past the header finds the identical pair under the identical names.
const SUPPORT_ENTRIES = [
  ['FAQ / Pomoc', '/pages/faq.html'],
  ['Formularz kontaktowy', '/pages/contact.html'],
];
const SHOP_ENTRIES = [
  ['Wszystkie produkty', '/pages/shop.html'],
  ['Nowości', '/pages/new-arrivals.html'],
  ['Kolekcje / Kategorie', '/pages/collections.html'],
  ['Promocje', '/pages/promotions.html'],
];
const FOOTER_ENTRIES = [
  ['Wszystkie produkty', '/pages/shop.html'],
  ['Nowości', '/pages/new-arrivals.html'],
  ['Kolekcje / Kategorie', '/pages/collections.html'],
  ['Promocje', '/pages/promotions.html'],
  ['FAQ / Pomoc', '/pages/faq.html'],
  ['Formularz kontaktowy', '/pages/contact.html'],
  ['Polityka prywatności', '/pages/privacy-policy.html'],
  ['Cookies', '/pages/cookies.html'],
  ['Regulamin', '/pages/terms.html'],
];

const source = (file) => fs.readFile(path.join(ROOT, file), 'utf8');
const render = async (file, markup) => renderHtml(ROOT, file, markup ?? (await source(file)));
const label = (markup) =>
  markup
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// A navigation entry is the label a visitor reads paired with the route it actually opens.
const entriesIn = (markup, file) =>
  [...markup.matchAll(ANCHOR)]
    .map((match) => ({ href: match[1], label: label(match[2]) }))
    .filter((entry) => entry.href.split(/[?#]/)[0].endsWith('.html'))
    .map((entry) => ({ ...entry, route: new URL(entry.href, `${ORIGIN}/${file}`).pathname }));

const sharedEntries = async (file) => entriesIn(await render(file, SHARED_SHELL), file);

const footerEntries = async (file) => {
  const markup = await render(file, FOOTER);
  const footer = markup.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i);
  assert.ok(footer, `${file}: the shared footer should render`);
  return entriesIn(footer[1], file).map((entry) => [entry.label, entry.route]);
};

const dropdownEntries = async (file, name) => {
  const header = await render(file, HEADER);
  const dropdown = header.match(
    new RegExp(
      String.raw`<button\b[^>]*data-dropdown-toggle[^>]*>\s*${name}\s*</button>\s*<ul\b[^>]*data-dropdown-menu[^>]*>([\s\S]*?)</ul>`,
      'i'
    )
  );
  assert.ok(dropdown, `${file}: the shared header should render the ${name} dropdown`);
  return entriesIn(dropdown[1], file).map((entry) => [entry.label, entry.route]);
};

// The headings are authored in sentence case and uppercased by .footer-col h2, so WSPARCIE and
// KONTAKT Z AUTOREM are read here under the names the partial actually carries.
const footerColumn = async (file, heading) => {
  const markup = await render(file, FOOTER);
  const column = markup.match(
    new RegExp(String.raw`<div class="footer-col[^"]*">\s*<h2>${heading}</h2>([\s\S]*?)</div>`)
  );
  assert.ok(column, `${file}: the shared footer should render the ${heading} column`);
  return column[1];
};

test('the Sklep dropdown contains exactly the four approved destinations', async () => {
  for (const file of DOCUMENTS) {
    assert.deepEqual(await dropdownEntries(file, 'Sklep'), SHOP_ENTRIES, file);
  }
});

// The contact section answers the two questions a visitor arrives with: write to us, or
// read the answer first. Both are listed, in that order, and nothing else joins them.
test('the Kontakt dropdown contains exactly the two approved destinations', async () => {
  for (const file of DOCUMENTS) {
    assert.deepEqual(await dropdownEntries(file, 'Kontakt'), CONTACT_ENTRIES, file);
  }
});

// The footer repeats itself only if its two columns overlap: Wsparcie owns the routes a visitor
// can follow, and Kontakt z autorem owns the author's line and address those routes lead to.
test('the footer support column holds the routes and the contact column the details', async () => {
  for (const file of DOCUMENTS) {
    const support = entriesIn(await footerColumn(file, 'Wsparcie'), file);
    assert.deepEqual(
      support.map((entry) => [entry.label, entry.route]),
      SUPPORT_ENTRIES,
      file
    );

    const contact = await footerColumn(file, 'Kontakt z autorem');
    const hrefs = [...contact.matchAll(/href="([^"]*)"/g)].map(([, href]) => href);
    assert.ok(
      hrefs.some((href) => href.startsWith('tel:')),
      `${file}: the footer contact column lost its telephone line`
    );
    assert.ok(
      hrefs.some((href) => href.startsWith('mailto:')),
      `${file}: the footer contact column lost its address`
    );
    assert.deepEqual(
      entriesIn(contact, file),
      [],
      `${file}: the footer contact column duplicates a route Wsparcie already owns`
    );
  }
});

test('the generic Produkt route is absent from the shared header and footer', async () => {
  for (const file of DOCUMENTS) {
    const headerEntries = entriesIn(await render(file, HEADER), file);

    assert.ok(
      !headerEntries.some(
        (entry) => entry.label === 'Produkt' && entry.route === '/pages/product.html'
      ),
      `${file}: the main navigation still offers a generic product route`
    );
    assert.deepEqual(await footerEntries(file), FOOTER_ENTRIES, file);
  }
});

test('selected product actions keep their id when linking to product details', () => {
  const previousWindow = globalThis.window;
  try {
    for (const page of [
      'index.html',
      'pages/shop.html',
      'pages/new-arrivals.html',
      'pages/promotions.html',
    ]) {
      const pageUrl = new URL(page, `${ORIGIN}/`);
      globalThis.window = { location: { pathname: pageUrl.pathname } };
      const destination = new URL(getProductLink('emblem-carbon'), pageUrl);

      assert.equal(destination.pathname, '/pages/product.html', page);
      assert.equal(destination.searchParams.get('id'), 'emblem-carbon', page);
    }
  } finally {
    globalThis.window = previousWindow;
  }
});

test('the shared navigation names no topic its destination does not contain', async () => {
  for (const file of DOCUMENTS) {
    const entries = await sharedEntries(file);
    assert.ok(entries.length > 0, `${file}: the shared shell should render its navigation`);
    for (const [name, route] of REMOVED_ENTRIES) {
      assert.ok(
        !entries.some((entry) => entry.label === name && entry.route === route),
        `${file}: the shared navigation still maps "${name}" to ${route}`
      );
      assert.ok(
        !entries.some((entry) => entry.label === name),
        `${file}: the shared navigation still offers a "${name}" entry`
      );
    }
  }
});

test('the shared navigation keeps every destination that answers its label', async () => {
  for (const file of DOCUMENTS) {
    const entries = await sharedEntries(file);
    for (const [name, route] of KEPT_ENTRIES) {
      assert.ok(
        entries.some((entry) => entry.label === name && entry.route === route),
        `${file}: the shared navigation lost "${name}" -> ${route}`
      );
    }
  }
});

// Checkout was reachable from the shared shell only through the removed "Dostawa" entry.
test('checkout left the shared navigation but is still reached from the cart', async () => {
  const routes = new Set((await sharedEntries('index.html')).map((entry) => entry.route));
  assert.ok(!routes.has('/pages/checkout.html'), 'checkout is not a shared navigation topic');
  assert.ok(routes.has('/pages/cart.html'), 'the cart control should survive in the header');
  const cart = entriesIn(await render('pages/cart.html'), 'pages/cart.html');
  assert.ok(
    cart.some((entry) => entry.route === '/pages/checkout.html'),
    'the cart should still lead to checkout'
  );
});
