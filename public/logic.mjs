export const SERVICE_FIELDS = ['OnlineSecurity', 'OnlineBackup', 'DeviceProtection', 'TechSupport', 'StreamingTV', 'StreamingMovies'];
const yesNo = [['Yes', 'Sí'], ['No', 'No']];
const serviceChoices = [...yesNo, ['No internet service', 'Sin internet']];
export const GROUPS = [
  { title: 'Cliente', subtitle: 'Un poco de contexto.', description: 'Cuéntanos sobre el cliente y su tiempo con el servicio.', fields: [
    { key: 'gender', label: 'Género', options: [['Female', 'Femenino'], ['Male', 'Masculino']] },
    { key: 'SeniorCitizen', label: '¿Es adulto mayor?', options: [['1', 'Sí'], ['0', 'No']] },
    { key: 'Partner', label: '¿Tiene pareja?', options: yesNo },
    { key: 'Dependents', label: '¿Tiene personas a cargo?', options: yesNo },
    { key: 'tenure', label: 'Antigüedad', type: 'number', unit: 'meses', step: '1', max: 1200, placeholder: 'Ej. 24', help: 'Meses completos con el servicio.' },
  ] },
  { title: 'Servicios', subtitle: 'Lo que tiene contratado.', description: 'Selecciona los servicios activos en su plan.', fields: [
    { key: 'PhoneService', label: 'Servicio de teléfono', options: yesNo },
    { key: 'MultipleLines', label: 'Varias líneas telefónicas', options: [...yesNo, ['No phone service', 'Sin teléfono']] },
    { key: 'InternetService', label: 'Servicio de internet', options: [['DSL', 'DSL'], ['Fiber optic', 'Fibra óptica'], ['No', 'Sin internet']] },
    { key: 'OnlineSecurity', label: 'Seguridad en línea', options: serviceChoices },
    { key: 'OnlineBackup', label: 'Respaldo en línea', options: serviceChoices },
    { key: 'DeviceProtection', label: 'Protección de dispositivos', options: serviceChoices },
    { key: 'TechSupport', label: 'Soporte técnico', options: serviceChoices },
    { key: 'StreamingTV', label: 'Televisión en streaming', options: serviceChoices },
    { key: 'StreamingMovies', label: 'Películas en streaming', options: serviceChoices },
  ] },
  { title: 'Facturación', subtitle: 'Los detalles del plan.', description: 'Usa la misma unidad monetaria para ambos importes.', fields: [
    { key: 'Contract', label: 'Tipo de contrato', options: [['Month-to-month', 'Mes a mes'], ['One year', 'Un año'], ['Two year', 'Dos años']] },
    { key: 'PaperlessBilling', label: 'Factura electrónica', options: yesNo },
    { key: 'PaymentMethod', label: 'Forma de pago', options: [['Electronic check', 'Cheque electrónico'], ['Mailed check', 'Cheque por correo'], ['Bank transfer (automatic)', 'Transferencia automática'], ['Credit card (automatic)', 'Tarjeta de crédito automática']] },
    { key: 'MonthlyCharges', label: 'Cargo mensual', type: 'number', step: '0.01', max: 1000000, placeholder: 'Ej. 65.50', unit: '$' },
    { key: 'TotalCharges', label: 'Total acumulado', type: 'number', step: '0.01', max: 1000000000, placeholder: 'Ej. 1572.00', unit: '$', optional: true, help: 'Si no lo conoces, puedes dejarlo vacío.' },
  ] },
];
export const FIELDS = GROUPS.flatMap(group => group.fields);
const pick = (values, rng) => values[Math.min(values.length - 1, Math.floor(rng() * values.length))];
const money = value => String(Math.round(value * 100) / 100);

export function coherenceErrors(values) {
  const errors = {};
  const phone = values.PhoneService;
  const lines = values.MultipleLines;
  if (phone && lines && ((phone === 'No') !== (lines === 'No phone service'))) {
    errors.MultipleLines = 'Debe coincidir con el servicio de teléfono.';
  }
  for (const name of SERVICE_FIELDS) {
    if (values.InternetService && values[name] && ((values.InternetService === 'No') !== (values[name] === 'No internet service'))) {
      errors[name] = 'Debe coincidir con el servicio de internet.';
    }
  }
  return errors;
}

/** Generate a coherent fictional client while keeping every manual value exact. */
export function generateProfile(current, pinned, rng = Math.random) {
  const manual = Object.fromEntries([...pinned].filter(key => current[key] !== '').map(key => [key, current[key]]));
  const value = (name, factory) => name in manual ? manual[name] : factory();
  const yes = () => pick(['Yes', 'No'], rng);
  const profile = {};
  profile.gender = value('gender', () => pick(['Female', 'Male'], rng));
  profile.SeniorCitizen = value('SeniorCitizen', () => pick(['0', '1'], rng));
  profile.Partner = value('Partner', yes);
  profile.Dependents = value('Dependents', yes);
  profile.tenure = value('tenure', () => String(1 + Math.floor(rng() * 72)));
  profile.PhoneService = value('PhoneService', () => {
    if (manual.MultipleLines) return manual.MultipleLines === 'No phone service' ? 'No' : 'Yes';
    return yes();
  });
  profile.MultipleLines = value('MultipleLines', () => profile.PhoneService === 'No' ? 'No phone service' : yes());
  profile.InternetService = value('InternetService', () => {
    if (SERVICE_FIELDS.some(key => manual[key] === 'No internet service')) return 'No';
    if (SERVICE_FIELDS.some(key => ['Yes', 'No'].includes(manual[key]))) return pick(['DSL', 'Fiber optic'], rng);
    return pick(['DSL', 'Fiber optic', 'No'], rng);
  });
  for (const name of SERVICE_FIELDS) {
    profile[name] = value(name, () => profile.InternetService === 'No' ? 'No internet service' : yes());
  }
  profile.Contract = value('Contract', () => pick(['Month-to-month', 'One year', 'Two year'], rng));
  profile.PaperlessBilling = value('PaperlessBilling', yes);
  profile.PaymentMethod = value('PaymentMethod', () => pick(GROUPS[2].fields[2].options.map(([key]) => key), rng));
  profile.MonthlyCharges = value('MonthlyCharges', () => {
    const base = profile.InternetService === 'No' ? 18.5 : profile.InternetService === 'DSL' ? 35 : 65;
    const extras = SERVICE_FIELDS.filter(name => profile[name] === 'Yes').length;
    return money(Math.min(118.75, base + rng() * 12 + extras * 5));
  });
  profile.TotalCharges = value('TotalCharges', () => money(Number(profile.tenure) * Number(profile.MonthlyCharges) * (0.85 + rng() * 0.25)));
  const errors = coherenceErrors(profile);
  if (Object.keys(errors).length) {
    return { profile: null, errors, message: 'Hay datos manuales que no coinciden entre sí. Revísalos; no hemos cambiado ninguno.' };
  }
  return { profile, errors: {} };
}

export function validateProfile(values) {
  const errors = {};
  for (const field of FIELDS) {
    const value = values[field.key];
    if ((value === '' || value == null) && !field.optional) errors[field.key] = 'Completa este dato.';
    else if (field.type === 'number' && value !== '' && value != null) {
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0 || number > field.max) errors[field.key] = 'Escribe un importe válido, sin valores negativos.';
      if (field.key === 'tenure' && (!Number.isInteger(number) || number < 0 || number > field.max)) errors[field.key] = 'Escribe una cantidad válida de meses completos.';
    } else if (field.options && !field.options.some(([key]) => key === String(value))) errors[field.key] = 'Selecciona una opción válida.';
  }
  return { ...errors, ...coherenceErrors(values) };
}

export function toPayload(values) {
  return Object.fromEntries(FIELDS.map(field => {
    let value = values[field.key];
    if (field.type === 'number' || field.key === 'SeniorCitizen') value = value === '' || value == null ? null : Number(value);
    return [field.key, value];
  }));
}
