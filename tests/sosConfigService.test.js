const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const {
  readSosConfig,
  saveSosConfig,
  validateSosConfig
} = require('../services/sosConfigService');

async function createTempConfigPath() {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sos-config-'));
  return path.join(tempDir, 'sos-config.json');
}

test('reads env defaults when config file is missing', async () => {
  const configPath = await createTempConfigPath();
  const config = await readSosConfig({
    configPath,
    env: {
      SOS_DEFAULT_CONTACT: '社区值班中心',
      SOS_DEFAULT_PHONE: '15104086499',
      SOS_DIAL_ENABLED: 'true'
    }
  });

  assert.equal(config.defaultContactName, '社区值班中心');
  assert.equal(config.defaultPhone, '15104086499');
  assert.equal(config.dialEnabled, true);
  assert.equal(config.source, 'env');
});

test('saves config with audit metadata and reads it back', async () => {
  const configPath = await createTempConfigPath();

  const saved = await saveSosConfig(
    {
      defaultContactName: '社区值班中心',
      defaultPhone: '13800138000',
      dialEnabled: false,
      note: '值班电话'
    },
    {
      configPath,
      operator: {
        id: 1,
        username: 'admin'
      }
    }
  );

  assert.equal(saved.defaultContactName, '社区值班中心');
  assert.equal(saved.defaultPhone, '13800138000');
  assert.equal(saved.dialEnabled, false);
  assert.equal(saved.updatedById, 1);
  assert.equal(saved.updatedByName, 'admin');
  assert.equal(saved.source, 'file');

  const reread = await readSosConfig({ configPath });
  assert.equal(reread.defaultPhone, '13800138000');
  assert.equal(reread.updatedByName, 'admin');
  assert.equal(reread.note, '值班电话');
});

test('partial saves preserve existing config fields', async () => {
  const configPath = await createTempConfigPath();

  await saveSosConfig(
    {
      defaultContactName: '社区值班中心',
      defaultPhone: '13800138000',
      dialEnabled: false,
      note: '首次配置'
    },
    { configPath }
  );

  await saveSosConfig(
    {
      defaultPhone: '13900139000'
    },
    { configPath }
  );

  const reread = await readSosConfig({ configPath });
  assert.equal(reread.defaultContactName, '社区值班中心');
  assert.equal(reread.defaultPhone, '13900139000');
  assert.equal(reread.dialEnabled, false);
  assert.equal(reread.note, '首次配置');
});

test('rejects invalid phone numbers', async () => {
  assert.throws(() => validateSosConfig({
    defaultContactName: '社区值班中心',
    defaultPhone: 'abc123',
    dialEnabled: true
  }), /手机号格式不正确/);
});