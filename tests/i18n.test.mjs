import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GROUPS, FIELDS, toPayload } from '../public/logic.mjs';
import { getGroups, text, translateError } from '../public/i18n.mjs';

test('English exposes all 19 exact dataset names without altering input values', () => {
  const original = JSON.stringify(GROUPS);
  const en = getGroups('en').flatMap(g => g.fields);
  const es = getGroups('es').flatMap(g => g.fields);
  assert.equal(en.length, 19);
  assert.deepEqual(en.map(f => f.label), FIELDS.map(f => f.key));
  en.forEach((f, i) => assert.deepEqual(f.options?.map(o => o[0]), es[i].options?.map(o => o[0])));
  assert.equal(JSON.stringify(GROUPS), original);
  const sample = {tenure:'4', MonthlyCharges:'85', TotalCharges:'340', SeniorCitizen:'0'};
  assert.equal(toPayload(sample).MonthlyCharges, 85);
  assert.equal(toPayload(sample).SeniorCitizen, 0);
});

test('Both languages include progress and actionable validation messages', () => {
  assert.equal(text('en', 'completed', {count:19}), '19 of 19 fields completed');
  assert.equal(text('es', 'completed', {count:19}), '19 de 19 datos completados');
  assert.equal(translateError('Completa este dato.', 'en'), 'Complete this field.');
  assert.equal(translateError('La selección debe coincidir con el servicio de internet.', 'en'), 'Must match InternetService.');
});

test('The built page has language controls and no promotional sections', async () => {
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="language-select"/);
  assert.doesNotMatch(html, /Simple\. Claro|UNA SEÑAL|El historial de un cliente|Una mirada|Una decisión mejor|Los datos del formulario no se guardan|class="intro|class="site-header|class="site-footer|<img/);
  const app = await readFile(new URL('../dist/app.js', import.meta.url), 'utf8');
  assert.match(app, /from '\.\/i18n\.mjs'/);
  await readFile(new URL('../dist/i18n.mjs', import.meta.url), 'utf8');
});
