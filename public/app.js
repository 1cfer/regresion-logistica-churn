import { GROUPS, FIELDS, generateProfile, validateProfile, toPayload } from './logic.mjs';

import { text, getGroups, translateError } from './i18n.mjs';

const $ = selector => document.querySelector(selector);
const form = $('#prediction-form');
const pinned = new Set();
let step = 0;
let requestController = null;
let revision = 0;
let language = 'es';
let errorState = {};
let messageState = ['', false];
let resultState = null;
let loading = false;
const t = (key, params) => text(language, key, params);
const percent = value => new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(value);
const lockIcon = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="5" width="7" height="5.5" rx="1.2"/><path d="M4 5V3a2 2 0 0 1 4 0v2"/></svg>';

function renderFields(current = {}) {
$('#form-sections').innerHTML = getGroups(language).map((group, index) => `
  <section class="form-section" data-panel="${index}" ${index ? 'hidden' : ''} aria-label="${group.title}">
    <div class="section-heading"><h3>${group.subtitle}</h3><p>${group.description}</p></div>
    <div class="field-grid">${group.fields.map(field => `
      <div class="field" data-field="${field.key}">
        <label class="field-label" for="${field.key}">${field.label}${field.optional ? `<span class="optional">${t('optional')}</span>` : ''}<span class="manual-indicator" title="${t('manualHelp')}" aria-label="${t('manualLabel')}" hidden>${lockIcon}</span></label>
        <div class="field-control">${field.options ? `
          <select id="${field.key}" name="${field.key}" required aria-describedby="${field.key}-error"><option value="" selected disabled>${t('select')}</option>${field.options.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select><span class="select-chevron" aria-hidden="true">⌄</span>` : `
          <input id="${field.key}" name="${field.key}" type="number" inputmode="${field.step === '1' ? 'numeric' : 'decimal'}" min="0" max="${field.max}" step="${field.step}" placeholder="${field.placeholder}" class="has-unit ${field.unit === '$' ? 'money-input' : ''}" ${field.optional ? '' : 'required'} aria-describedby="${field.key}-error${field.help ? ` ${field.key}-help` : ''}">
          <span class="input-unit ${field.unit === '$' ? 'money' : ''}" aria-hidden="true">${field.unit}</span>`}</div>
        ${field.help ? `<p class="field-help" id="${field.key}-help">${field.help}</p>` : ''}
        <p class="field-error" id="${field.key}-error" hidden></p>
      </div>`).join('')}</div>
  </section>`).join('');
for (const field of FIELDS) form.elements[field.key].value = current[field.key] ?? '';
}

function values() {
  return Object.fromEntries(FIELDS.map(field => [field.key, form.elements[field.key].value]));
}
function clearErrors() {
  errorState = {};
  document.querySelectorAll('.field').forEach(field => field.classList.remove('is-invalid'));
  document.querySelectorAll('.field-error').forEach(error => { error.hidden = true; error.textContent = ''; });
  FIELDS.forEach(field => form.elements[field.key].removeAttribute('aria-invalid'));
}
function showErrors(errors) {
  clearErrors();
  errorState = errors;
  for (const [name, message] of Object.entries(errors)) {
    const wrapper = document.querySelector(`[data-field="${name}"]`);
    if (!wrapper) continue;
    wrapper.classList.add('is-invalid');
    const error = wrapper.querySelector('.field-error');
    error.textContent = translateError(message, language);
    error.hidden = false;
    form.elements[name].setAttribute('aria-invalid', 'true');
  }
}
function showMessage(message = '', success = false) {
  messageState = [message, success];
  const element = $('#form-message');
  element.textContent = message ? t(message) : '';
  element.hidden = !message;
  element.classList.toggle('success', success);
}
function refreshProgress() {
  const current = values();
  $('.completion').textContent = t('completed', { count: FIELDS.filter(field => current[field.key] !== '').length });
  $('#manual-note').textContent = t(pinned.size === 0 ? 'manualNone' : pinned.size === 1 ? 'manualOne' : 'manualCount', { count: pinned.size });
  $('#manual-note').classList.toggle('has-manual', pinned.size > 0);
  for (const field of FIELDS) {
    const wrapper = document.querySelector(`[data-field="${field.key}"]`);
    wrapper.classList.toggle('is-manual', pinned.has(field.key));
    wrapper.querySelector('.manual-indicator').hidden = !pinned.has(field.key);
  }
}
function goToStep(index) {
  step = index;
  document.querySelectorAll('[data-panel]').forEach(panel => { panel.hidden = Number(panel.dataset.panel) !== step; });
  document.querySelectorAll('[data-step]').forEach(button => {
    const active = Number(button.dataset.step) === step;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
  });
  $('#step-count').textContent = `0${step + 1} / 03`;
  $('#previous-button').hidden = step === 0;
  $('#next-button').hidden = step === 2;
  $('#predict-button').hidden = step !== 2;
}
function resetResult() {
  resultState = null;
  loading = false;
  const card = $('.result-card');
  card.classList.remove('is-loading', 'has-churn');
  card.setAttribute('aria-busy', 'false');
  $('#result-state').textContent = t('pending');
  $('#probability-value').textContent = '—';
  $('#result-title').textContent = t('noResult');
  $('#result-description').textContent = t('emptyDescription');
  $('#ring-value').style.strokeDashoffset = '100';
  $('#probability-breakdown').hidden = true;
}
function cancelOldRequest() {
  revision += 1;
  loading = false;
  if (requestController) requestController.abort();
  $('#predict-button').disabled = false;
  $('#predict-button').innerHTML = `${t('predict')} <span aria-hidden="true">↗</span>`;
}
function onManualInput(event) {
  const name = event.target.name;
  if (!FIELDS.some(field => field.key === name)) return;
  if (event.target.value === '') pinned.delete(name); else pinned.add(name);
  cancelOldRequest();
  clearErrors();
  showMessage();
  resetResult();
  refreshProgress();
}
form.addEventListener('input', onManualInput);
form.addEventListener('change', onManualInput);
document.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => goToStep(Number(button.dataset.step))));
$('#previous-button').addEventListener('click', () => goToStep(Math.max(0, step - 1)));
$('#next-button').addEventListener('click', () => {
  const all = validateProfile(values());
  const stepKeys = new Set(GROUPS[step].fields.map(field => field.key));
  const errors = Object.fromEntries(Object.entries(all).filter(([key]) => stepKeys.has(key)));
  showErrors(errors);
  if (Object.keys(errors).length) {
    showMessage('completeStep');
    form.elements[Object.keys(errors)[0]].focus();
    return;
  }
  showMessage();
  goToStep(Math.min(2, step + 1));
});
$('#random-button').addEventListener('click', () => {
  const generated = generateProfile(values(), pinned);
  if (!generated.profile) {
    showErrors(generated.errors);
    showMessage('randomConflict');
    const group = GROUPS.findIndex(g => g.fields.some(f => f.key in generated.errors));
    if (group >= 0) goToStep(group);
    return;
  }
  cancelOldRequest();
  for (const field of FIELDS) form.elements[field.key].value = generated.profile[field.key];
  clearErrors();
  resetResult();
  refreshProgress();
  showMessage(pinned.size ? 'randomProtected' : 'randomReady', true);
});
$('#clear-button').addEventListener('click', () => {
  cancelOldRequest();
  form.reset();
  pinned.clear();
  clearErrors();
  showMessage();
  resetResult();
  goToStep(0);
  refreshProgress();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const current = values();
  const errors = validateProfile(current);
  showErrors(errors);
  if (Object.keys(errors).length) {
    showMessage('review');
    const first = Object.keys(errors)[0];
    goToStep(GROUPS.findIndex(group => group.fields.some(field => field.key === first)));
    form.elements[first].focus();
    return;
  }
  cancelOldRequest();
  const thisRevision = revision;
  const controller = new AbortController();
  requestController = controller;
  const timeout = setTimeout(() => controller.abort(), 90000);
  loading = true;
  resultState = null;
  const card = $('.result-card');
  card.classList.add('is-loading');
  card.setAttribute('aria-busy', 'true');
  $('#probability-value').textContent = '…';
  $('#probability-breakdown').hidden = true;
  $('#result-state').textContent = t('calculating');
  $('#result-title').textContent = t('loadingTitle');
  $('#result-description').textContent = t('loadingDescription');
  $('#predict-button').disabled = true;
  $('#predict-button').textContent = t('calculating');
  showMessage();
  try {
    const response = await fetch('/api/predict', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toPayload(current)), signal: requestController.signal });
    let result;
    try { result = await response.json(); } catch { throw new Error('unavailable'); }
    if (thisRevision !== revision) return;
    if (!response.ok) {
      if (result.fields) {
        showErrors(result.fields);
        const first = Object.keys(result.fields).find(key => FIELDS.some(field => field.key === key));
        if (first) goToStep(GROUPS.findIndex(group => group.fields.some(field => field.key === first)));
      }
      throw new Error('failed');
    }
    const probability = result.churn_probability;
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) throw new Error('invalidResponse');
    loading = false;
    resultState = result;
    card.classList.remove('is-loading');
    card.classList.toggle('has-churn', result.prediction === 'Yes');
    $('#ring-value').style.strokeDashoffset = String(100 - probability * 100);
    $('#probability-value').textContent = percent(probability);
    $('#result-state').textContent = t('calculated');
    $('#result-title').textContent = t(result.prediction === 'Yes' ? 'churnTitle' : 'retentionTitle');
    $('#result-description').textContent = t(result.prediction === 'Yes' ? 'churnDescription' : 'retentionDescription');
    $('#churn-value').textContent = percent(probability);
    $('#retention-value').textContent = percent(1 - probability);
    $('#churn-bar').style.width = `${probability * 100}%`;
    $('#probability-breakdown').hidden = false;
    if (result.imputed_total) showMessage('imputed', true);
    if (window.matchMedia('(max-width: 720px)').matches) card.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  } catch (error) {
    if (thisRevision !== revision) return;
    resetResult();
    showMessage(error.name === 'AbortError' ? 'timeout' : error.message);
  } finally {
    clearTimeout(timeout);
    if (thisRevision === revision) {
      loading = false;
      card.classList.remove('is-loading');
      card.setAttribute('aria-busy', 'false');
      $('#predict-button').disabled = false;
      $('#predict-button').innerHTML = `${t('predict')} <span aria-hidden="true">↗</span>`;
    }
  }
});

function setLanguage(nextLanguage, initial = false) {
  const current = initial ? {} : values();
  language = nextLanguage;
  document.documentElement.lang = language;
  document.title = t('title');
  document.querySelectorAll('[data-i18n]').forEach(element => { element.textContent = t(element.dataset.i18n); });
  $('#random-button').innerHTML = `${$('#random-button svg').outerHTML}<span>${t('random')}</span>`;
  $('#clear-button').innerHTML = `${$('#clear-button svg').outerHTML}<span>${t('clear')}</span>`;
  $('#previous-button').textContent = t('previous');
  $('#next-button').innerHTML = `${t('next')} <span aria-hidden="true">→</span>`;
  $('.steps').setAttribute('aria-label', t('sections'));
  document.querySelectorAll('[data-step]').forEach((button, index) => {
    button.innerHTML = `<span>0${index + 1}</span>${getGroups(language)[index].title}`;
  });
  $('#probability-caption').textContent = t('caption');
  $('.result-top .eyebrow').textContent = t('prediction');
  $('#probability-breakdown>div:first-child>span').textContent = t('churn');
  $('#probability-breakdown>div:last-child>span').textContent = t('retention');
  $('.result-bottom').innerHTML = `<p>${t('estimate')}</p>`;
  renderFields(current);
  const errors = errorState;
  showErrors(errors);
  showMessage(...messageState);
  refreshProgress();
  goToStep(step);
  if (loading) {
    $('#result-state').textContent = t('calculating');
    $('#result-title').textContent = t('loadingTitle');
    $('#result-description').textContent = t('loadingDescription');
    $('#predict-button').textContent = t('calculating');
  } else if (resultState) {
    $('#result-state').textContent = t('calculated');
    $('#result-title').textContent = t(resultState.prediction === 'Yes' ? 'churnTitle' : 'retentionTitle');
    $('#result-description').textContent = t(resultState.prediction === 'Yes' ? 'churnDescription' : 'retentionDescription');
    $('#probability-value').textContent = percent(resultState.churn_probability);
    $('#churn-value').textContent = percent(resultState.churn_probability);
    $('#retention-value').textContent = percent(1 - resultState.churn_probability);
    $('#predict-button').innerHTML = `${t('predict')} <span aria-hidden="true">↗</span>`;
  } else {
    resetResult();
    $('#predict-button').innerHTML = `${t('predict')} <span aria-hidden="true">↗</span>`;
  }
}
$('#language-select').addEventListener('change', event => setLanguage(event.target.value));
setLanguage('es', true);
