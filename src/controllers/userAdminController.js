const pool = require('../config/db');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

/**
 * Computes approximate Ethiopian Calendar year for Member ID generation.
 */
const getCurrentEthiopianYear = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    // Ethiopian New Year starts Sept 11 (or 12 in leap years)
    return (month > 9 || (month === 9 && day >= 11)) ? year - 7 : year - 8;
};

/**
 * Resolves the Member ID prefix for a specific Sunday School (tenant).
 * - Amde Haymanot uses 'AMDE'
 * - Other schools use their configured tenants.id_prefix (or auto-derived initials)
 */
const resolveTenantPrefix = async (connection, tenantId) => {
    const [tenantRows] = await connection.query(
        'SELECT name, id_prefix FROM tenants WHERE id = ? LIMIT 1',
        [tenantId]
    );
    if (tenantRows.length === 0) return 'MBR';

    const { name, id_prefix } = tenantRows[0];
    if (id_prefix && id_prefix.trim()) {
        return id_prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'MBR';
    }

    const lowerName = (name || '').toLowerCase();
    if (lowerName.includes('amde') || (name || '').includes('ዓምደ')) {
        return 'AMDE';
    }

    const latinLetters = (name || '').replace(/[^a-zA-Z]/g, '').toUpperCase();
    if (latinLetters.length >= 3) {
        return latinLetters.slice(0, 4);
    }
    return 'MBR';
};

/**
 * Strictly auto-generates a unique university-style Member ID per tenant:
 * <TENANT_PREFIX>/<4-DIGIT-SEQ>/<2-DIGIT-ETH-YEAR> (e.g. AMDE/0001/19)
 */
const generateMemberId = async (connection, tenantId) => {
    const prefix = await resolveTenantPrefix(connection, tenantId);
    const ethYearFull = getCurrentEthiopianYear();
    const ethYearShort = String(ethYearFull).slice(-2);
    const pattern = `${prefix}/%/${ethYearShort}`;

    const [rows] = await connection.query(
        'SELECT member_id FROM users WHERE tenant_id = ? AND member_id LIKE ? ORDER BY member_id DESC LIMIT 1',
        [tenantId, pattern]
    );

    let nextSeq = 1;
    if (rows.length > 0 && rows[0].member_id) {
        const parts = rows[0].member_id.split('/');
        if (parts.length === 3) {
            const lastNum = parseInt(parts[1], 10);
            if (!isNaN(lastNum)) {
                nextSeq = lastNum + 1;
            }
        }
    }

    return `${prefix}/${String(nextSeq).padStart(4, '0')}/${ethYearShort}`;
};

/**
 * Generates a readable 8-character temporary password (e.g. Akl#4829)
 */
const generateInitialPassword = () => {
    const digits = crypto.randomInt(1000, 9999);
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const c1 = chars[crypto.randomInt(0, chars.length)];
    const c2 = chars[crypto.randomInt(0, chars.length)].toLowerCase();
    return `Akl${c1}${c2}${digits}`;
};
const logAudit = async (connection, { tenant_id, admin_user_id, affected_user_id, action_type, action_description, previous_value, new_value }) => {
    const sql = `
        INSERT INTO audit_logs 
            (tenant_id, admin_user_id, affected_user_id, action_type, action_description, previous_value, new_value) 
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    await connection.query(sql, [tenant_id, admin_user_id, affected_user_id, action_type, action_description, previous_value, new_value]);
};


const updateUserRoles = async (req, res) => {
    const { userId } = req.params;
    const { shouldBeAdmin, role: roleToToggle } = req.body;

    if (typeof shouldBeAdmin !== 'boolean' || !roleToToggle) {
        return res.status(400).json({ success: false, message: 'Invalid payload.' });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const [users] = await connection.query('SELECT role FROM users WHERE id = ?', [userId]);

        if (users.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const currentRoleString = users[0].role || 'user';
        let roles = currentRoleString.split(',').map(r => r.trim()).filter(r => r);
        const hasRole = roles.includes(roleToToggle);

        if (shouldBeAdmin && !hasRole) {
            roles.push(roleToToggle);
        } else if (!shouldBeAdmin && hasRole) {
            roles = roles.filter(r => r !== roleToToggle);
        }

        const newRoleString = [...new Set(roles)].join(',') || 'user';

        if (newRoleString !== currentRoleString) {
            await connection.query('UPDATE users SET role = ? WHERE id = ?', [newRoleString, userId]);

            // ======================== THE FIX IS HERE ========================
            // We now log descriptive names instead of true/false.
            const previousValue = hasRole ? roleToToggle : 'user';
            const newValue = shouldBeAdmin ? roleToToggle : 'user';

            await logAudit(connection, {
                tenant_id: req.user.tenant_id,
                admin_user_id: req.user.id,
                affected_user_id: userId,
                action_type: 'ROLE_CHANGE',
                action_description: `Role permissions updated`,
                previous_value: previousValue,
                new_value: newValue
            });
            // ===============================================================
        }

        await connection.commit();
        res.status(200).json({ success: true, message: 'User roles updated successfully.' });

    } catch (error) {
        await connection.rollback();
        console.error("Error updating user roles:", error);
        res.status(500).json({ success: false, message: 'Server error.' });
    } finally {
        connection.release();
    }
};



const getUserDetailsForAdmin = async (req, res) => {
    try {
        const { userId } = req.params;
        const [[details]] = await pool.query(`
            SELECT u.id, u.member_id, u.email, u.role, u.is_active, p.* 
            FROM users u 
            JOIN profiles p ON u.id = p.user_id 
            WHERE u.id = ?`, [userId]);

        if (!details) {
            return res.status(404).json({ success: false, message: "User not found." });
        }

        const [customValues] = await pool.query('SELECT field_id, option_id, value_text FROM custom_field_values WHERE user_id = ?', [userId]);
        // Normalize for frontend
        details.custom_field_values = customValues.map(cv => ({
            field_id: cv.field_id,
            option_id: cv.option_id, // keep for backward compat
            value: cv.option_id || cv.value_text
        }));

        res.status(200).json({ success: true, data: details });
    } catch (error) {
        console.error("Error in getUserDetailsForAdmin:", error);
        res.status(500).json({ success: false, message: 'Server error fetching user details.' });
    }
};

const verifyUser = async (req, res) => {
    try {
        const { userId } = req.params;
        const [result] = await pool.query('UPDATE users SET is_verified = TRUE WHERE id = ?', [userId]);
        if (result.affectedRows === 0) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }
        res.status(200).json({ success: true, message: 'User verified successfully.' });
    } catch (error) {
        console.error("Error in verifyUser:", error);
        res.status(500).json({ success: false, message: 'Server error verifying user.' });
    }
};

const updateUserByAdmin = async (req, res) => {
    const { userId } = req.params;
    const updates = req.body;
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const userUpdates = {};
        if (updates.is_active !== undefined) {
            userUpdates.is_active = updates.is_active;
        }

        const profileUpdates = {};
        // ======================= THE FIX IS HERE =======================
        // This line ensures that if 'service_status' is sent from the frontend,
        // it gets added to the list of things to update in the 'profiles' table.
        // ===============================================================
        if (updates.service_status !== undefined) {
            profileUpdates.service_status = updates.service_status;
        }

        if (Object.keys(userUpdates).length > 0) {
            await connection.query('UPDATE users SET ? WHERE id = ?', [userUpdates, userId]);
        }
        if (Object.keys(profileUpdates).length > 0) {
            await connection.query('UPDATE profiles SET ? WHERE user_id = ?', [profileUpdates, userId]);
        }

        if (updates.custom_field_values && typeof updates.custom_field_values === 'object') {
            await connection.query('DELETE FROM custom_field_values WHERE user_id = ?', [userId]);

            const [allOptions] = await connection.query('SELECT id FROM custom_field_options');
            const validOptionIds = new Set(allOptions.map(o => o.id.toString()));

            for (const field_id in updates.custom_field_values) {
                const rawValue = updates.custom_field_values[field_id];
                if (rawValue === null || rawValue === undefined || rawValue === 'null') continue;

                const stringValue = rawValue.toString();
                let option_id = null;
                let value_text = null;

                if (validOptionIds.has(stringValue)) {
                    option_id = stringValue;
                } else {
                    value_text = stringValue;
                }

                await connection.query(`INSERT INTO custom_field_values (user_id, field_id, option_id, value_text) VALUES (?, ?, ?, ?)`, [userId, field_id, option_id, value_text]);
            }
        }

        await connection.commit();
        res.status(200).json({ success: true, message: 'User updated successfully.' });
    } catch (error) {
        await connection.rollback();
        console.error("Error in updateUserByAdmin:", error);
        res.status(500).json({ success: false, message: 'Server error during update.' });
    } finally {
        connection.release();
    }
};
// ===================================
// SERVICE SECTOR & UNIT CONTROLLERS
// ===================================
const createServiceSector = async (req, res) => {
    try {
        const { name } = req.body;
        const tenant_id = req.user.tenant_id;
        const [result] = await pool.query('INSERT INTO service_sectors (tenant_id, name) VALUES (?, ?)', [tenant_id, name]);
        res.status(201).json({ success: true, message: 'Service Sector created.', data: { id: result.insertId, name } });
    } catch (error) {
        console.error('Create Sector Error:', error);
        res.status(500).json({ success: false, message: 'Server error creating sector.' });
    }
};

const getServiceSectors = async (req, res) => {
    try {
        const tenant_id = req.user.tenant_id;
        const [sectors] = await pool.query('SELECT * FROM service_sectors WHERE tenant_id = ? ORDER BY name ASC', [tenant_id]);
        res.status(200).json({ success: true, data: sectors });
    } catch (error) {
        console.error('Get Sectors Error:', error);
        res.status(500).json({ success: false, message: 'Server error fetching sectors.' });
    }
};

const deleteServiceSector = async (req, res) => {
    try {
        const { sectorId } = req.params;
        await pool.query('DELETE FROM service_sectors WHERE id = ? AND tenant_id = ?', [sectorId, req.user.tenant_id]);
        res.status(200).json({ success: true, message: 'Service sector deleted.' });
    } catch (error) {
        console.error('Delete Sector Error:', error);
        res.status(500).json({ success: false, message: 'Server error deleting sector.' });
    }
};

const createServiceUnit = async (req, res) => {
    try {
        const { sector_id, name } = req.body;
        const [result] = await pool.query('INSERT INTO service_units (sector_id, name) VALUES (?, ?)', [sector_id, name]);
        res.status(201).json({ success: true, message: 'Service Unit created.', data: { id: result.insertId, name } });
    } catch (error) {
        console.error('Create Unit Error:', error);
        res.status(500).json({ success: false, message: 'Server error creating unit.' });
    }
};

const getServiceUnitsForSector = async (req, res) => {
    try {
        const { sectorId } = req.params;
        const [units] = await pool.query('SELECT id, name FROM service_units WHERE sector_id = ? ORDER BY name ASC', [sectorId]);
        res.status(200).json({ success: true, data: units });
    } catch (error) {
        console.error('Get Units Error:', error);
        res.status(500).json({ success: false, message: 'Server error fetching units.' });
    }
};

const deleteServiceUnit = async (req, res) => {
    try {
        await pool.query('DELETE FROM service_units WHERE id = ?', [req.params.unitId]);
        res.status(200).json({ success: true, message: 'Service unit deleted.' });
    } catch (error) {
        console.error('Delete Unit Error:', error);
        res.status(500).json({ success: false, message: 'Server error deleting unit.' });
    }
};

// ===================================
// PROFILE VISIBILITY CONTROLLERS
// ===================================
const getProfileSettings = async (req, res) => {
    try {
        const tenant_id = req.user.tenant_id;
        const [settings] = await pool.query('SELECT widget_key, is_visible FROM tenant_profile_settings WHERE tenant_id = ?', [tenant_id]);
        const settingsMap = settings.reduce((acc, setting) => {
            acc[setting.widget_key] = !!setting.is_visible;
            return acc;
        }, {});
        res.status(200).json({ success: true, data: settingsMap });
    } catch (error) {
        console.error('Get Profile Settings Error:', error);
        res.status(500).json({ success: false, message: 'Server error fetching settings.' });
    }
};

const updateProfileSettings = async (req, res) => {
    const connection = await pool.getConnection();
    try {
        const tenant_id = req.user.tenant_id;
        const settings = req.body;

        await connection.beginTransaction();
        for (const widget_key in settings) {
            const is_visible = settings[widget_key];
            await connection.query(
                `INSERT INTO tenant_profile_settings (tenant_id, widget_key, is_visible) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE is_visible = ?`,
                [tenant_id, widget_key, is_visible, is_visible]
            );
        }
        await connection.commit();
        res.status(200).json({ success: true, message: 'Profile settings updated.' });
    } catch (error) {
        await connection.rollback();
        console.error('Update Profile Settings Error:', error);
        res.status(500).json({ success: false, message: 'Server error updating settings.' });
    } finally {
        connection.release();
    }
};

// ===================================
// CHANGE LOG CONTROLLERS
// ===================================
const getUsersWithUnreviewedChanges = async (req, res) => {
    try {
        const [users] = await pool.query(`
            SELECT u.id, p.full_name, COUNT(cl.id) as unreviewed_changes 
            FROM change_logs cl 
            JOIN users u ON cl.user_id = u.id 
            JOIN profiles p ON u.id = p.user_id 
            WHERE cl.is_reviewed = FALSE 
            GROUP BY u.id, p.full_name 
            ORDER BY MAX(cl.created_at) DESC`);
        res.status(200).json({ success: true, data: users });
    } catch (error) {
        console.error("Error in getUsersWithUnreviewedChanges:", error);
        res.status(500).json({ success: false, message: 'Server error fetching log summary.' });
    }
};

const getChangeLogForUser = async (req, res) => {
    try {
        const { userId } = req.params;
        const [logs] = await pool.query('SELECT * FROM change_logs WHERE user_id = ? ORDER BY created_at DESC', [userId]);
        res.status(200).json({ success: true, data: logs });
    } catch (error) {
        console.error("Error in getChangeLogForUser:", error);
        res.status(500).json({ success: false, message: 'Server error fetching user log.' });
    }
};

const markLogsAsReviewed = async (req, res) => {
    try {
        const { userId } = req.params;
        await pool.query('UPDATE change_logs SET is_reviewed = TRUE WHERE user_id = ?', [userId]);
        res.status(200).json({ success: true, message: 'Logs marked as reviewed.' });
    } catch (error) {
        console.error("Error in markLogsAsReviewed:", error);
        res.status(500).json({ success: false, message: 'Server error updating logs.' });
    }
};
// ADD THIS ENTIRE FUNCTION
// ADD THIS ENTIRE FUNCTION to src/controllers/userAdminController.js
// ADD THIS ENTIRE FUNCTION to src/controllers/userAdminController.js

const getAllUsers = async (req, res) => {
    const tenantId = req.user.tenant_id;
    try {
        const [users] = await pool.query(`
            SELECT u.id, u.member_id, p.full_name, u.email, u.role, u.is_verified, p.phone_number, p.kifil
            FROM users u
            JOIN profiles p ON u.id = p.user_id
            WHERE u.tenant_id = ?
            ORDER BY p.full_name;
        `, [tenantId]);
        res.status(200).json({ success: true, data: users });
    } catch (error) {
        console.error("Error fetching all users for admin:", error);
        res.status(500).json({ success: false, message: 'Server error fetching users.' });
    }
};

/**
 * @desc    Admin-provisioned Member Account Creation (University-Style)
 * @route   POST /api/user-admin/users
 * @access  Private (superior_admin)
 */
const createUserByAdmin = async (req, res) => {
    const tenantId = req.user.tenant_id;
    const {
        title_maereg,
        full_name,
        gender,
        nationality,
        membership_type,
        dob,
        christian_name,
        phone_number,
        phone_number_2,
        residential_address,
        address_ketema,
        address_sefer,
        address_yebet_kutir,
        telegram_username,
        tiwlid,
        confession_father_name,
        confession_father_phone,
        confession_father_debir,
        academic_level,
        spiritual_education_level,
        abinet_education,
        sunday_school_start_year,
        kifil,
        sub_department,
        service_assignment,
        desired_service_department,
        future_goal,
        talent,
        emergency_contact_name,
        emergency_contact_phone,
        emergency_contact_relation,
        email,
        role,
        password,
    } = req.body;

    if (!full_name || !full_name.trim()) {
        return res.status(400).json({
            success: false,
            message: 'Full name (ስም እስከ አያት) is required.',
        });
    }

    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();

        const userId = uuidv4();
        const memberId = await generateMemberId(connection, tenantId);
        const initialPassword = (password && password.trim().length >= 6)
            ? password.trim()
            : generateInitialPassword();

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(initialPassword, salt);
        const assignedRole = role || 'user';
        const safeDob = (dob && dob.toString().trim().length > 0) ? dob : null;

        await connection.query(
            `INSERT INTO users (id, member_id, tenant_id, email, phone_number, password_hash, role, is_verified, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)`,
            [
                userId,
                memberId,
                tenantId,
                email && email.trim() ? email.trim() : null,
                phone_number && phone_number.trim() ? phone_number.trim() : null,
                passwordHash,
                assignedRole,
            ]
        );

        const composedAddress = residential_address && residential_address.trim()
            ? residential_address.trim()
            : [address_ketema, address_sefer, address_yebet_kutir]
                .map(v => (v || '').toString().trim())
                .filter(Boolean)
                .join(' / ') || null;

        await connection.query(
            `INSERT INTO profiles (
                user_id, title_maereg, full_name, gender, nationality, membership_type,
                dob, christian_name, phone_number, phone_number_2,
                residential_address, address_ketema, address_sefer, address_yebet_kutir,
                telegram_username, tiwlid,
                confession_father_name, confession_father_phone, confession_father_debir,
                academic_level, spiritual_education_level, abinet_education, sunday_school_start_year,
                kifil, sub_department, service_assignment, desired_service_department,
                future_goal, talent,
                parent_name, parent_phone_number,
                emergency_contact_name, emergency_contact_phone, emergency_contact_relation
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                userId,
                title_maereg || null,
                full_name.trim(),
                gender || null,
                nationality || null,
                membership_type || null,
                safeDob,
                christian_name || null,
                phone_number || null,
                phone_number_2 || null,
                composedAddress,
                address_ketema || null,
                address_sefer || null,
                address_yebet_kutir || null,
                telegram_username || null,
                tiwlid || null,
                confession_father_name || null,
                confession_father_phone || null,
                confession_father_debir || null,
                academic_level || null,
                spiritual_education_level || null,
                abinet_education || null,
                sunday_school_start_year || null,
                kifil || service_assignment || null,
                sub_department || null,
                service_assignment || kifil || null,
                desired_service_department || null,
                future_goal || null,
                talent || null,
                emergency_contact_name || null,
                emergency_contact_phone || null,
                emergency_contact_name || null,
                emergency_contact_phone || null,
                emergency_contact_relation || null,
            ]
        );

        await logAudit(connection, {
            tenant_id: tenantId,
            admin_user_id: req.user.id,
            affected_user_id: userId,
            action_type: 'MEMBER_CREATED',
            action_description: `Created member account ${memberId} (${full_name.trim()})`,
            previous_value: null,
            new_value: memberId,
        });

        await connection.commit();

        res.status(201).json({
            success: true,
            message: 'Member account created successfully.',
            data: {
                id: userId,
                member_id: memberId,
                initial_password: initialPassword,
                full_name: full_name.trim(),
                role: assignedRole,
            },
        });
    } catch (error) {
        await connection.rollback();
        console.error('Error in createUserByAdmin:', error);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'A user with this email or phone number already exists.',
            });
        }
        res.status(500).json({
            success: false,
            message: 'Server error while creating member account.',
        });
    } finally {
        connection.release();
    }
};

/**
 * @desc    Admin resets a member's password and returns the new temporary password
 * @route   PUT /api/user-admin/users/:userId/reset-password
 * @access  Private (superior_admin)
 */
const resetUserPasswordByAdmin = async (req, res) => {
    const { userId } = req.params;
    const { password } = req.body || {};

    try {
        const [users] = await pool.query(
            'SELECT id, member_id FROM users WHERE id = ? AND tenant_id = ?',
            [userId, req.user.tenant_id]
        );

        if (users.length === 0) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const newPassword = (password && password.trim().length >= 6)
            ? password.trim()
            : generateInitialPassword();
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(newPassword, salt);

        await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);

        res.status(200).json({
            success: true,
            message: 'Password reset successfully.',
            data: {
                member_id: users[0].member_id,
                temporary_password: newPassword,
            },
        });
    } catch (error) {
        console.error('Error in resetUserPasswordByAdmin:', error);
        res.status(500).json({ success: false, message: 'Server error resetting password.' });
    }
};



// ===================================
// MODULE EXPORTS - THIS IS THE FIX
// ===================================
module.exports = {
    // User Management
    getAllUsers,
    createUserByAdmin,
    resetUserPasswordByAdmin,
    getUserDetailsForAdmin,
    verifyUser,
    updateUserByAdmin,
    updateUserRoles,

    // Service Group Management (These were missing before)
    createServiceSector,
    getServiceSectors,
    deleteServiceSector,
    createServiceUnit,
    getServiceUnitsForSector,
    deleteServiceUnit,

    // Profile Visibility
    getProfileSettings,
    updateProfileSettings,

    // Change Logs
    getUsersWithUnreviewedChanges,
    getChangeLogForUser,
    markLogsAsReviewed
};