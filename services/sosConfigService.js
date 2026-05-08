const path = require('node:path');
const shared = require('../shared/sos-config');

const DEFAULT_CONFIG_PATH = path.resolve(__dirname, '..', '..', '..', 'shared', 'sos-config.json');

function readSosConfig(options = {}) {
  return shared.readSosConfig({
    ...options,
    configPath: options.configPath || DEFAULT_CONFIG_PATH
  });
}

function saveSosConfig(input, options = {}) {
  return shared.saveSosConfig(input, {
    ...options,
    configPath: options.configPath || DEFAULT_CONFIG_PATH
  });
}

function resolveSosTarget(options = {}) {
  return shared.resolveSosTarget(options);
}

module.exports = {
  DEFAULT_CONFIG_PATH,
  normalizePhone: shared.normalizePhone,
  isValidPhone: shared.isValidPhone,
  getSosDefaults: shared.getEnvDefaults,
  readSosConfig,
  saveSosConfig,
  validateSosConfig: shared.validateSosConfig,
  resolveSosTarget
};