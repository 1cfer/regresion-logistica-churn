import { GROUPS, FIELDS, generateProfile, validateProfile, toPayload } from './logic.mjs';

const $ = selector => document.querySelector(selector);
const form = $('#prediction-form');
const pinned = new Set();
let step = 0;
let requestController = null;
let revision = 0;
const percent = value => new Intl.NumberFormat('es', { style: 'percent', maximumFractionDigits: 1 }).format(value);
const lockIcon = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.5" y="5" width="7" height="5.5" rx="1.2"/><path d="M4 5V3a2 2 0 0 1 4 0v2"/></svg>';

$('#form-sections').innerHTML = GROUPS.map((group, index) => `
  <section class="form-section" data-panel="${index}" ${index ? 'hidden' : ''} aria-label="${group.title}">
    <div class="section-heading"><h3>${group.subtitle}</h3><p>${group.description}</p></div>
    <div class="field-grid">${group.fields.map(field => `
      <div class="field" data-field="${field.key}">
        <label class="field-label" for="${field.key}">${field.label}${field.optional ? '<span class="optional">Opcional</span>' : ''}<span class="manual-indicator" title="Dato manual: Al azar no lo cambia" aria-label="Dato manual protegido" hidden>${lockIcon}</span></label>
        <div class="field-control">${field.options ? `
          <select id="${field.key}" name="${field.key}" required aria-describedby="${field.key}-error"><option value="" selected disabled>Seleccionar</option>${field.options.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select><span class="select-chevron" aria-hidden="true">⌄</span>` : `
          <input id="${field.key}" name="${field.key}" type="number" inputmode="${field.step === '1' ? 'numeric' : 'decimal'}" min="0" max="${field.max}" step="${field.step}" placeholder="${field.placeholder}" class="has-unit ${field.unit === '$' ? 'money-input' : ''}" ${field.optional ? '' : 'required'} aria-describedby="${field.key}-error${field.help ? ` ${field.key}-help` : ''}">
          <span class="input-unit ${field.unit === '$' ? 'money' : ''}" aria-hidden="true">${field.unit}</span>`}</div>
        ${field.help ? `<p class="field-help" id="${field.key}-help">${field.help}</p>` : ''}
        <p class="field-error" id="${field.key}-error" hidden></p>
      </div>`).join('')}</div>
  </section>`).join('');

function values() {
  return Object.fromEntries(FIELDS.map(field => [field.key, form.elements[field.key].value]));
}
function clearErrors() {
  document.querySelectorAll('.field').forEach(field => field.classList.remove('is-invalid'));
  document.querySelectorAll('.field-error').forEach(error => { error.hidden = true; error.textContent = ''; });
  FIELDS.forEach(field => form.elements[field.key].removeAttribute('aria-invalid'));
}
function showErrors(errors) {
  clearErrors();
  for (const [name, message] of Object.entries(errors)) {
    const wrapper = document.querySelector(`[data-field="${name}"]`);
    if (!wrapper) continue;
    wrapper.classList.add('is-invalid');
    const error = wrapper.querySelector('.field-error');
    error.textContent = message;
    error.hidden = false;
    form.elements[name].setAttribute('aria-invalid', 'true');
  }
}
function showMessage(message = '', success = false) {
  const element = $('#form-message');
  element.textContent = message;
  element.hidden = !message;
  element.classList.toggle('success', success);
}
function refreshProgress() {
  const current = values();
  $('#completed-count').textContent = FIELDS.filter(field => current[field.key] !== '').length;
  $('#manual-note').textContent = pinned.size ? `${pinned.size} dato${pinned.size === 1 ? '' : 's'} manual${pinned.size === 1 ? '' : 'es'} protegido${pinned.size === 1 ? '' : 's'}.` : 'Tus datos manuales se conservan.';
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
  const card = $('.result-card');
  card.classList.remove('is-loading', 'has-churn');
  card.setAttribute('aria-busy', 'false');
  $('#result-state').textContent = 'Por calcular';
  $('#probability-value').textContent = '—';
  $('#result-title').innerHTML = 'El siguiente paso<br>empieza con los datos.';
  $('#result-description').textContent = 'Completa el perfil o prueba «Al azar». El resultado aparecerá aquí.';
  $('#ring-value').style.strokeDashoffset = '100';
  $('#probability-breakdown').hidden = true;
}
function cancelOldRequest() {
  revision += 1;
  if (requestController) requestController.abort();
  $('#predict-button').disabled = false;
  $('#predict-button').innerHTML = 'Calcular predicción <span aria-hidden="true">↗</span>';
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
    showMessage('Completa los datos señalados para continuar.');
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
    showMessage(generated.message);
    const group = GROUPS.findIndex(g => g.fields.some(f => f.key in generated.errors));
    if (group >= 0) goToStep(group);
    return;
  }
  cancelOldRequest();
  for (const field of FIELDS) form.elements[field.key].value = generated.profile[field.key];
  clearErrors();
  resetResult();
  refreshProgress();
  showMessage(pinned.size ? 'Perfil de ejemplo generado. Tus datos manuales siguen intactos.' : 'Perfil de ejemplo listo. Puedes editar cualquier dato antes de calcular.', true);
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
    showMessage('Revisa los datos señalados antes de calcular.');
    const first = Object.keys(errors)[0];
    goToStep(GROUPS.findIndex(group => group.fields.some(field => field.key === first)));
    form.elements[first].focus();
    return;
  }
  cancelOldRequest();
  const thisRevision = revision;
  requestController = new AbortController();
  const timeout = setTimeout(() => requestController?.abort(), 90000);
  const card = $('.result-card');
  card.classList.add('is-loading');
  card.setAttribute('aria-busy', 'true');
  $('#probability-value').textContent = '…';
  $('#probability-breakdown').hidden = true;
  $('#result-state').textContent = 'Calculando';
  $('#result-title').textContent = 'Mirando el perfil.';
  $('#result-description').textContent = 'La primera predicción puede tardar unos segundos.';
  $('#predict-button').disabled = true;
  $('#predict-button').textContent = 'Calculando…';
  showMessage();
  try {
    const response = await fetch('/api/predict', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(toPayload(current)), signal: requestController.signal });
    let result;
    try { result = await response.json(); } catch { throw new Error('El servicio no está disponible en este momento. Inténtalo de nuevo.'); }
    if (thisRevision !== revision) return;
    if (!response.ok) {
      if (result.fields) {
        showErrors(result.fields);
        const first = Object.keys(result.fields).find(key => FIELDS.some(field => field.key === key));
        if (first) goToStep(GROUPS.findIndex(group => group.fields.some(field => field.key === first)));
      }
      throw new Error(result.error || 'No pudimos calcular la predicción.');
    }
    const probability = result.churn_probability;
    if (!Number.isFinite(probability) || probability < 0 || probability > 1) throw new Error('La respuesta del servicio no es válida.');
    card.classList.remove('is-loading');
    card.classList.toggle('has-churn', result.prediction === 'Yes');
    $('#ring-value').style.strokeDashoffset = String(100 - probability * 100);
    $('#probability-value').textContent = percent(probability);
    $('#result-state').textContent = 'Calculado';
    $('#result-title').textContent = result.prediction === 'Yes' ? 'Posible cancelación.' : 'Probable permanencia.';
    $('#result-description').textContent = result.prediction === 'Yes' ? 'El perfil muestra señales de cancelación. Puede ser un buen momento para acercarse al cliente.' : 'El perfil muestra mayor afinidad con la permanencia en el servicio.';
    $('#churn-value').textContent = percent(probability);
    $('#retention-value').textContent = percent(1 - probability);
    $('#churn-bar').style.width = `${probability * 100}%`;
    $('#probability-breakdown').hidden = false;
    if (result.imputed_total) showMessage('El total acumulado no estaba disponible. Se estimó con el mismo procedimiento del modelo.', true);
    if (window.matchMedia('(max-width: 720px)').matches) card.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  } catch (error) {
    if (thisRevision !== revision) return;
    resetResult();
    showMessage(error.name === 'AbortError' ? 'La consulta tardó más de lo esperado. Inténtalo de nuevo.' : error.message);
  } finally {
    clearTimeout(timeout);
    if (thisRevision === revision) {
      card.classList.remove('is-loading');
      card.setAttribute('aria-busy', 'false');
      $('#predict-button').disabled = false;
      $('#predict-button').innerHTML = 'Calcular predicción <span aria-hidden="true">↗</span>';
    }
  }
});

refreshProgress();
