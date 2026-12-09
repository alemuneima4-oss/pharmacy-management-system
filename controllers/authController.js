
import pool from "../config/db.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

export const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    // Validate input
    if (!username || !password) {
      return res.status(400).json({
        message: "Username and password are required."
      });
    }

    // Find the user and their role
    const result = await pool.query(
      `SELECT
          u.id,
          u.full_name,
          u.username,
          u.password_hash,
          u.role_id,
          u.is_active,
          u.must_change_password,
          u.failed_login_attempts,
          u.locked_at,
          r.name AS role
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.username = $1`,
      [username.trim()]
    );

    // User not found
    if (result.rows.length === 0) {
      await pool.query(
        `INSERT INTO login_logs
         (username_attempted, is_successful, ip_address)
         VALUES ($1, FALSE, $2)`,
        [username.trim(), req.ip || null]
      );

      return res.status(401).json({
        message: "Invalid username or password."
      });
    }

    const user = result.rows[0];

    // Check whether the account is active
    if (!user.is_active) {
      return res.status(403).json({
        message: "Your account is inactive. Contact the Admin."
      });
    }

    // Check whether the account is locked
    if (user.locked_at) {
      return res.status(423).json({
        message: "Your account is locked. Contact the Admin."
      });
    }

    // Compare the entered password with the stored hash
    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    // Handle incorrect password
    if (!passwordMatches) {
      const updateResult = await pool.query(
        `UPDATE users
         SET failed_login_attempts = failed_login_attempts + 1,
             locked_at = CASE
               WHEN failed_login_attempts + 1 >= 10
               THEN CURRENT_TIMESTAMP
               ELSE locked_at
             END
         WHERE id = $1
         RETURNING failed_login_attempts, locked_at`,
        [user.id]
      );

      await pool.query(
        `INSERT INTO login_logs
         (user_id, username_attempted, is_successful, ip_address)
         VALUES ($1, $2, FALSE, $3)`,
        [user.id, username.trim(), req.ip || null]
      );

      if (updateResult.rows[0].locked_at) {
        return res.status(423).json({
          message: "Your account is locked after 10 failed attempts. Contact the Admin."
        });
      }

      return res.status(401).json({
        message: "Invalid username or password.",
        remainingAttempts: 10 - updateResult.rows[0].failed_login_attempts
      });
    }

    // Reset failed attempts after successful login
    // Reset failed attempts and update activity after successful login
await pool.query(
  `UPDATE users
   SET failed_login_attempts = 0,
       locked_at = NULL,
       last_login_at = CURRENT_TIMESTAMP,
       last_activity_at = CURRENT_TIMESTAMP
   WHERE id = $1`,
  [user.id]
);

    // Record successful login
    await pool.query(
      `INSERT INTO login_logs
       (user_id, username_attempted, is_successful, ip_address)
       VALUES ($1, $2, TRUE, $3)`,
      [user.id, username.trim(), req.ip || null]
    );

    // Generate JWT token
    const token = jwt.sign(
      {
        userId: user.id,
        role: user.role
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
    );

    return res.status(200).json({
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        fullName: user.full_name,
        username: user.username,
        role: user.role,
        mustChangePassword: user.must_change_password
      }
    });

  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
