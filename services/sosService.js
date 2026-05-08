const shared = require('../shared/sos-config');

function getSosDefaults(env = process.env) {
  return shared.getEnvDefaults(env);
}

module.exports = {
  normalizePhone: shared.normalizePhone,
  isValidPhone: shared.isValidPhone,
  getSosDefaults,
  readSosConfig: require('./sosConfigService').readSosConfig,
  saveSosConfig: require('./sosConfigService').saveSosConfig,
  resolveSosTarget: require('./sosConfigService').resolveSosTarget
};