import { GROUPS } from './logic.mjs';

const copy = {
  es: {
    title: 'Regresión logística', language: 'Idioma', formTitle: 'Datos del cliente', random: 'Al azar', clear: 'Limpiar todo',
    previous: 'Anterior', next: 'Continuar', predict: 'Calcular predicción', optional: 'Opcional', select: 'Seleccionar',
    sections: 'Secciones del formulario', prediction: 'Predicción', pending: 'Por calcular', calculated: 'Calculado', calculating: 'Calculando…',
    caption: 'probabilidad de cancelación', noResult: 'Sin resultado', emptyDescription: 'Completa el formulario y calcula la predicción.',
    loadingTitle: 'Calculando predicción', loadingDescription: 'La primera consulta puede tardar unos segundos.',
    churnTitle: 'Posible cancelación', retentionTitle: 'Probable permanencia', churnDescription: 'El modelo predice cancelación del servicio.',
    retentionDescription: 'El modelo predice permanencia en el servicio.', churn: 'Cancelación', retention: 'Permanencia', estimate: 'Probabilidad estimada por el modelo.',
    completed: '{count} de 19 datos completados', manualNone: 'Los datos manuales se conservan.', manualCount: '{count} datos manuales protegidos.', manualOne: '1 dato manual protegido.',
    manualLabel: 'Dato manual protegido', manualHelp: 'Al azar no cambia este dato.', completeStep: 'Completa los datos señalados para continuar.', review: 'Revisa los datos señalados antes de calcular.',
    randomReady: 'Datos de ejemplo generados.', randomProtected: 'Datos de ejemplo generados. Los datos manuales se conservaron.',
    randomConflict: 'Hay datos manuales que no coinciden entre sí. Revísalos; no se ha cambiado ninguno.', unavailable: 'El servicio no está disponible. Inténtalo de nuevo.',
    failed: 'No se pudo calcular la predicción.', invalidResponse: 'La respuesta del servicio no es válida.', timeout: 'La consulta tardó más de lo esperado. Inténtalo de nuevo.',
    imputed: 'El total acumulado se estimó con el imputador del modelo.'
  },
  en: {
    title: 'Logistic regression', language: 'Language', formTitle: 'Customer data', random: 'Random', clear: 'Clear all',
    previous: 'Previous', next: 'Continue', predict: 'Calculate prediction', optional: 'Optional', select: 'Select',
    sections: 'Form sections', prediction: 'Prediction', pending: 'Pending', calculated: 'Calculated', calculating: 'Calculating…',
    caption: 'churn probability', noResult: 'No result', emptyDescription: 'Complete the form and calculate the prediction.',
    loadingTitle: 'Calculating prediction', loadingDescription: 'The first request may take a few seconds.',
    churnTitle: 'Churn: Yes', retentionTitle: 'Churn: No', churnDescription: 'The model predicts service cancellation.',
    retentionDescription: 'The model predicts the customer will stay.', churn: 'Churn', retention: 'No churn', estimate: 'Probability estimated by the model.',
    completed: '{count} of 19 fields completed', manualNone: 'Manual values are preserved.', manualCount: '{count} manual values protected.', manualOne: '1 manual value protected.',
    manualLabel: 'Manual value protected', manualHelp: 'Random does not change this value.', completeStep: 'Complete the highlighted fields to continue.', review: 'Review the highlighted fields before calculating.',
    randomReady: 'Example data generated.', randomProtected: 'Example data generated. Manual values were preserved.',
    randomConflict: 'Some manual values are inconsistent. Review them; none have been changed.', unavailable: 'The service is unavailable. Please try again.',
    failed: 'The prediction could not be calculated.', invalidResponse: 'The service returned an invalid response.', timeout: 'The request took too long. Please try again.',
    imputed: 'TotalCharges was estimated using the model’s imputer.'
  }
};

const errors = {
  'Completa este dato.': 'Complete this field.',
  'Escribe un importe válido, sin valores negativos.': 'Enter a valid, non-negative amount.',
  'Escribe un número válido, sin valores negativos.': 'Enter a valid, non-negative number.',
  'Escribe una cantidad válida de meses completos.': 'Enter a valid number of whole months.',
  'Selecciona una opción válida.': 'Select a valid option.',
  'Debe coincidir con el servicio de teléfono.': 'Must match PhoneService.',
  'Debe coincidir con el servicio de internet.': 'Must match InternetService.',
  'La selección debe coincidir con el servicio de teléfono.': 'Must match PhoneService.',
  'La selección debe coincidir con el servicio de internet.': 'Must match InternetService.',
  'Hay datos manuales que no coinciden entre sí. Revísalos; no hemos cambiado ninguno.': copy.en.randomConflict
};

export function translateError(message, language) {
  if (language === 'es') return message;
  return errors[message] || copy.en.failed;
}

export function text(language, key, parameters = {}) {
  const value = (copy[language] || copy.es)[key];
  if (!value) return translateError(key, language);
  return value.replace(/\{(\w+)\}/g, (_, name) => parameters[name] ?? '');
}

export function getGroups(language = 'es') {
  const headings = language === 'en'
    ? [['Customer', 'Customer data', ''], ['Services', 'Services', ''], ['Billing', 'Contract and billing', 'Use the same currency for both amounts.']]
    : [['Cliente', 'Datos del cliente', ''], ['Servicios', 'Servicios contratados', ''], ['Facturación', 'Contrato y facturación', 'Usa la misma unidad monetaria para ambos importes.']];
  return GROUPS.map((group, index) => ({
    ...group, title: headings[index][0], subtitle: headings[index][1], description: headings[index][2],
    fields: group.fields.map(field => ({
      ...field,
      label: language === 'en' ? field.key : field.label,
      options: field.options?.map(([value, label]) => [value, language === 'en' ? (field.key === 'SeniorCitizen' ? `${value} (${value === '1' ? 'Yes' : 'No'})` : value) : label]),
      placeholder: language === 'en' ? field.placeholder?.replace('Ej.', 'e.g.') : field.placeholder,
      unit: language === 'en' && field.unit === 'meses' ? 'months' : field.unit,
      help: language === 'en' && field.help ? (field.key === 'tenure' ? 'Whole months with the service.' : 'Leave blank if unknown.') : field.help
    }))
  }));
}
