const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { getJwtSecret } = require('../../../shared/jwt-secret');
const router = require('./family');

const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.sendStatus(401);

    let jwtSecret;
    try {
        jwtSecret = getJwtSecret();
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: '服务器配置错误' });
    }

    jwt.verify(token, jwtSecret, (err, user) => {
        if (err) return res.sendStatus(403);
        req.user = user;
        next();
    });
};

// 
router.get('/',authenticateToken,async(req, res)=>{
	const userId = req.user.user.id;
	try{
		const connection = await pool.getConnection();
		const [rows] = await connection.query(
			`
				SELECT phone
				FROM users
				WHERE id = ?
			`,
			[userId]
		)
		if(rows.length<0){
			res.status(400).json({
				message:'用户未绑定手机号'
			})
		}
		
	}catch(e){
		
	}
})
