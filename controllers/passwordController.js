
import pool from "../config/db.js";
import bcrypt from "bcrypt";

export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user.userId;

    // Validate input
    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        message: "Current password and new password are required."
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        message: "New password must contain at least 8 characters."
      });
    }

    // Find the user
    const result = await pool.query(
      `SELECT password_hash, is_active
       FROM users
       WHERE id = $1`,
      [userId]
    );

    if (result.rows.length === 0 || !result.rows[0].is_active) {
      return res.status(403).json({
        message: "User account not found or inactive."
      });
    }

    const user = result.rows[0];

    // Verify current password
    const passwordMatches = await bcrypt.compare(
      currentPassword,
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Current password is incorrect."
      });
    }

    // Prevent reusing the current password
    if (await bcrypt.compare(newPassword, user.password_hash)) {
      return res.status(400).json({
        message: "New password must be different from the current password."
      });
    }

    // Hash and save the new password
    const newPasswordHash = await bcrypt.hash(newPassword, 12);

    await pool.query(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = FALSE,
           failed_login_attempts = 0,
           locked_at = NULL
       WHERE id = $2`,
      [newPasswordHash, userId]
    );

    return res.status(200).json({
      message: "Password changed successfully. You can now access the system."
    });

  } catch (error) {
    console.error("Password change error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
