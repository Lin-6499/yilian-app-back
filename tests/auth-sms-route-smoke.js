const assert = require('assert');
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const Module = require('module');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
process.env.SMS_TOKEN_SECRET = process.env.SMS_TOKEN_SECRET || 'test-sms-token-secret';
process.env.SMS_CODE_SECRET = process.env.SMS_CODE_SECRET || 'test-sms-code-secret';

const { hashSmsCode } = require('../utils/sms-ticket');

function createState() {
  return {
    nextSmsId: 1,
    nextUserId: 2,
    smsRows: new Map(),
    usersByPhone: new Map([
      [
        '13800138009',
        {
          id: 1,
          username: 'phone-user',
          password: '$2b$10$unused',
          role: 'elderly',
          phone: '13800138009',
          avatar: null,
          points: 0,
          real_name: null,
          emergency_contact: null,
          emergency_phone: null,
          status: 'active'
        }
      ]
    ])
  };
}

function createMockDb(state) {
  const query = async (sql, params = []) => {
    if (sql.includes('COUNT(*) AS total FROM sms_codes')) {
      return [[{ total: 0 }]];
    }

    if (sql.startsWith('SELECT GET_LOCK(?, 5) AS lockResult')) {
      return [[{ lockResult: 1 }]];
    }

    if (sql.startsWith('SELECT RELEASE_LOCK(?)')) {
      return [[{ releaseResult: 1 }]];
    }

    if (sql.startsWith('INSERT INTO sms_codes')) {
      const [phone, purpose, codeHash, ip, sendResp] = params;
      const id = state.nextSmsId += 1;
      state.smsRows.set(id, {
        id,
        phone,
        purpose,
        code_hash: codeHash,
        ip,
        send_resp: sendResp,
        used: 0,
        attempts: 0,
        verified_token_jti: null,
        verified_token_used: 0,
        expires_at: new Date(Date.now() + 5 * 60 * 1000)
      });
      return [{ insertId: id }];
    }

    if (sql.startsWith('UPDATE sms_codes SET verified_token_used = 1 WHERE id = ? AND verified_token_jti = ? AND verified_token_used = 0')) {
      const [id, jti] = params;
      const row = state.smsRows.get(id);

      if (!row || row.verified_token_jti !== jti || row.verified_token_used === 1) {
        return [{ affectedRows: 0 }];
      }

      row.verified_token_used = 1;
      return [{ affectedRows: 1 }];
    }

    if (sql.startsWith('SELECT id, phone, purpose, code_hash, used, attempts, expires_at FROM sms_codes WHERE id = ? FOR UPDATE')) {
      const [id] = params;
      const row = state.smsRows.get(id);

      return [[row].filter(Boolean)];
    }

    if (sql.startsWith('SELECT * FROM users WHERE username = ? OR phone = ?')) {
      const [, phone] = params;
      const existing = Array.from(state.usersByPhone.values()).filter((user) => user.phone === phone);
      return [existing];
    }

    if (sql.startsWith('INSERT INTO users')) {
      const [username, password, role, phone] = params;
      const id = state.nextUserId += 1;
      const user = {
        id,
        username,
        password,
        role,
        phone,
        avatar: null,
        points: 500,
        real_name: null,
        emergency_contact: null,
        emergency_phone: null,
        status: 'active'
      };
      state.usersByPhone.set(phone, user);
      return [{ insertId: id }];
    }

    if (sql.startsWith('SELECT * FROM users WHERE id = ?')) {
      const [id] = params;
      const user = Array.from(state.usersByPhone.values()).find((item) => item.id === id);
      return [[user]];
    }

    if (sql.startsWith('SELECT * FROM users WHERE phone = ?')) {
      const [phone] = params;
      const user = state.usersByPhone.get(phone);
      return [[user].filter(Boolean)];
    }

    if (sql.startsWith('UPDATE sms_codes SET used = 1, attempts = attempts + 1, verified_token_jti = ?, verified_token_used = 0 WHERE id = ?')) {
      const [verifiedTokenJti, id] = params;
      const row = state.smsRows.get(id);

      if (!row) {
        return [{ affectedRows: 0 }];
      }

      row.used = 1;
      row.attempts += 1;
      row.verified_token_jti = verifiedTokenJti;
      row.verified_token_used = 0;
      return [{ affectedRows: 1 }];
    }

    if (sql.startsWith('UPDATE sms_codes SET attempts = attempts + 1 WHERE id = ?')) {
      const [id] = params;
      const row = state.smsRows.get(id);

      if (row) {
        row.attempts += 1;
      }

      return [{ affectedRows: row ? 1 : 0 }];
    }

    return [[]];
  };

  const getConnection = async () => ({
    beginTransaction: async () => {},
    query,
    commit: async () => {},
    rollback: async () => {},
    release: () => {}
  });

  return { query, getConnection };
}

function createMockSmsService() {
  return {
    sendVerifyCode: async ({ phone, purpose }) => ({
      audit: {
        phone,
        purpose,
        requestId: 'req-1',
        statusCode: 'OK',
        message: 'ok'
      }
    }),
    checkVerifyCode: async ({ code }) => ({
      pass: String(code) === '123456',
      reason: null,
      audit: {
        requestId: 'req-2',
        statusCode: 'OK',
        verifyResult: String(code) === '123456' ? 'PASS' : 'UNKNOWN'
      }
    })
  };
}

function loadAuthRouter(mockDb, mockSmsService) {
  const originalLoad = Module._load;

  Module._load = function patchedLoad(requestPath, parent, isMain) {
    if (requestPath === '../config/db') {
      return mockDb;
    }

    if (requestPath === '../services/smsService') {
      return mockSmsService;
    }

    if (requestPath === '../../../shared/jwt-secret') {
      return {
        getJwtSecret: () => process.env.JWT_SECRET
      };
    }

    return originalLoad.call(this, requestPath, parent, isMain);
  };

  delete require.cache[require.resolve('../routes/auth')];
  const authRouter = require('../routes/auth');
  Module._load = originalLoad;
  return authRouter;
}

function createApp(authRouter) {
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRouter);
  return app;
}

async function main() {
  const state = createState();
  const mockDb = createMockDb(state);
  const mockSmsService = createMockSmsService();
  const app = createApp(loadAuthRouter(mockDb, mockSmsService));

  const sendRes = await request(app)
    .post('/api/auth/sms/send')
    .send({ phone: '13800138009', purpose: 'login' });

  assert.strictEqual(sendRes.statusCode, 200);
  assert.ok(sendRes.body.challengeToken);

  const verifyRes = await request(app)
    .post('/api/auth/sms/verify')
    .send({
      phone: '13800138009',
      code: '123456',
      purpose: 'login',
      challengeToken: sendRes.body.challengeToken
    });

  assert.strictEqual(verifyRes.statusCode, 200);
  assert.ok(verifyRes.body.smsToken);

  const loginRes = await request(app)
    .post('/api/auth/login/phone')
    .send({
      phone: '13800138009',
      smsToken: verifyRes.body.smsToken
    });

  assert.strictEqual(loginRes.statusCode, 200);
  assert.strictEqual(loginRes.body.user.phone, '13800138009');

  const originalConsoleError = console.error;
  console.error = () => {};

  const replayRes = await request(app)
    .post('/api/auth/login/phone')
    .send({
      phone: '13800138009',
      smsToken: verifyRes.body.smsToken
    });

  console.error = originalConsoleError;

  assert.strictEqual(replayRes.statusCode, 400);

  const registerSendRes = await request(app)
    .post('/api/auth/sms/send')
    .send({ phone: '13800138001', purpose: 'register' });

  assert.strictEqual(registerSendRes.statusCode, 200);

  const registerVerifyRes = await request(app)
    .post('/api/auth/sms/verify')
    .send({
      phone: '13800138001',
      code: '123456',
      purpose: 'register',
      challengeToken: registerSendRes.body.challengeToken
    });

  assert.strictEqual(registerVerifyRes.statusCode, 200);

  const registerRes = await request(app)
    .post('/api/auth/register')
    .send({
      username: 'route-smoke',
      password: 'Passw0rd123',
      role: 'elderly',
      phone: '13800138001',
      smsToken: registerVerifyRes.body.smsToken
    });

  assert.strictEqual(registerRes.statusCode, 201);
  assert.strictEqual(registerRes.body.user.phone, '13800138001');

  console.log('auth sms route smoke test passed.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});