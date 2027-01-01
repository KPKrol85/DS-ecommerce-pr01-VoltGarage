import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fg from 'fast-glob';
import { discoverHtml, renderHtml } from '../html.mjs';
import { WEBSITE_ID } from '../../js/ui/structured-data.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const AUTHOR = 'KP_Code Digital Studio';
// Approved wording. The disclosure is public content, so a change to it has to be a decision.
const DISCLOSURE =
  'Demonstracyjna koncepcja sklepu z akcesoriami samochodowymi — projekt portfolio KP_Code ' +
  'Digital Studio. Volt Garage jest fikcyjną marką, a prezentowane produkty, ceny i oferty mają ' +
  'charakter przykładowy. Serwis nie realizuje rzeczywistych zamówień ani płatności.';
const LEGACY_STORAGE_KEY = 'vg_project_terms_accepted';

const textContent = (markup) =>
  markup
    .replace(/<[^>]*>/g, ' ')
    .replaceAll('&nbsp;', ' ')
    .replace(/\s+/g, ' ')
    .trim();
const metaContent = (markup, name) =>
  markup.match(
    new RegExp(String.raw`<meta\s+(?:name|property)="${name}"\s+content="([^"]*)"`)
  )?.[1];

const files = discoverHtml(ROOT);
const documents = new Map(
  await Promise.all(
    files.map(async (file) => [
      file,
      await renderHtml(ROOT, file, await fs.readFile(path.join(ROOT, file), 'utf8')),
    ])
  )
);

for (const [file, html] of documents) {
  test(`${file}: the shared footer states the approved disclosure once, without JavaScript`, () => {
    const footer = html.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)?.[0];
    assert.ok(footer, 'the shared footer must render');
    const notes = [...footer.matchAll(/<p class="footer-disclosure"([^>]*)>([\s\S]*?)<\/p>/g)];
    assert.equal(notes.length, 1, 'the footer carries exactly one disclosure');
    const [[, attributes, body]] = notes;
    assert.equal(textContent(body), DISCLOSURE);
    // Static markup with no gate: nothing reveals it, and nothing can dismiss it.
    assert.equal(attributes.trim(), '', 'the disclosure needs no state or runtime hook');
    assert.doesNotMatch(footer, /<noscript|data-reveal|\shidden[\s=>]/);
    assert.equal(textContent(html).split(DISCLOSURE).length, 2, 'the disclosure is not repeated');
  });

  test(`${file}: descriptions agree and present a demonstration`, () => {
    const description = metaContent(html, 'description');
    assert.ok(description, 'the document must publish a description');
    assert.equal(metaContent(html, 'og:description'), description, 'Open Graph');
    assert.equal(metaContent(html, 'twitter:description'), description, 'Twitter Card');
    assert.match(description, /demonstrac|\bdemo\b/i);
  });
}

test('the footer attributes contact details and social profiles to the author', () => {
  const footer = documents.get('index.html').match(/<footer\b[\s\S]*?<\/footer>/)[0];
  const contact = footer.match(/<div class="footer-col footer-col--contact">([\s\S]*?)<\/div>/)[1];
  assert.match(contact, /<h2>Kontakt z autorem<\/h2>/);
  assert.match(contact, /href="tel:\+48533537091"/);
  assert.match(contact, /href="mailto:studio@kpcode\.pl"/);
  const social = footer.match(/<nav class="footer-social"([^>]*)>([\s\S]*?)<\/nav>/);
  const label = social[1].match(/aria-labelledby="([^"]+)"/)?.[1];
  assert.ok(label, 'the social navigation must be named');
  const visible = social[2].match(new RegExp(String.raw`id="${label}"[^>]*>([^<]*)<`))?.[1];
  assert.equal(
    visible,
    'Profile autora projektu',
    'the name is visible text, not only an attribute'
  );
});

test('the contact page attributes its details, map, and form to the project author', () => {
  const contact = documents.get('pages/contact.html');
  const main = contact.match(/<main\b[\s\S]*?<\/main>/)[0];
  assert.match(main, /<h1>Kontakt z autorem<\/h1>/);
  const details = main.match(/<div class="promo"[\s\S]*?<div class="map-card"/)[0];
  const label = textContent(details);
  assert.ok(label.includes(`Telefon, e-mail i adres autora projektu ${AUTHOR}.`));
  assert.ok(label.includes('+48 533 537 091'));
  assert.ok(label.includes('ul. Marynarki Wojennej 12/31, 33-100 Tarnów, Polska'));
  assert.match(details, /href="mailto:studio@kpcode\.pl"/);
  assert.match(details, /href="tel:\+48533537091"/);

  const map = main.match(/<iframe\b[^>]*>/)[0];
  const title = map.match(/\btitle="([^"]*)"/)[1];
  assert.ok(title.includes(AUTHOR), 'the map names the author whose address it shows');
  assert.doesNotMatch(title, /volt garage/i, 'the map must not locate a fictional store');
  assert.match(decodeURIComponent(map.match(/\bsrc="([^"]*)"/)[1]), /Marynarki Wojennej 12\/31/);

  const form = main.match(/<form\b[^>]*data-contact-form[\s\S]*?<\/form>/)[0];
  const recipient = form.match(/<p class="form-note">([\s\S]*?)<\/p>/);
  assert.ok(recipient, 'the form must say who receives the message');
  assert.ok(textContent(recipient[1]).startsWith(`Odbiorcą wiadomości jest ${AUTHOR}`));
  assert.ok(form.indexOf(recipient[0]) < form.indexOf('<label'), 'before the first field');
});

test('structured data describes a website, never an active seller or a real offer', async () => {
  const nodes = [];
  for (const [file, html] of documents) {
    for (const [, body] of html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g
    )) {
      nodes.push([file, JSON.parse(body)]);
    }
  }
  assert.equal(nodes.length, 1, 'only the homepage publishes static structured data');
  const [[file, website]] = nodes;
  assert.equal(file, 'index.html');
  assert.equal(website['@type'], 'WebSite');
  assert.equal(website['@id'], WEBSITE_ID, 'static and runtime identifiers agree');
  assert.equal(website.description, metaContent(documents.get(file), 'description'));
  // The author's profiles and the retired store node must not describe the fictional brand.
  assert.ok(!('sameAs' in website) && !('publisher' in website));
  for (const source of ['index.html', 'js/features/products.js', 'js/ui/structured-data.js']) {
    assert.doesNotMatch(await fs.readFile(path.join(ROOT, source), 'utf8'), /#store\b/, source);
  }
});

test('the retired project modal and its acknowledgement left every maintained source', async () => {
  const sources = fg.sync(['*.html', 'pages/**/*.html', 'src/**/*', 'js/**/*.js', 'css/**/*.css'], {
    cwd: ROOT,
  });
  assert.ok(sources.includes('js/main.js') && sources.includes('src/partials/footer.html'));
  for (const file of sources) {
    const content = await fs.readFile(path.join(ROOT, file), 'utf8');
    assert.doesNotMatch(content, /project-modal|data-project-|initProjectModal/, file);
    // The cookie policy documents the entry earlier versions may have left in a browser.
    if (file !== 'pages/cookies.html') assert.ok(!content.includes(LEGACY_STORAGE_KEY), file);
  }
  const policy = textContent(documents.get('pages/cookies.html'));
  assert.match(
    policy,
    new RegExp(`${LEGACY_STORAGE_KEY} \\. Aktualna wersja go nie odczytuje ani nie zapisuje`)
  );
});
