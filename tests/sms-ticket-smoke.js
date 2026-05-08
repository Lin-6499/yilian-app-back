const assert = require('assert');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
process.env.SMS_TOKEN_SECRET = process.env.SMS_TOKEN_SECRET || 'test-sms-token-secret';
process.env.SMS_CODE_SECRET = process.env.SMS_CODE_SECRET || 'test-sms-code-secret';

const {
  isValidPhone,
  hashSmsCode,
  createSmsChallengeToken,
  verifySmsChallengeToken,
  createVerifiedSmsToken,
  verifyVerifiedSmsToken
} = require('../utils/sms-ticket');

function main() {
  assert.strictEqual(isValidPhone('13800138000'), true);
  assert.strictEqual(isValidPhone('123456'), false);

  const codeHash = hashSmsCode({ phone: '13800138000', purpose: 'login', code: '123456' });
  assert.strictEqual(typeof codeHash, 'string');
  assert.strictEqual(codeHash.length, 64);

  const challengeToken = createSmsChallengeToken({
    smsCodeId: 1,
    phone: '13800138000',
    purpose: 'login'
  });
  const challengePayload = verifySmsChallengeToken(challengeToken, {
    phone: '13800138000',
    purpose: 'login'
  });
  assert.strictEqual(challengePayload.smsCodeId, 1);

  const verifiedToken = createVerifiedSmsToken({
    smsCodeId: 1,
    phone: '13800138000',
    purpose: 'register'
  });
  const verifiedPayload = verifyVerifiedSmsToken(verifiedToken.token, {
    phone: '13800138000',
    purpose: 'register'
  });
  assert.strictEqual(verifiedPayload.kind, 'sms_verified');
  assert.strictEqual(typeof verifiedToken.jti, 'string');

  console.log('sms-ticket smoke test passed.');
}

main();