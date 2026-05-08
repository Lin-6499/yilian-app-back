/*
 Navicat Premium Data Transfer

 Source Server         : localhost_3306
 Source Server Type    : MySQL
 Source Server Version : 80013
 Source Host           : localhost:3306
 Source Schema         : yilian_elderly_care

 Target Server Type    : MySQL
 Target Server Version : 80013
 File Encoding         : 65001

 Date: 10/03/2026 15:31:17
*/

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------
-- Table structure for activities
-- ----------------------------
DROP TABLE IF EXISTS `activities`;
CREATE TABLE `activities`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `title` varchar(100) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '活动标题',
  `description` text CHARACTER SET utf8 COLLATE utf8_general_ci NULL COMMENT '活动详情',
  `location` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '活动地点',
  `start_time` datetime(0) NOT NULL COMMENT '开始时间',
  `end_time` datetime(0) NOT NULL COMMENT '结束时间',
  `max_participants` int(11) NULL DEFAULT 0 COMMENT '最大参与人数(0为不限)',
  `image_url` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '活动海报',
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  `organizer` varchar(100) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 3 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '社区活动表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of activities
-- ----------------------------
INSERT INTO `activities` VALUES (1, '社区书法比赛', '弘扬传统文化，欢迎各位长者参加书法比赛', '社区活动中心二楼', '2026-03-06 09:00:00', '2026-03-06 12:00:00', 20, NULL, '2026-03-06 23:31:06', '社区居委会');
INSERT INTO `activities` VALUES (2, '老年健康讲座', '春季养生知识讲座，特邀中医院专家主讲', '社区大会议室', '2026-03-12 14:30:00', '2026-03-12 16:00:00', 50, NULL, '2026-03-06 23:31:06', '社区卫生服务站');
INSERT INTO `activities` VALUES (3, '周末棋牌交流会', '以棋会友，乐在其中', '社区棋牌室', '2026-03-14 13:00:00', '2026-03-14 17:00:00', 30, NULL, '2026-03-06 23:31:06', '老年协会');
INSERT INTO `activities` VALUES (4, '??????', NULL, '?????', '2026-03-20 14:00:00', '2026-03-20 16:00:00', 30, NULL, '2026-03-10 15:04:09', NULL);

-- ----------------------------
-- Table structure for activity_participants
-- ----------------------------
DROP TABLE IF EXISTS `activity_participants`;
CREATE TABLE `activity_participants`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `activity_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `joined_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE INDEX `unique_participant`(`activity_id`, `user_id`) USING BTREE,
  INDEX `user_id`(`user_id`) USING BTREE,
  CONSTRAINT `activity_participants_ibfk_1` FOREIGN KEY (`activity_id`) REFERENCES `activities` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `activity_participants_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 2 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = Dynamic;

-- ----------------------------
-- Table structure for activity_signups
-- ----------------------------
DROP TABLE IF EXISTS `activity_signups`;
CREATE TABLE `activity_signups`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `activity_id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `status` enum('signed_up','attended','cancelled') CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT 'signed_up',
  `signup_time` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE INDEX `unique_signup`(`activity_id`, `user_id`) USING BTREE,
  INDEX `user_id`(`user_id`) USING BTREE,
  CONSTRAINT `activity_signups_ibfk_1` FOREIGN KEY (`activity_id`) REFERENCES `activities` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `activity_signups_ibfk_2` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '活动报名表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Table structure for family_elderly_bindings
-- ----------------------------
DROP TABLE IF EXISTS `family_elderly_bindings`;
CREATE TABLE `family_elderly_bindings`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `family_id` int(11) NOT NULL,
  `elderly_id` int(11) NOT NULL,
  `nickname` varchar(50) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '备注名',
  `status` enum('pending','approved','rejected') CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT 'approved' COMMENT '绑定状态',
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE INDEX `unique_binding`(`family_id`, `elderly_id`) USING BTREE,
  INDEX `elderly_id`(`elderly_id`) USING BTREE,
  CONSTRAINT `family_elderly_bindings_ibfk_1` FOREIGN KEY (`family_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `family_elderly_bindings_ibfk_2` FOREIGN KEY (`elderly_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '家属与老人绑定关系表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Table structure for health_data
-- ----------------------------
DROP TABLE IF EXISTS `health_data`;
CREATE TABLE `health_data`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL COMMENT '用户ID',
  `blood_pressure_systolic` int(11) NULL DEFAULT NULL COMMENT '收缩压',
  `blood_pressure_diastolic` int(11) NULL DEFAULT NULL COMMENT '舒张压',
  `heart_rate` int(11) NULL DEFAULT NULL COMMENT '心率',
  `blood_sugar` float NULL DEFAULT NULL COMMENT '血糖',
  `measured_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP COMMENT '测量时间',
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `user_id`(`user_id`) USING BTREE,
  CONSTRAINT `health_data_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '健康数据表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Table structure for health_records
-- ----------------------------
DROP TABLE IF EXISTS `health_records`;
CREATE TABLE `health_records`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `systolic` int(11) NULL DEFAULT NULL COMMENT '收缩压',
  `diastolic` int(11) NULL DEFAULT NULL COMMENT '舒张压',
  `heart_rate` int(11) NULL DEFAULT NULL COMMENT '心率',
  `blood_sugar` decimal(5, 2) NULL DEFAULT NULL COMMENT '血糖',
  `temperature` decimal(4, 1) NULL DEFAULT NULL COMMENT '体温',
  `record_date` datetime(0) NULL,
  `remark` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `user_id`(`user_id`) USING BTREE,
  CONSTRAINT `health_records_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 7 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of health_records
-- ----------------------------
INSERT INTO `health_records` VALUES (1, 5, 120, 80, 75, 5.50, 36.5, '2026-03-06 23:42:25', '身体状况良好', '2026-03-06 23:42:25');
INSERT INTO `health_records` VALUES (2, 5, 125, 82, 78, 5.80, 36.6, '2026-03-05 23:42:25', '饭后一小时', '2026-03-06 23:42:25');
INSERT INTO `health_records` VALUES (3, 5, 118, 78, 72, 5.40, 36.4, '2026-03-04 23:42:25', '晨起测量', '2026-03-06 23:42:25');

-- ----------------------------
-- Table structure for notifications
-- ----------------------------
DROP TABLE IF EXISTS `notifications`;
CREATE TABLE `notifications`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL,
  `title` varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `content` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL,
  `is_read` tinyint(1) NULL DEFAULT 0,
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `user_id`(`user_id`) USING BTREE,
  CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 10 CHARACTER SET = utf8mb4 COLLATE = utf8mb4_unicode_ci ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of notifications
-- ----------------------------
INSERT INTO `notifications` VALUES (2, 6, '接单成功', '您已成功接单\"1\"，请准时前往服务地点。', 1, '2026-03-06 23:04:27');
INSERT INTO `notifications` VALUES (10, 6, '接单成功', '您已成功接单\"打扫\"，请准时前往服务地点。', 0, '2026-03-08 16:24:20');

-- ----------------------------
-- Table structure for orders
-- ----------------------------
DROP TABLE IF EXISTS `orders`;
CREATE TABLE `orders`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL COMMENT '用户ID',
  `product_id` int(11) NOT NULL COMMENT '商品ID',
  `points_cost` int(11) NOT NULL COMMENT '消耗积分',
  `status` enum('pending','shipped','completed','cancelled') CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT 'pending' COMMENT '订单状态',
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `user_id`(`user_id`) USING BTREE,
  INDEX `product_id`(`product_id`) USING BTREE,
  CONSTRAINT `orders_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `orders_ibfk_2` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 1 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '兑换订单表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of orders
-- ----------------------------
INSERT INTO `orders` VALUES (1, 6, 1, 500, 'pending', '2026-03-06 17:53:25');

-- ----------------------------
-- Table structure for points_log
-- ----------------------------
DROP TABLE IF EXISTS `points_log`;
CREATE TABLE `points_log`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `user_id` int(11) NOT NULL COMMENT '用户ID',
  `amount` int(11) NOT NULL COMMENT '变动积分(正数为增，负数为减)',
  `type` enum('task_reward','task_payment','mall_exchange','system_grant','donation') CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '变动类型',
  `description` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '描述',
  `related_id` int(11) NULL DEFAULT NULL COMMENT '关联ID(任务ID或订单ID)',
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `user_id`(`user_id`) USING BTREE,
  CONSTRAINT `points_log_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 9 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '积分流水表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of points_log
-- ----------------------------
INSERT INTO `points_log` VALUES (3, 5, -200, 'task_payment', '发布任务: 打扫卫生', 5, '2026-03-06 17:42:28');
INSERT INTO `points_log` VALUES (4, 6, 200, 'task_reward', '完成任务: 打扫卫生', 5, '2026-03-06 17:44:11');
INSERT INTO `points_log` VALUES (6, 6, -500, 'mall_exchange', '兑换商品: 大米 5kg', 1, '2026-03-06 17:53:25');
INSERT INTO `points_log` VALUES (7, 5, -200, 'task_payment', '发布任务: 1', 7, '2026-03-07 11:03:35');

-- ----------------------------
-- Table structure for products
-- ----------------------------
DROP TABLE IF EXISTS `products`;
CREATE TABLE `products`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `name` varchar(100) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '商品名称',
  `description` text CHARACTER SET utf8 COLLATE utf8_general_ci NULL COMMENT '商品描述',
  `image_url` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '商品图片',
  `price_points` int(11) NOT NULL COMMENT '兑换所需积分',
  `stock` int(11) NULL DEFAULT 0 COMMENT '库存',
  `category` enum('goods','service') CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '商品类型',
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 5 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '积分商城商品表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of products
-- ----------------------------
INSERT INTO `products` VALUES (1, '大米 5kg', '优质东北大米', NULL, 500, 99, 'goods', '2026-03-06 17:49:54');
INSERT INTO `products` VALUES (2, '食用油 1L', '健康食用油', NULL, 300, 50, 'goods', '2026-03-06 17:49:54');
INSERT INTO `products` VALUES (3, '家政服务券', '2小时家政服务', NULL, 800, 20, 'service', '2026-03-06 17:49:54');
INSERT INTO `products` VALUES (4, '超市购物卡', '50元超市购物卡', NULL, 5000, 10, 'goods', '2026-03-06 17:49:54');
INSERT INTO `products` VALUES (5, '健康体检套餐', '基础健康体检', NULL, 10000, 5, 'service', '2026-03-06 17:49:54');

-- ----------------------------
-- Table structure for tasks
-- ----------------------------
DROP TABLE IF EXISTS `tasks`;
CREATE TABLE `tasks`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `publisher_id` int(11) NOT NULL COMMENT '发布者ID',
  `title` varchar(100) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '任务标题',
  `description` text CHARACTER SET utf8 COLLATE utf8_general_ci NULL COMMENT '任务详情',
  `category` enum('cleaning','cooking','chatting','shopping','medical','tech_support','other') CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '任务类型',
  `points_reward` int(11) NOT NULL COMMENT '悬赏积分',
  `status` enum('pending','assigned','in_progress','completed','cancelled') CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT 'pending' COMMENT '任务状态',
  `location` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '服务地点',
  `scheduled_time` datetime(0) NOT NULL COMMENT '预约时间',
  `volunteer_id` int(11) NULL DEFAULT NULL COMMENT '接单志愿者ID',
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP(0),
  `completion_code` varchar(10) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '任务完成验证码',
  `beneficiary_id` int(11) NULL DEFAULT NULL COMMENT '受益人ID(代发布时使用)',
  PRIMARY KEY (`id`) USING BTREE,
  INDEX `publisher_id`(`publisher_id`) USING BTREE,
  INDEX `volunteer_id`(`volunteer_id`) USING BTREE,
  INDEX `beneficiary_id`(`beneficiary_id`) USING BTREE,
  CONSTRAINT `tasks_ibfk_1` FOREIGN KEY (`publisher_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `tasks_ibfk_2` FOREIGN KEY (`volunteer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `tasks_ibfk_3` FOREIGN KEY (`beneficiary_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE = InnoDB AUTO_INCREMENT = 9 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '互助任务表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of tasks
-- ----------------------------
INSERT INTO `tasks` VALUES (5, 5, '打扫卫生', '111', 'cleaning', 200, 'completed', '我家', '2026-03-07 17:42:00', 6, '2026-03-06 17:42:28', '2026-03-06 17:44:11', '713425', NULL);
INSERT INTO `tasks` VALUES (7, 5, '1', '0', 'cleaning', 200, 'pending', '0', '2026-03-08 13:03:24', NULL, '2026-03-07 11:03:35', '2026-03-07 11:03:35', '116689', NULL);

-- ----------------------------
-- Table structure for users
-- ----------------------------
DROP TABLE IF EXISTS `users`;
CREATE TABLE `users`  (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(50) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '用户名',
  `password` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '加密密码',
  `role` enum('elderly','volunteer','family','admin') CHARACTER SET utf8 COLLATE utf8_general_ci NOT NULL COMMENT '用户角色',
  `phone` varchar(20) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '手机号',
  `real_name` varchar(50) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '真实姓名',
  `id_card` varchar(20) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '身份证号',
  `avatar` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '头像URL',
  `points` int(11) NULL DEFAULT 0 COMMENT '时间币积分',
  `address` varchar(255) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '居住地址',
  `emergency_contact` varchar(50) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '紧急联系人姓名',
  `emergency_phone` varchar(20) CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL COMMENT '紧急联系人电话',
  `created_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp(0) NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP(0),
  `status` enum('pending','active','rejected') CHARACTER SET utf8 COLLATE utf8_general_ci NULL DEFAULT NULL,
  PRIMARY KEY (`id`) USING BTREE,
  UNIQUE INDEX `username`(`username`) USING BTREE,
  UNIQUE INDEX `phone`(`phone`) USING BTREE
) ENGINE = InnoDB AUTO_INCREMENT = 9 CHARACTER SET = utf8 COLLATE = utf8_general_ci COMMENT = '用户表' ROW_FORMAT = Dynamic;

-- ----------------------------
-- Records of users
-- ----------------------------
INSERT INTO `users` VALUES (5, '老李', '$2b$10$lYzU8fbu0k74fQTiarJTTebGvsP6FyjxYv/s/wcAvVn0p6i/NOVRK', 'elderly', '12345678910', NULL, NULL, NULL, 100, NULL, NULL, NULL, '2026-03-06 16:41:28', '2026-03-07 11:03:35', 'active');
INSERT INTO `users` VALUES (6, '小陈', '$2b$10$kOc42e.fjEy5JVIlm7aShu6nnQ6nzkr9eevazeOnFP.4u/pGKyGOi', 'volunteer', '12345698710', NULL, NULL, NULL, 200, NULL, NULL, NULL, '2026-03-06 16:47:00', '2026-03-06 17:53:25', 'active');
INSERT INTO `users` VALUES (8, 'admin', '$2b$10$V76GfTwAU5CeXHN8m9xxz.OflS27bH2Lc28PVHQJwhw1XqgvaLzJO', 'admin', '13800000000', '系统管理员', NULL, NULL, 0, NULL, NULL, NULL, '2026-03-08 18:28:56', '2026-03-08 18:28:56', 'active');
INSERT INTO `users` VALUES (10, 'kk', '$2b$10$lfWEkD/J7sv55MjymXIl7eyXyXopiVAV3L5BCrTtkappzr3SpH6NS', 'volunteer', '78945612330', NULL, NULL, NULL, 500, NULL, NULL, NULL, '2026-03-10 14:22:57', '2026-03-10 14:22:57', 'active');
INSERT INTO `users` VALUES (11, 'audit_vol_1', 'x', 'volunteer', '19900001111', '审核-志愿者', NULL, NULL, 0, NULL, NULL, NULL, '2026-03-10 14:26:22', '2026-03-10 14:26:22', 'active');
INSERT INTO `users` VALUES (12, 'audit_vol_2', 'x', 'volunteer', '19900002222', '审核-志愿者2', NULL, NULL, 0, NULL, NULL, NULL, '2026-03-10 14:29:31', '2026-03-10 14:30:12', 'active');
INSERT INTO `users` VALUES (13, 'll', '$2b$10$RodadQZVTOFHTiaTeRGbie6okw5Hw/HD0Nhs7X.GfaqPI8Mz0f032', 'volunteer', '74185296310', NULL, NULL, NULL, 500, NULL, NULL, NULL, '2026-03-10 14:34:02', '2026-03-10 14:41:41', 'active');
INSERT INTO `users` VALUES (14, 'pending_test', '$2b$10$S9jLexHb/yHe0dzGnk/2BOr1jc/NbHSsXIq.GVXA2sNkTeEUbzT/S', 'volunteer', '19900003333', NULL, NULL, NULL, 500, NULL, NULL, NULL, '2026-03-10 14:40:04', '2026-03-10 14:40:04', 'pending');

SET FOREIGN_KEY_CHECKS = 1;
