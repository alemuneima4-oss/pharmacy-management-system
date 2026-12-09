
import pool from "../config/db.js";

export const requirePasswordChange = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT must_change_password, is_active
       FROM users
       WHERE id = $1`,
      [req.user.userId]
    );

    if (result.rows.length === 0 || !result.rows[0].is_active) {
      return res.status(403).json({
        message: "User account not found or inactive."
      });
    }

    if (result.rows[0].must_change_password) {
      return res.status(403).json({
        message: "You must change your password before accessing this feature."
      });
    }

    next();
  } catch (error) {
    console.error("Password restriction error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
