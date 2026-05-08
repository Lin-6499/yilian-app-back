const pool = require('../config/db');

const CREATE_SMS_CODES_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS sms_codes (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    phone VARCHAR(32) NOT NULL COMMENT '手机号',
    purpose VARCHAR(32) NOT NULL COMMENT '用途(login/register)',
    code_hash CHAR(64) NOT NULL COMMENT '验证码哈希',
    jti CHAR(36) DEFAULT NULL COMMENT '票据ID',
    ip VARCHAR(45) DEFAULT NULL COMMENT '请求IP',
    send_resp TEXT DEFAULT NULL COMMENT '短信服务原始返回',
    used TINYINT(1) NOT NULL DEFAULT 0 COMMENT '是否已使用',
    attempts INT UNSIGNED NOT NULL DEFAULT 0 COMMENT '验证失败次数',
    verified_token_jti CHAR(36) DEFAULT NULL COMMENT '已验证票据ID',
    verified_token_used TINYINT(1) NOT NULL DEFAULT 0 COMMENT '已验证票据是否使用',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    INDEX idx_phone_purpose (phone, purpose),
    INDEX idx_expires_at (expires_at),
    INDEX idx_jti (jti)
  ) COMMENT='短信验证码表';
`;

let ensurePromise = null;

async function ensureSmsCodesTable() {
  if (!ensurePromise) {
    ensurePromise = pool.query(CREATE_SMS_CODES_TABLE_SQL);
  }

  return ensurePromise;
}

module.exports = {
  ensureSmsCodesTable
};