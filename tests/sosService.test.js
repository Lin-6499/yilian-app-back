const test = require('node:test');
const assert = require('node:assert/strict');

const {
  resolveSosTarget,
  getSosDefaults,
  isValidPhone
} = require('../services/sosService');

test('prefers the user emergency contact when available', () => {
  const result = resolveSosTarget({
    user: {
      emergency_contact: '张三',
      emergency_phone: ' 13800138000 '
    },
    familyContacts: [],
    env: {
      SOS_DEFAULT_CONTACT: '社区值班中心',
      SOS_DEFAULT_PHONE: '15104086499'
    }
  });

  assert.equal(result.contact_name, '张三');
  assert.equal(result.phone, '13800138000');
  assert.equal(result.source, 'user');
});

test('falls back to the first family contact when user contact is missing', () => {
  const result = resolveSosTarget({
    user: {
      emergency_contact: '',
      emergency_phone: ''
    },
    familyContacts: [
      { contact_name: '李四', phone: '13900139000' },
      { contact_name: '王五', phone: '13700137000' }
    ],
    env: {
      SOS_DEFAULT_CONTACT: '社区值班中心',
      SOS_DEFAULT_PHONE: '15104086499'
    }
  });

  assert.equal(result.contact_name, '李四');
  assert.equal(result.phone, '13900139000');
  assert.equal(result.source, 'family');
});

test('falls back to the system hotline when no personal contact exists', () => {
  const result = resolveSosTarget({
    user: null,
    familyContacts: [],
    env: {
      SOS_DEFAULT_CONTACT: '社区值班中心',
      SOS_DEFAULT_PHONE: '15104086499'
    }
  });

  assert.equal(result.contact_name, '社区值班中心');
  assert.equal(result.phone, '15104086499');
  assert.equal(result.source, 'system');
});

test('loads default sos config from env', () => {
  const defaults = getSosDefaults({
    SOS_DEFAULT_CONTACT: '社区值班中心',
    SOS_DEFAULT_PHONE: '15104086499',
    SOS_DIAL_ENABLED: 'false'
  });

  assert.equal(defaults.defaultContactName, '社区值班中心');
  assert.equal(defaults.defaultPhone, '15104086499');
  assert.equal(defaults.dialEnabled, false);
});

test('validates phone numbers', () => {
  assert.equal(isValidPhone('13800138000'), true);
  assert.equal(isValidPhone('+86 13800138000'), true);
  assert.equal(isValidPhone('abc123'), false);
});