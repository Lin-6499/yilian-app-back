-- 创建数据库
CREATE DATABASE IF NOT EXISTS yilian_elderly_care CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE yilian_elderly_care;

-- 用户表 (Users)
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE COMMENT '用户名',
    password VARCHAR(255) NOT NULL COMMENT '加密密码',
    role ENUM('elderly', 'volunteer', 'family', 'admin') NOT NULL COMMENT '用户角色',
    phone VARCHAR(20) UNIQUE COMMENT '手机号',
    real_name VARCHAR(50) COMMENT '真实姓名',
    id_card VARCHAR(20) COMMENT '身份证号',
    avatar VARCHAR(255) COMMENT '头像URL',
    points INT DEFAULT 0 COMMENT '时间币积分',
    address VARCHAR(255) COMMENT '居住地址',
    emergency_contact VARCHAR(50) COMMENT '紧急联系人姓名',
    emergency_phone VARCHAR(20) COMMENT '紧急联系人电话',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) COMMENT='用户表';

-- 短信验证码表 (SmsCodes)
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

-- 任务需求表 (Tasks)
CREATE TABLE IF NOT EXISTS tasks (
    id INT AUTO_INCREMENT PRIMARY KEY,
    publisher_id INT NOT NULL COMMENT '发布者ID',
    title VARCHAR(100) NOT NULL COMMENT '任务标题',
    description TEXT COMMENT '任务详情',
    category ENUM('cleaning', 'cooking', 'chatting', 'shopping', 'medical', 'tech_support', 'other') NOT NULL COMMENT '任务类型',
    points_reward INT NOT NULL COMMENT '悬赏积分',
    status ENUM('pending', 'assigned', 'in_progress', 'completed', 'cancelled') DEFAULT 'pending' COMMENT '任务状态',
    location VARCHAR(255) NOT NULL COMMENT '服务地点',
    scheduled_time DATETIME NOT NULL COMMENT '预约时间',
    volunteer_id INT COMMENT '接单志愿者ID',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (publisher_id) REFERENCES users(id),
    FOREIGN KEY (volunteer_id) REFERENCES users(id)
) COMMENT='互助任务表';

-- 积分流水表 (PointsLog)
CREATE TABLE IF NOT EXISTS points_log (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL COMMENT '用户ID',
    amount INT NOT NULL COMMENT '变动积分(正数为增，负数为减)',
    type ENUM('task_reward', 'task_payment', 'mall_exchange', 'system_grant', 'donation') NOT NULL COMMENT '变动类型',
    description VARCHAR(255) COMMENT '描述',
    related_id INT COMMENT '关联ID(任务ID或订单ID)',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='积分流水表';

-- 健康数据表 (HealthData)
CREATE TABLE IF NOT EXISTS health_data (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL COMMENT '用户ID',
    blood_pressure_systolic INT COMMENT '收缩压',
    blood_pressure_diastolic INT COMMENT '舒张压',
    heart_rate INT COMMENT '心率',
    blood_sugar FLOAT COMMENT '血糖',
    measured_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP COMMENT '测量时间',
    FOREIGN KEY (user_id) REFERENCES users(id)
) COMMENT='健康数据表';

-- 商品表 (Products) - 积分商城
CREATE TABLE IF NOT EXISTS products (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL COMMENT '商品名称',
    description TEXT COMMENT '商品描述',
    image_url VARCHAR(255) COMMENT '商品图片',
    price_points INT NOT NULL COMMENT '兑换所需积分',
    stock INT DEFAULT 0 COMMENT '库存',
    category ENUM('goods', 'service') NOT NULL COMMENT '商品类型',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) COMMENT='积分商城商品表';

-- 兑换订单表 (Orders)
CREATE TABLE IF NOT EXISTS orders (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL COMMENT '用户ID',
    product_id INT NOT NULL COMMENT '商品ID',
    points_cost INT NOT NULL COMMENT '消耗积分',
    status ENUM('pending', 'shipped', 'completed', 'cancelled') DEFAULT 'pending' COMMENT '订单状态',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (product_id) REFERENCES products(id)
) COMMENT='兑换订单表';

-- 老年大学课程表 (VideoCourses)
CREATE TABLE IF NOT EXISTS video_courses (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(200) NOT NULL COMMENT '课程标题',
    category ENUM('yangsheng', 'xiqu', 'legal') NOT NULL COMMENT '课程分类',
    description TEXT COMMENT '课程简介',
    video_url VARCHAR(500) NOT NULL COMMENT '视频地址',
    cover_url VARCHAR(500) COMMENT '封面地址',
    tags TEXT COMMENT '标签(JSON字符串或逗号分隔)',
    status ENUM('published', 'hidden') NOT NULL DEFAULT 'published' COMMENT '状态',
    sort_order INT NOT NULL DEFAULT 0 COMMENT '排序值',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) COMMENT='老年大学课程表';

-- 视频收藏表 (VideoFavorites)
CREATE TABLE IF NOT EXISTS video_favorites (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL COMMENT '用户ID',
    video_id INT NOT NULL COMMENT '课程ID',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (video_id) REFERENCES video_courses(id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_video (user_id, video_id)
) COMMENT='视频收藏表';

-- 社区活动表 (Activities)
CREATE TABLE IF NOT EXISTS activities (
    id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(100) NOT NULL COMMENT '活动标题',
    description TEXT COMMENT '活动详情',
    location VARCHAR(255) NOT NULL COMMENT '活动地点',
    start_time DATETIME NOT NULL COMMENT '开始时间',
    end_time DATETIME NOT NULL COMMENT '结束时间',
    max_participants INT DEFAULT 0 COMMENT '最大参与人数(0为不限)',
    image_url VARCHAR(255) COMMENT '活动海报',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) COMMENT='社区活动表';

-- 活动报名表 (ActivitySignups)
CREATE TABLE IF NOT EXISTS activity_signups (
    id INT AUTO_INCREMENT PRIMARY KEY,
    activity_id INT NOT NULL,
    user_id INT NOT NULL,
    status ENUM('signed_up', 'attended', 'cancelled') DEFAULT 'signed_up',
    signup_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (activity_id) REFERENCES activities(id),
    FOREIGN KEY (user_id) REFERENCES users(id),
    UNIQUE KEY unique_signup (activity_id, user_id)
) COMMENT='活动报名表';
