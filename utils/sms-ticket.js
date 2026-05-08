const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../../../shared/jwt-secret');

function isValidPhone(phone) {
  return /^1[3-9]\d{9}$/.test(String(phone || '').trim());
}

function getSmsTokenSecret() {
  const secret = String(process.env.SMS_TOKEN_SECRET || '').trim();
  return secret || `${getJwtSecret()}::sms-token`;
}

function getSmsCodeSecret() {
  const secret = String(process.env.SMS_CODE_SECRET || '').trim();
  return secret || `${getSmsTokenSecret()}::sms-code`;
}

function hashSmsCode({ phone, purpose, code }) {
  return crypto
    .createHmac('sha256', getSmsCodeSecret())
    .update(`${String(phone || '').trim()}:${String(purpose || '').trim()}:${String(code || '').trim()}`)
    .digest('hex');
}

function createSmsChallengeToken({ smsCodeId, phone, purpose }) {
  return jwt.sign(
    {
      kind: 'sms_challenge',
      smsCodeId,
      phone,
      purpose
    },
    getSmsTokenSecret(),
    { expiresIn: process.env.SMS_CHALLENGE_TTL || '5m' }
  );
}

function verifySmsChallengeToken(token, { phone, purpose }) {
  const payload = jwt.verify(token, getSmsTokenSecret());

  if (payload.kind !== 'sms_challenge') {
    throw new Error('短信票据无效');
  }

  if (payload.phone !== phone || payload.purpose !== purpose) {
    throw new Error('短信票据不匹配');
  }

  return payload;
}

function createVerifiedSmsToken({ smsCodeId, phone, purpose }) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      kind: 'sms_verified',
      jti,
      smsCodeId,
      phone,
      purpose
    },
    getSmsTokenSecret(),
    { expiresIn: process.env.SMS_VERIFIED_TTL || '10m' }
  );

  return { token, jti };
}

function verifyVerifiedSmsToken(token, { phone, purpose }) {
  const payload = jwt.verify(token, getSmsTokenSecret());

  if (payload.kind !== 'sms_verified') {
    throw new Error('短信票据无效');
  }

  if (payload.phone !== phone) {
    throw new Error('手机号与短信票据不一致');
  }

  if (payload.purpose !== purpose) {
    throw new Error('短信用途不一致');
  }

  return payload;
}

module.exports = {
  isValidPhone,
  hashSmsCode,
  createSmsChallengeToken,
  verifySmsChallengeToken,
  createVerifiedSmsToken,
  verifyVerifiedSmsToken
};