const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const https = require('https');        // 新增：引入 https 模块
const fs = require('fs');               // 新增：读取证书文件
const pool = require('./config/db');
const { ensureSmsCodesTable } = require('./services/smsSchema');

// Load environment variables
dotenv.config();

const app = express();
const port = process.env.PORT || 3000;   // 默认 3000，HTTPS 也可以使用此端口
const path = require('path');

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Test database connection
async function testDbConnection() {
  try {
    const connection = await pool.getConnection();
    console.log('Successfully connected to the MySQL database.');
    connection.release();
  } catch (error) {
    console.error('Error connecting to the database:', error);
  }
}
testDbConnection();

// Routes
app.get('/', (req, res) => {
  res.send('Yilian Elderly Care Platform API is running');
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/tasks', require('./routes/tasks'));
app.use('/api/products', require('./routes/products'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/announcements', require('./routes/announcements'));
app.use('/api/activities', require('./routes/activities'));
app.use('/api/health', require('./routes/health'));
app.use('/api/family', require('./routes/family'));
app.use('/api/videos', require('./routes/videos'));
app.use('/api/neighbors', require('./routes/neighbors'));
app.use('/api/upload', require('./routes/upload'));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/api/users', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, username, role, points FROM users');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).send('Something broke!');
});

// ========== HTTPS 配置 ==========
// 与第二个后端类似，但这里真正使用 https 模块
const sslOptions = {
  key: fs.readFileSync(`${__dirname}/private-key.pem`),
  cert: fs.readFileSync(`${__dirname}/certificate.pem`),
};

// 启动 HTTPS 服务器
(async () => {
  try {
    await ensureSmsCodesTable();
    // 使用 https.createServer 代替 app.listen
    https.createServer(sslOptions, app).listen(port, '0.0.0.0', () => {
      console.log(`✅ HTTPS Server running on https://0.0.0.0:${port}`);
    });
  } catch (error) {
    console.error('Failed to bootstrap sms_codes table:', error);
    https.createServer(sslOptions, app).listen(port, '0.0.0.0', () => {
      console.log(`✅ HTTPS Server running on https://0.0.0.0:${port} (with table init warning)`);
    });
  }
})();

module.exports = app;