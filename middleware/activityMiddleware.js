
import pool from "../config/db.js";

const INACTIVITY_LIMIT = 15 * 60 * 1000; // 15 minutes

export const trackActivity = async (req, res, next) => {
  try {
    const lastActivity = req.user.lastActivityAt;

    if (lastActivity) {
      const inactiveTime = Date.now() - new Date(lastActivity).getTime();

      if (inactiveTime >= INACTIVITY_LIMIT) {
        return res.status(401).json({
          message: "Your session has expired due to 15 minutes of inactivity. Please log in again."
        });
      }
    }

    await pool.query(
      `UPDATE users
       SET last_activity_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [req.user.userId]
    );

    next();

  } catch (error) {
    console.error("Activity tracking error:", error);

    return res.status(500).json({
      message: "Unable to verify your session activity."
    });
  }
};
