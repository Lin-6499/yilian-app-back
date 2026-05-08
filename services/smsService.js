const OpenApi = require('@alicloud/openapi-client');
const Dypnsapi20170525 = require('@alicloud/dypnsapi20170525');

function getRequiredEnv(name) {
  const value = String(process.env[name] || '').trim();

  if (!value) {
    throw new Error(`${name} is not configured`);
  }

  return value;
}

function getClient() {
  return new Dypnsapi20170525.default(
    new OpenApi.Config({
      accessKeyId: getRequiredEnv('ALIYUN_ACCESS_KEY_ID'),
      accessKeySecret: getRequiredEnv('ALIYUN_ACCESS_KEY_SECRET'),
      endpoint: process.env.ALIYUN_SMS_ENDPOINT || 'dypnsapi.aliyuncs.com'
    })
  );
}

async function sendVerifyCode({ phone, purpose }) {
  const signName = getRequiredEnv('ALIYUN_SMS_SIGN_NAME');
  const templateCode = getRequiredEnv('ALIYUN_SMS_TEMPLATE_CODE');
  const client = getClient();

  const request = new Dypnsapi20170525.SendSmsVerifyCodeRequest({
    phoneNumber: phone,
    signName,
    templateCode,
    templateParam: JSON.stringify({ code: '##code##', min: 5 }),
    validTime: parseInt(process.env.ALIYUN_SMS_VALID_TIME || '300', 10),
    codeLength: 6,
    codeType: '1'
  });

  const response = await client.sendSmsVerifyCode(request);
  const body = response?.body || {};
  const statusCode = String(body.code || body.Code || '').toUpperCase();

  if (statusCode !== 'OK') {
    throw new Error(body.message || body.Message || `短信发送失败(${statusCode || 'UNKNOWN'})`);
  }

  return {
    audit: {
      phone,
      purpose,
      requestId: body.requestId || body.RequestId || null,
      statusCode,
      message: body.message || body.Message || null
    }
  };
}

async function checkVerifyCode({ phone, code }) {
  const client = getClient();
  const request = new Dypnsapi20170525.CheckSmsVerifyCodeRequest({
    phoneNumber: phone,
    verifyCode: String(code || '').trim()
  });

  const response = await client.checkSmsVerifyCode(request);
  const body = response?.body || {};
  const statusCode = String(body.code || body.Code || '').toUpperCase();
  const verifyResult = String(
    body?.model?.verifyResult ||
    body?.model?.VerifyResult ||
    ''
  ).toUpperCase();

  if (statusCode !== 'OK') {
    return {
      pass: false,
      retryable: true,
      reason: body.message || body.Message || `短信核验失败(${statusCode || 'UNKNOWN'})`,
      audit: {
        requestId: body.requestId || body.RequestId || null,
        statusCode,
        verifyResult
      }
    };
  }

  return {
    pass: verifyResult === 'PASS',
    retryable: false,
    reason: body.message || body.Message || null,
    audit: {
      requestId: body.requestId || body.RequestId || null,
      statusCode,
      verifyResult
    }
  };
}

module.exports = {
  sendVerifyCode,
  checkVerifyCode
};