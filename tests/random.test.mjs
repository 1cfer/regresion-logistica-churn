import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, SERVICE_FIELDS, generateProfile, validateProfile, toPayload } from '../public/logic.mjs';
function generator(seed) {
  return () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
}
test('random clients have all 19 original fields, valid categories and coherent services', () => {
  for (let i = 0; i < 2000; i++) {
    const { profile } = generateProfile({}, new Set(), generator(i));
    assert.equal(Object.keys(profile).length, 19);
    assert.deepEqual(validateProfile(profile), {});
    assert.equal(typeof toPayload(profile).SeniorCitizen, 'number');
  }
});
test('manual fields are preserved exactly, including zero', () => {
  for (const field of FIELDS) {
    const value = field.options ? field.options[0][0] : '0';
    const current = { [field.key]: value };
    for (let i = 0; i < 30; i++) {
      const { profile } = generateProfile(current, new Set([field.key]), generator(i));
      assert.ok(profile, field.key);
      assert.equal(profile[field.key], value);
      assert.deepEqual(validateProfile(profile), {});
    }
  }
});
test('all manual fields stay unchanged, even after repeated random generation', () => {
  const original = generateProfile({}, new Set(), generator(42)).profile;
  const pinned = new Set(FIELDS.map(field => field.key));
  for (let i = 0; i < 20; i++) {
    assert.deepEqual(generateProfile(original, pinned, generator(i)).profile, original);
  }
});
test('clearing manual protections allows new values everywhere', () => {
  const original = generateProfile({}, new Set(), generator(42)).profile;
  const changed = generateProfile(original, new Set(), generator(52)).profile;
  assert.notDeepEqual(original, changed);
});
test('conflicting manual choices are reported rather than silently overwritten', () => {
  const current = { PhoneService: 'No', MultipleLines: 'Yes' };
  const result = generateProfile(current, new Set(Object.keys(current)));
  assert.equal(result.profile, null);
  assert.ok(result.errors.MultipleLines);
  assert.deepEqual(current, { PhoneService: 'No', MultipleLines: 'Yes' });
});
test('manual service selection constrains the generated internet type', () => {
  for (const field of SERVICE_FIELDS) {
    const result = generateProfile({ [field]: 'No internet service' }, new Set([field]));
    assert.equal(result.profile.InternetService, 'No');
    assert.deepEqual(validateProfile(result.profile), {});
  }
});
