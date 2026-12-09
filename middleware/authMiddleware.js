
import jwt from "jsonwebtoken";
import pool from "../config/db.js";

const INACTIVITY_LIMIT = 15 * 60 * 1000;

export const verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Authentication token is required."
      });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const result = await pool.query(
      `SELECT
         u.id,
         u.is_active,
         u.locked_at,
         u.last_activity_at,
         r.name AS role
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1`,
      [decoded.userId]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        message: "User account not found."
      });
    }

    const user = result.rows[0];

    if (!user.is_active) {
      return res.status(403).json({
        message: "Your account is inactive. Contact the administrator."
      });
    }

    if (user.locked_at !== null) {
      return res.status(423).json({
        message: "Your account is locked. Contact the administrator."
      });
    }

    if (user.last_activity_at) {
      const inactiveTime =
        Date.now() - new Date(user.last_activity_at).getTime();

      if (inactiveTime >= INACTIVITY_LIMIT) {
        return res.status(401).json({
          message: "Your session has expired due to inactivity. Please log in again."
        });
      }
    }

    await pool.query(
      `UPDATE users
       SET last_activity_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [user.id]
    );

    req.user = {
      userId: user.id,
      role: user.role
    };

    next();

  } catch (error) {
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      return res.status(401).json({
        message: "Invalid or expired token."
      });
    }

    console.error("Authentication error:", error);

    return res.status(500).json({
      message: "An unexpected authentication error occurred."
    });
  }
};
