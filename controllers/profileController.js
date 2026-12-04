// controllers/profileController.js

const pool = require('../config/db');
const path = require('path');

/**
 * Helper function to compare old and new data and log every change.
 * This version is corrected to match the final database schema.
 */
const logChanges = async (connection, userId, oldProfile, newProfileData) => {
    const fieldsToLog = [
        'title_maereg', 'full_name', 'christian_name', 'confession_father_name',
        'confession_father_phone', 'confession_father_debir', 'mother_name',
        'gender', 'nationality', 'membership_type', 'age', 'academic_level',
        'spiritual_education_level', 'abinet_education', 'sunday_school_start_year',
        'tiwlid', 'phone_number', 'phone_number_2', 'residential_address',
        'address_ketema', 'address_sefer', 'address_yebet_kutir',
        'telegram_username', 'dob', 'parent_name', 'parent_phone_number',
        'emergency_contact_name', 'emergency_contact_phone', 'emergency_contact_relation',
        'kifil', 'sub_department', 'desired_service_department', 'future_goal', 'talent'
    ];
    for (const field of fieldsToLog) {
        const oldValue = oldProfile[field] ? oldProfile[field].toString() : '';
        const newValue = newProfileData[field] ? newProfileData[field].toString() : '';
        if (oldValue !== newValue) {
            await connection.query('INSERT INTO change_logs (user_id, changed_by_user_id, field_name, old_value, new_value) VALUES (?, ?, ?, ?, ?)', [userId, userId, field, oldValue, newValue]);
        }
    }

    if (newProfileData.custom_field_values && typeof newProfileData.custom_field_values === 'object') {
        const [oldCustomValuesRaw] = await connection.query('SELECT cf.name, cfo.option_value FROM custom_field_values cfv JOIN custom_fields cf ON cfv.field_id = cf.id JOIN custom_field_options cfo ON cfv.option_id = cfo.id WHERE cfv.user_id = ?', [userId]);
        const oldCustomValues = oldCustomValuesRaw.reduce((acc, row) => { acc[row.name] = row.option_value; return acc; }, {});
        const [allCustomFields] = await connection.query('SELECT cf.id, cf.name, cfo.id as option_id, cfo.option_value FROM custom_fields cf JOIN custom_field_options cfo ON cf.id = cfo.field_id');

        for (const field_id in newProfileData.custom_field_values) {
            const newOptionId = newProfileData.custom_field_values[field_id];
            const fieldInfo = allCustomFields.find(f => f.id.toString() === field_id);
            if (!fieldInfo) continue;

            const oldValue = oldCustomValues[fieldInfo.name] || '';
            const newOption = allCustomFields.find(o => o.option_id.toString() === newOptionId);
            const newValue = newOption ? newOption.option_value : '';

            if (oldValue !== newValue) {
                await connection.query('INSERT INTO change_logs (user_id, changed_by_user_id, field_name, old_value, new_value) VALUES (?, ?, ?, ?, ?)', [userId, userId, `Custom: ${fieldInfo.name}`, oldValue, newValue]);
            }
        }
    }
};

const getMyProfile = async (req, res) => {
    try {
        const userId = req.user.id;
        console.log(`[getMyProfile] Fetching profile for user ID: ${userId}`);

        const [[profile]] = await pool.query(`SELECT p.*, u.member_id, u.email, u.role, u.tenant_id FROM profiles p JOIN users u ON p.user_id = u.id WHERE p.user_id = ?`, [userId]);
        if (!profile) return res.status(404).json({ success: false, message: 'Profile not found.' });

        const [[enrollment]] = await pool.query(`SELECT spiritual_class FROM batch_enrollments WHERE user_id = ? AND is_active = 1 LIMIT 1`, [userId]);
        profile.spiritual_class = enrollment ? enrollment.spiritual_class : profile.spiritual_class;

        // Fetch human-readable custom fields (LEFT JOIN to show all tenant fields even if empty)
        // Fetch human-readable custom fields AND raw IDs
        try {
            // 1. Readable Details (for Settings Screen & Profile Screen)
            const [customFieldsRows] = await pool.query(`
                SELECT 
                    cf.name as field_name, 
                    COALESCE(cfo.option_value, cfv.value_text) as field_value,
                    cf.profile_tab
                FROM custom_fields cf
                LEFT JOIN custom_field_values cfv ON cf.id = cfv.field_id AND cfv.user_id = ?
                LEFT JOIN custom_field_options cfo ON cfv.option_id = cfo.id
                WHERE cf.tenant_id = ?
            `, [userId, profile.tenant_id]);

            profile.custom_fields_detail = customFieldsRows;

            // 2. Raw IDs (for Profile Screen logic)
            const [customValues] = await pool.query('SELECT field_id, option_id, value_text FROM custom_field_values WHERE user_id = ?', [userId]);
            // Merge option_id and value_text for the frontend
            profile.custom_field_values = customValues.map(cv => ({
                field_id: cv.field_id,
                value: cv.option_id || cv.value_text
            }));

            console.log(`[getMyProfile] Fetched ${customFieldsRows.length} details and ${customValues.length} raw values.`);
        } catch (err) {
            console.error("[getMyProfile] Error fetching custom fields:", err);
            profile.custom_fields_detail = [];
            profile.custom_field_values = [];
        }

        console.log(`[getMyProfile] SUCCESS: Sending profile data for user ${userId}.`);

        res.status(200).json({ success: true, data: profile });
    } catch (error) {
        console.error("[getMyProfile] FATAL ERROR:", error);
        res.status(500).json({ success: false, message: "Server error getting profile." });
    }
};

const updateMyProfile = async (req, res) => {
    const connection = await pool.getConnection();
    try {
        const userId = req.user.id;
        const newProfileData = req.body;

        await connection.beginTransaction();
        const [[oldProfile]] = await connection.query('SELECT * FROM profiles WHERE user_id = ?', [userId]);
        if (!oldProfile) { await connection.rollback(); return res.status(404).json({ success: false, message: 'Profile not found.' }); }

        // --- THIS IS THE CRITICAL FIX: The logChanges function is now active ---
        await logChanges(connection, userId, oldProfile, newProfileData);

        const safeAge = (newProfileData.age != null && newProfileData.age !== '' && !isNaN(newProfileData.age)) ? parseInt(newProfileData.age) : null;
        const safeDob = (newProfileData.dob && newProfileData.dob.length > 0) ? newProfileData.dob : null;
        const nextKetema = newProfileData.address_ketema ?? oldProfile.address_ketema;
        const nextSefer = newProfileData.address_sefer ?? oldProfile.address_sefer;
        const nextHouseNo = newProfileData.address_yebet_kutir ?? oldProfile.address_yebet_kutir;
        const composedAddress = newProfileData.residential_address ??
            ([nextKetema, nextSefer, nextHouseNo].filter(Boolean).join(' / ') || oldProfile.residential_address);

        await connection.query(
            `UPDATE profiles SET
                title_maereg=?, full_name=?, christian_name=?, confession_father_name=?,
                confession_father_phone=?, confession_father_debir=?, mother_name=?,
                gender=?, nationality=?, membership_type=?, age=?, academic_level=?,
                spiritual_education_level=?, abinet_education=?, sunday_school_start_year=?,
                tiwlid=?, phone_number=?, phone_number_2=?,
                residential_address=?, address_ketema=?, address_sefer=?, address_yebet_kutir=?,
                telegram_username=?, dob=?, parent_name=?, parent_phone_number=?,
                emergency_contact_name=?, emergency_contact_phone=?, emergency_contact_relation=?,
                kifil=?, sub_department=?, desired_service_department=?, future_goal=?, talent=?
            WHERE user_id=?`,
            [
                newProfileData.title_maereg ?? oldProfile.title_maereg,
                newProfileData.full_name ?? oldProfile.full_name,
                newProfileData.christian_name ?? oldProfile.christian_name,
                newProfileData.confession_father_name ?? oldProfile.confession_father_name,
                newProfileData.confession_father_phone ?? oldProfile.confession_father_phone,
                newProfileData.confession_father_debir ?? oldProfile.confession_father_debir,
                newProfileData.mother_name ?? oldProfile.mother_name,
                newProfileData.gender ?? oldProfile.gender,
                newProfileData.nationality ?? oldProfile.nationality,
                newProfileData.membership_type ?? oldProfile.membership_type,
                safeAge,
                newProfileData.academic_level ?? oldProfile.academic_level,
                newProfileData.spiritual_education_level ?? oldProfile.spiritual_education_level,
                newProfileData.abinet_education ?? oldProfile.abinet_education,
                newProfileData.sunday_school_start_year ?? oldProfile.sunday_school_start_year,
                newProfileData.tiwlid ?? oldProfile.tiwlid,
                newProfileData.phone_number ?? oldProfile.phone_number,
                newProfileData.phone_number_2 ?? oldProfile.phone_number_2,
                composedAddress,
                nextKetema,
                nextSefer,
                nextHouseNo,
                newProfileData.telegram_username ?? oldProfile.telegram_username,
                safeDob ?? oldProfile.dob,
                newProfileData.parent_name ?? oldProfile.parent_name,
                newProfileData.parent_phone_number ?? oldProfile.parent_phone_number,
                newProfileData.emergency_contact_name ?? oldProfile.emergency_contact_name,
                newProfileData.emergency_contact_phone ?? oldProfile.emergency_contact_phone,
                newProfileData.emergency_contact_relation ?? oldProfile.emergency_contact_relation,
                newProfileData.kifil ?? oldProfile.kifil,
                newProfileData.sub_department ?? oldProfile.sub_department,
                newProfileData.desired_service_department ?? oldProfile.desired_service_department,
                newProfileData.future_goal ?? oldProfile.future_goal,
                newProfileData.talent ?? oldProfile.talent,
                userId,
            ]
        );

        if (newProfileData.custom_field_values && typeof newProfileData.custom_field_values === 'object') {
            await connection.query('DELETE FROM custom_field_values WHERE user_id = ?', [userId]);

            // Get all possible options to determine if a value is an option_id or text
            const [allOptions] = await connection.query('SELECT id FROM custom_field_options');
            const validOptionIds = new Set(allOptions.map(o => o.id.toString()));

            for (const field_id in newProfileData.custom_field_values) {
                const rawValue = newProfileData.custom_field_values[field_id];

                // Skip null/undefined
                if (rawValue === null || rawValue === undefined || rawValue === 'null' || rawValue === '') continue;

                // Handle both single values and arrays (for MULTISELECT/CHECKBOX)
                const valuesToProcess = Array.isArray(rawValue) ? rawValue : [rawValue];

                for (const val of valuesToProcess) {
                    if (val === null || val === undefined || val === 'null' || val === '') continue;

                    const stringValue = val.toString();

                    // Determine destination column
                    let option_id = null;
                    let value_text = null;

                    if (validOptionIds.has(stringValue)) {
                        option_id = stringValue;
                    } else {
                        value_text = stringValue;
                    }

                    await connection.query(
                        `INSERT INTO custom_field_values (user_id, field_id, option_id, value_text) VALUES (?, ?, ?, ?)`,
                        [userId, field_id, option_id, value_text]
                    );
                }
            }
        }

        await connection.commit();
        res.status(200).json({ success: true, message: 'Profile updated successfully.' });
    } catch (error) {
        if (connection) await connection.rollback();
        console.error("[updateMyProfile] FATAL ERROR:", error);
        res.status(500).json({ success: false, message: "Server error: " + error.message });
    } finally {
        if (connection) connection.release();
    }
};

const uploadAvatar = async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ success: false, message: 'No image file uploaded.' });
        const imageUrl = path.join('uploads', req.file.filename).replace(/\\/g, '/');
        await pool.query(`UPDATE profiles SET profile_image_url = ? WHERE user_id = ?`, [imageUrl, req.user.id]);
        res.status(200).json({ success: true, message: 'Avatar updated.', data: { filename: imageUrl } });
    } catch (error) {
        console.error("[uploadAvatar] ERROR:", error);
        res.status(500).json({ success: false, message: "Server error." });
    }
};

const getMyAttendance = async (req, res) => {
    try {
        const [history] = await pool.query(`SELECT attendance_date as date, status, attendance_type as type FROM attendance WHERE user_id = ? ORDER BY attendance_date DESC`, [req.user.id]);
        res.status(200).json({ success: true, data: history });
    } catch (error) { res.status(500).json({ success: false, message: "Server error fetching attendance." }); }
};

const getMyGrades = async (req, res) => {
    try {
        const [enrollments] = await pool.query(`SELECT spiritual_class, academic_year FROM batch_enrollments WHERE user_id = ? ORDER BY academic_year DESC`, [req.user.id]);
        if (enrollments.length === 0) return res.status(200).json({ success: true, data: [] });
        const gradeHistory = [];
        for (const enrollment of enrollments) {
            const [scores] = await pool.query(`SELECT c.course_name as courseName, a.max_score as maxScore, ss.score FROM student_scores ss JOIN assessments a ON ss.assessment_id = a.id JOIN courses c ON ss.course_id = c.id WHERE ss.user_id = ? AND ss.academic_year = ?`, [req.user.id, enrollment.academic_year]);
            const courses = {};
            scores.forEach(s => {
                if (!courses[s.courseName]) courses[s.courseName] = { totalScore: 0, totalMaxScore: 0 };
                courses[s.courseName].totalScore += parseFloat(s.score);
                courses[s.courseName].totalMaxScore += s.maxScore;
            });
            const gradeDetails = Object.keys(courses).map(courseName => ({
                courseName,
                total: courses[courseName].totalMaxScore > 0 ? parseFloat(((courses[courseName].totalScore / courses[courseName].totalMaxScore) * 100).toFixed(1)) : 0
            }));
            const overallAverage = gradeDetails.length > 0 ? parseFloat((gradeDetails.reduce((acc, curr) => acc + curr.total, 0) / gradeDetails.length).toFixed(1)) : 0;
            gradeHistory.push({ spiritualClass: enrollment.spiritual_class, academicYear: enrollment.academic_year, average: overallAverage, grades: gradeDetails });
        }
        res.status(200).json({ success: true, data: gradeHistory });
    } catch (error) { res.status(500).json({ success: false, message: "Server error fetching grades." }); }
};

const getMyBooks = async (req, res) => {
    try {
        const [books] = await pool.query(`SELECT ab.id, b.title, ab.deadline, ab.is_read FROM assigned_books ab JOIN books b ON ab.book_id = b.id WHERE ab.user_id = ? ORDER BY ab.deadline ASC`, [req.user.id]);
        res.status(200).json({ success: true, data: books });
    } catch (error) { res.status(500).json({ success: false, message: "Server error fetching books." }); }
};

const updateBookStatus = async (req, res) => {
    try {
        const { isRead } = req.body;
        if (typeof isRead !== 'boolean') return res.status(400).json({ success: false, message: 'isRead must be a boolean.' });
        const [result] = await pool.query('UPDATE assigned_books SET is_read = ? WHERE id = ? AND user_id = ?', [isRead, req.params.assignedBookId, req.user.id]);
        if (result.affectedRows === 0) return res.status(404).json({ success: false, message: 'Assigned book not found.' });
        res.status(200).json({ success: true, message: 'Book status updated.' });
    } catch (error) { res.status(500).json({ success: false, message: "Server error updating book status." }); }
};

module.exports = {
    getMyProfile,
    updateMyProfile,
    uploadAvatar,
    getMyAttendance,
    getMyGrades,
    getMyBooks,
    updateBookStatus
};