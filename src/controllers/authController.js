const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const { sendEmailOTP } = require('../services/emailService');
require('dotenv').config();

// Helper: Generate 6-digit OTP
const generateOTP = () => {
    return Math.floor(100000 + Math.random() * 900000).toString();
};

// Generate JWT
const generateToken = (id, role, tenant_id) => {
    return jwt.sign({ id, role, tenant_id }, process.env.JWT_SECRET, {
        expiresIn: '30d',
    });
};

// @desc    Public Self-Registration (Disabled — Admin-Provisioned University-Style Portal)
// @route   POST /api/auth/register
// @access  Disabled
const registerUser = async (req, res) => {
    return res.status(403).json({
        success: false,
        message: 'Self-registration is disabled. Please contact your Sunday School administrator to receive your Member ID and password.',
    });
};

// @desc    Login via Member ID (or legacy Email) + Password
// @route   POST /api/auth/login
// @access  Public
const loginUser = async (req, res) => {
    const { memberId, identifier, email, password, tenantName } = req.body;
    const loginId = (memberId || identifier || email || '').trim();

    if (!loginId || !password) {
        return res.status(400).json({ success: false, message: 'Please provide your Member ID and password.' });
    }

    try {
        // Find user by Member ID (primary) or legacy email (backward compatibility)
        const [userRows] = await pool.query(
            'SELECT * FROM users WHERE LOWER(member_id) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1',
            [loginId, loginId]
        );

        if (userRows.length === 0) {
            return res.status(401).json({ success: false, message: 'Invalid Member ID or password.' });
        }

        const user = userRows[0];

        if (!user.is_active) {
            return res.status(403).json({ success: false, message: 'Your account has been suspended. Please contact your administrator.' });
        }

        if (!user.password_hash) {
            return res.status(400).json({ success: false, message: 'Account password is not set. Please contact your administrator.' });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password_hash);
        if (!isPasswordValid) {
            return res.status(401).json({ success: false, message: 'Invalid Member ID or password.' });
        }

        // Fetch Tenant info
        const [tenant] = await pool.query('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);

        if (!tenant || tenant.length === 0) {
            return res.status(500).json({ success: false, message: 'Tenant not found for this user.' });
        }

        // Update last_login timestamp
        await pool.query('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]).catch(() => {});

        // Generate Token
        const token = generateToken(user.id, user.role, user.tenant_id);

        res.status(200).json({
            success: true,
            message: 'Login successful.',
            data: {
                token,
                tenant: tenant[0],
                user: {
                    id: user.id,
                    member_id: user.member_id,
                    email: user.email,
                    role: user.role
                }
            }
        });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ success: false, message: 'Server error during login.' });
    }
};

// @desc    Verify OTP and Complete Registration OR Login
// @route   POST /api/auth/verify-otp
// @access  Public
const verifyOTP = async (req, res) => {
    const { email, otp } = req.body;

    if (!email || !otp) {
        return res.status(400).json({ success: false, message: 'Email and OTP are required.' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        // 1. Check if this is a pending registration (new user)
        const [pendingRegs] = await connection.query(
            'SELECT * FROM pending_registrations WHERE email = ? AND otp_code = ?',
            [email, otp]
        );

        if (pendingRegs.length > 0) {
            const pending = pendingRegs[0];

            // Check OTP expiry
            if (new Date() > new Date(pending.otp_expires_at)) {
                await connection.rollback();
                return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new one.' });
            }

            // Parse registration data
            const regData = JSON.parse(pending.registration_data);

            // Create the user account
            const userId = uuidv4();
            await connection.query(
                'INSERT INTO users (id, tenant_id, email, phone_number, role, is_active) VALUES (?, ?, ?, ?, ?, ?)',
                [userId, regData.tenantId, regData.email, regData.phone, 'user', true]
            );

            // Create profile
            await connection.query(
                `INSERT INTO profiles (
                    user_id, full_name, phone_number, christian_name, 
                    confession_father_name, mother_name, gender, dob, 
                    academic_level, parent_name, parent_phone_number, spiritual_class
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    userId,
                    regData.fullName,
                    regData.phone,
                    regData.christianName,
                    regData.confessionFatherName,
                    regData.motherName,
                    regData.gender,
                    regData.dob,
                    regData.academicLevel,
                    regData.parentName,
                    regData.parentPhone,
                    regData.spiritualClass
                ]
            );

            // Save custom fields if any
            if (regData.customFields && typeof regData.customFields === 'object') {
                for (const fieldId in regData.customFields) {
                    const optionId = regData.customFields[fieldId];
                    if (optionId) {
                        await connection.query(
                            'INSERT INTO custom_field_values (user_id, field_id, option_id) VALUES (?, ?, ?)',
                            [userId, fieldId, optionId]
                        );
                    }
                }
            }

            // Delete the pending registration
            await connection.query('DELETE FROM pending_registrations WHERE id = ?', [pending.id]);

            await connection.commit();

            // Fetch tenant info
            const [tenant] = await connection.query('SELECT * FROM tenants WHERE id = ?', [regData.tenantId]);

            // Generate token
            const token = generateToken(userId, 'user', regData.tenantId);

            return res.status(201).json({
                success: true,
                message: 'Registration completed successfully!',
                data: {
                    token,
                    tenant: tenant[0],
                    user: {
                        id: userId,
                        email: regData.email,
                        role: 'user'
                    }
                }
            });
        }

        // 2. Check if this is an existing user (forgot password flow)
        const [users] = await connection.query('SELECT * FROM users WHERE email = ?', [email]);
        if (users.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'Invalid email or OTP.' });
        }

        const user = users[0];

        // Check OTP validity
        if (user.otp_code !== otp) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'Invalid OTP.' });
        }

        if (new Date() > new Date(user.otp_expires_at)) {
            await connection.rollback();
            return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new one.' });
        }

        // OTP Valid! (Note: We no longer clear it here so reset-password can use it)
        // await connection.query('UPDATE users SET otp_code = NULL, otp_expires_at = NULL WHERE id = ?', [user.id]);

        await connection.commit();

        // Fetch Tenant info for response
        const [tenant] = await connection.query('SELECT * FROM tenants WHERE id = ?', [user.tenant_id]);

        if (!tenant || tenant.length === 0) {
            return res.status(500).json({ success: false, message: 'Tenant not found for this user.' });
        }

        // Generate Token
        const token = generateToken(user.id, user.role, user.tenant_id);

        res.status(200).json({
            success: true,
            message: 'OTP verified successfully!',
            data: {
                token,
                tenant: tenant[0],
                user: {
                    id: user.id,
                    email: user.email,
                    role: user.role
                }
            }
        });

    } catch (error) {
        await connection.rollback();
        console.error('Verify OTP error:', error);
        res.status(500).json({ success: false, message: 'Server error during verification.' });
    } finally {
        connection.release();
    }
};

// @desc    Set Password after OTP Verification (Complete Registration)
// @route   POST /api/auth/set-password
// @access  Public (but requires valid OTP verification first)
const setPassword = async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({ success: false, message: 'Email and password are required.' });
    }

    if (password.length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    try {
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        if (users.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const user = users[0];

        // Hash password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // Update user with password
        await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashedPassword, user.id]);

        res.status(200).json({
            success: true,
            message: 'Password set successfully. You can now login.'
        });

    } catch (error) {
        console.error('Set Password error:', error);
        res.status(500).json({ success: false, message: 'Server error while setting password.' });
    }
};

// @desc    Forgot Password - Request OTP
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = async (req, res) => {
    const { email } = req.body;

    if (!email) {
        return res.status(400).json({ success: false, message: 'Email is required.' });
    }

    try {
        // First, check if user exists
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);

        if (users.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const user = users[0];

        // Generate OTP
        const otp = generateOTP();
        const otpExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 mins

        await pool.query('UPDATE users SET otp_code = ?, otp_expires_at = ? WHERE id = ?', [otp, otpExpires, user.id]);

        // Try to get personalization data (with fallbacks)
        let userName = 'User';
        let tenantName = 'Akilesiya';

        try {
            // Fetch profile name
            const [profiles] = await pool.query('SELECT full_name FROM profiles WHERE user_id = ?', [user.id]);
            if (profiles.length > 0 && profiles[0].full_name) {
                userName = profiles[0].full_name;
            }

            // Fetch tenant name
            if (user.tenant_id) {
                const [tenants] = await pool.query('SELECT name FROM tenants WHERE id = ?', [user.tenant_id]);
                if (tenants.length > 0 && tenants[0].name) {
                    tenantName = tenants[0].name;
                }
            }
        } catch (personalizationError) {
            console.warn('Could not fetch personalization data, using defaults:', personalizationError.message);
        }

        // Send OTP via Email with personalization
        console.log(`Sending forgot password OTP to ${email} (User: ${userName}, Tenant: ${tenantName})`);
        const emailSent = await sendEmailOTP(email, otp, userName, tenantName);

        if (!emailSent) {
            console.error('❌ Email sending failed for forgot password');
            return res.status(500).json({ success: false, message: 'Failed to send OTP email. Please check server configuration.' });
        }

        res.status(200).json({
            success: true,
            message: 'OTP sent to your email for password reset.',
            data: { email }
        });

    } catch (error) {
        console.error('❌ Forgot Password error:', error);
        res.status(500).json({ success: false, message: 'Server error during password reset request.' });
    }
};

// @desc    Reset Password after OTP Verification
// @route   POST /api/auth/reset-password
// @access  Public
const resetPassword = async (req, res) => {
    const { email, otp, newPassword } = req.body;

    if (!email || !otp || !newPassword) {
        return res.status(400).json({ success: false, message: 'Email, OTP, and new password are required.' });
    }

    if (newPassword.length < 6) {
        return res.status(400).json({ success: false, message: 'Password must be at least 6 characters.' });
    }

    try {
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        if (users.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const user = users[0];

        // Check OTP validity
        if (user.otp_code !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid OTP.' });
        }

        if (new Date() > new Date(user.otp_expires_at)) {
            return res.status(400).json({ success: false, message: 'OTP has expired. Please request a new one.' });
        }

        // Hash new password
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(newPassword, salt);

        // Update password and clear OTP
        await pool.query(
            'UPDATE users SET password_hash = ?, otp_code = NULL, otp_expires_at = NULL WHERE id = ?',
            [hashedPassword, user.id]
        );

        res.status(200).json({
            success: true,
            message: 'Password reset successfully. You can now login with your new password.'
        });

    } catch (error) {
        console.error('Reset Password error:', error);
        res.status(500).json({ success: false, message: 'Server error during password reset.' });
    }
};

// @desc    Resend OTP
// @route   POST /api/auth/resend-otp
// @access  Public
const resendOTP = async (req, res) => {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: 'Email required' });

    try {
        const [users] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
        if (users.length === 0) return res.status(404).json({ success: false, message: 'User not found' });

        const otp = generateOTP();
        const otpExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 mins

        await pool.query('UPDATE users SET otp_code = ?, otp_expires_at = ? WHERE id = ?', [otp, otpExpires, users[0].id]);
        const emailSent = await sendEmailOTP(email, otp);

        if (!emailSent) {
            return res.status(500).json({ success: false, message: 'Failed to resend OTP email.' });
        }

        res.status(200).json({ success: true, message: 'OTP Resent' });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Server Error' });
    }
};


// @desc    Get current user's profile
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT 
                u.id,
                u.member_id,
                u.email,
                u.phone_number,
                u.role,
                u.tenant_id,
                p.title_maereg,
                p.full_name,
                p.profile_image_url,
                p.christian_name,
                p.confession_father_name,
                p.confession_father_phone,
                p.confession_father_debir,
                p.mother_name,
                p.gender,
                p.nationality,
                p.membership_type,
                p.dob,
                p.academic_level,
                p.spiritual_education_level,
                p.abinet_education,
                p.sunday_school_start_year,
                p.tiwlid,
                p.residential_address,
                p.address_ketema,
                p.address_sefer,
                p.address_yebet_kutir,
                p.telegram_username,
                p.phone_number as profile_phone,
                p.phone_number_2,
                p.kifil,
                p.sub_department,
                p.service_assignment,
                p.desired_service_department,
                p.future_goal,
                p.talent,
                p.parent_name,
                p.parent_phone_number,
                p.emergency_contact_name,
                p.emergency_contact_phone,
                p.emergency_contact_relation,
                p.spiritual_class,
                (
                    SELECT CONCAT('{', GROUP_CONCAT(CONCAT('"', field_id, '":"', option_id, '"')), '}')
                    FROM custom_field_values 
                    WHERE user_id = u.id
                ) as custom_field_values
            FROM users u
            LEFT JOIN profiles p ON u.id = p.user_id
            WHERE u.id = ?
        `, [req.user.id]);

        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        let userProfile = rows[0];

        // Fetch human-readable custom fields (LEFT JOIN to show all tenant fields even if empty)
        try {
            const [customFieldsRows] = await pool.query(`
                SELECT 
                    cf.name as field_name, 
                    cfo.option_value as field_value,
                    cf.profile_tab
                FROM custom_fields cf
                LEFT JOIN custom_field_values cfv ON cf.id = cfv.field_id AND cfv.user_id = ?
                LEFT JOIN custom_field_options cfo ON cfv.option_id = cfo.id
                WHERE cf.tenant_id = ?
            `, [req.user.id, req.user.tenant_id]);

            userProfile.custom_fields_detail = customFieldsRows;

            // Raw IDs for compatibility
            const [customValues] = await pool.query('SELECT field_id, option_id FROM custom_field_values WHERE user_id = ?', [req.user.id]);
            userProfile.custom_field_values = customValues;

        } catch (err) {
            console.error("DEBUG: Error fetching custom fields:", err);
            userProfile.custom_fields_detail = [];
            userProfile.custom_field_values = [];
        }

        // Keep the raw ID map for compatibility if needed, or just rely on detail
        if (userProfile.custom_field_values) {
            try {
                userProfile.custom_field_values = JSON.parse(userProfile.custom_field_values);
            } catch (e) {
                userProfile.custom_field_values = {};
            }
        } else {
            userProfile.custom_field_values = {};
        }

        // Fetch Allowed Screens (Role + User specific)
        try {
            const [rolePerms] = await pool.query(`
                SELECT s.screen_key 
                FROM role_screen_permissions rsp
                JOIN screens s ON rsp.screen_id = s.id
                WHERE rsp.role_name = ?
            `, [userProfile.role]);

            const [userPerms] = await pool.query(`
                SELECT s.screen_key 
                FROM user_screen_permissions usp
                JOIN screens s ON usp.screen_id = s.id
                WHERE usp.user_id = ?
            `, [userProfile.id]);

            const allowedScreens = new Set([
                ...rolePerms.map(r => r.screen_key),
                ...userPerms.map(r => r.screen_key)
            ]);

            userProfile.allowed_screens = Array.from(allowedScreens);
        } catch (e) {
            console.error("Error fetching permissions:", e);
            userProfile.allowed_screens = [];
        }

        res.status(200).json({ success: true, data: userProfile });

    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error while fetching user profile.' });
    }
};

// @desc    Change own password (Authenticated Member)
// @route   PUT /api/auth/change-password
// @access  Private
const changePassword = async (req, res) => {
    const { currentPassword, newPassword } = req.body || {};

    if (!currentPassword || !newPassword) {
        return res.status(400).json({
            success: false,
            message: 'Please provide both your current password and new password.',
        });
    }

    if (newPassword.length < 6) {
        return res.status(400).json({
            success: false,
            message: 'New password must be at least 6 characters long.',
        });
    }

    try {
        const [rows] = await pool.query(
            'SELECT id, password_hash FROM users WHERE id = ? LIMIT 1',
            [req.user.id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const isMatch = await bcrypt.compare(currentPassword, rows[0].password_hash || '');
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Current password is incorrect.',
            });
        }

        const salt = await bcrypt.genSalt(10);
        const hashed = await bcrypt.hash(newPassword, salt);
        await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashed, req.user.id]);

        return res.status(200).json({
            success: true,
            message: 'Password updated successfully.',
        });
    } catch (error) {
        console.error('Change Password error:', error);
        return res.status(500).json({
            success: false,
            message: 'Server error while changing password.',
        });
    }
};

module.exports = {
    registerUser,
    loginUser,
    verifyOTP,
    setPassword,
    forgotPassword,
    resetPassword,
    resendOTP,
    getMe,
    changePassword,
};