
import pool from "../config/db.js";
import bcrypt from "bcrypt";
import { createAuditLog } from "../services/auditService.js";


// Admin creates a new employee account
export const createEmployee = async (req, res) => {
  try {
    const { full_name, username, password, role_id } = req.body;
    const adminId = req.user.userId;

    if (!full_name || !username || !password || !role_id) {
      return res.status(400).json({
        message: "Full name, username, password, and role are required."
      });
    }

    if (
      typeof full_name !== "string" ||
      typeof username !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        message: "Invalid employee information."
      });
    }

    if (!full_name.trim() || !username.trim()) {
      return res.status(400).json({
        message: "Full name and username cannot be empty."
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        message: "Temporary password must contain at least 8 characters."
      });
    }

    const roleId = Number(role_id);

    if (!Number.isInteger(roleId) || roleId <= 0) {
      return res.status(400).json({
        message: "Invalid role ID."
      });
    }

    const roleResult = await pool.query(
      `SELECT id, name
       FROM roles
       WHERE id = $1`,
      [roleId]
    );

    if (roleResult.rows.length === 0) {
      return res.status(400).json({
        message: "Selected role does not exist."
      });
    }

    const role = roleResult.rows[0];

    if (!["Cashier", "Pharmacist"].includes(role.name)) {
      return res.status(400).json({
        message: "Only Cashier and Pharmacist accounts can be created."
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users (
         full_name,
         username,
         password_hash,
         role_id,
         must_change_password
       )
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id, full_name, username, role_id,
                 is_active, must_change_password, created_at`,
      [
        full_name.trim(),
        username.trim(),
        passwordHash,
        roleId
      ]
    );

    const employee = {
      ...result.rows[0],
      role: role.name
    };

    // Record employee creation in audit logs
    await createAuditLog(pool, {
      userId: adminId,
      action: "CREATE",
      entityType: "Employee",
      entityId: employee.id,
      newValues: employee
    });

    return res.status(201).json({
      message: "Employee account created successfully.",
      employee
    });

  } catch (error) {
    console.error("Create employee error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        message: "This username is already taken."
      });
    }

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin views all employee accounts
export const getEmployees = async (req, res) => {
  try {
    const { role, active, search } = req.query;

    let query = `
      SELECT
        u.id,
        u.full_name,
        u.username,
        u.role_id,
        r.name AS role,
        u.is_active,
        u.must_change_password,
        u.failed_login_attempts,
        u.locked_at,
        u.last_login_at,
        u.created_at
      FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE r.name IN ('Cashier', 'Pharmacist')
    `;

    const values = [];

    if (role && ["Cashier", "Pharmacist"].includes(role)) {
      values.push(role);
      query += ` AND r.name = $${values.length}`;
    } else if (role) {
      return res.status(400).json({
        message: "Role must be Cashier or Pharmacist."
      });
    }

    if (active === "true" || active === "false") {
      values.push(active === "true");
      query += ` AND u.is_active = $${values.length}`;
    }

    if (search && search.trim()) {
      values.push(`%${search.trim()}%`);
      query += `
        AND (
          u.full_name ILIKE $${values.length}
          OR u.username ILIKE $${values.length}
        )
      `;
    }

    query += " ORDER BY u.created_at DESC, u.id DESC";

    const result = await pool.query(query, values);

    return res.status(200).json({
      count: result.rows.length,
      employees: result.rows
    });

  } catch (error) {
    console.error("Get employees error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin updates employee information
export const updateEmployee = async (req, res) => {
  try {
    const employeeId = Number(req.params.id);
    const adminId = req.user.userId;
    const { full_name, username, role_id } = req.body;

    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({
        message: "Invalid employee ID."
      });
    }

    if (!full_name || !username || !role_id) {
      return res.status(400).json({
        message: "Full name, username, and role are required."
      });
    }

    if (
      typeof full_name !== "string" ||
      typeof username !== "string" ||
      !full_name.trim() ||
      !username.trim()
    ) {
      return res.status(400).json({
        message: "Please provide a valid full name and username."
      });
    }

    const roleId = Number(role_id);

    if (!Number.isInteger(roleId) || roleId <= 0) {
      return res.status(400).json({
        message: "Invalid role ID."
      });
    }

    const roleResult = await pool.query(
      `SELECT id, name
       FROM roles
       WHERE id = $1`,
      [roleId]
    );

    if (
      roleResult.rows.length === 0 ||
      !["Cashier", "Pharmacist"].includes(roleResult.rows[0].name)
    ) {
      return res.status(400).json({
        message: "Role must be Cashier or Pharmacist."
      });
    }

    const oldResult = await pool.query(
      `SELECT id, full_name, username, role_id,
              is_active, must_change_password, created_at
       FROM users
       WHERE id = $1
         AND role_id IN (
           SELECT id FROM roles
           WHERE name IN ('Cashier', 'Pharmacist')
         )`,
      [employeeId]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Employee not found."
      });
    }

    const oldEmployee = oldResult.rows[0];

    const result = await pool.query(
      `UPDATE users
       SET full_name = $1,
           username = $2,
           role_id = $3
       WHERE id = $4
       RETURNING id, full_name, username, role_id,
                 is_active, must_change_password, created_at`,
      [full_name.trim(), username.trim(), roleId, employeeId]
    );

    const employee = {
      ...result.rows[0],
      role: roleResult.rows[0].name
    };

    await createAuditLog(pool, {
      userId: adminId,
      action: "UPDATE",
      entityType: "Employee",
      entityId: employeeId,
      oldValues: oldEmployee,
      newValues: employee
    });

    return res.status(200).json({
      message: "Employee information updated successfully.",
      employee
    });

  } catch (error) {
    console.error("Update employee error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        message: "This username is already taken."
      });
    }

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin deactivates an employee account
export const deactivateEmployee = async (req, res) => {
  try {
    const employeeId = Number(req.params.id);
    const adminId = req.user.userId;

    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({
        message: "Invalid employee ID."
      });
    }

    const oldResult = await pool.query(
      `SELECT id, full_name, username, role_id,
              is_active, must_change_password, created_at
       FROM users
       WHERE id = $1
         AND role_id IN (
           SELECT id FROM roles
           WHERE name IN ('Cashier', 'Pharmacist')
         )`,
      [employeeId]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Employee not found."
      });
    }

    const oldEmployee = oldResult.rows[0];

    const result = await pool.query(
      `UPDATE users
       SET is_active = FALSE
       WHERE id = $1
       RETURNING id, full_name, username, is_active`,
      [employeeId]
    );

    const employee = result.rows[0];

    await createAuditLog(pool, {
      userId: adminId,
      action: "DEACTIVATE",
      entityType: "Employee",
      entityId: employeeId,
      oldValues: oldEmployee,
      newValues: employee
    });

    return res.status(200).json({
      message: "Employee account deactivated successfully.",
      employee
    });

  } catch (error) {
    console.error("Deactivate employee error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};

// Admin reactivates an employee account
export const reactivateEmployee = async (req, res) => {
  try {
    const employeeId = Number(req.params.id);
    const adminId = req.user.userId;

    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({
        message: "Invalid employee ID."
      });
    }

    const oldResult = await pool.query(
      `SELECT id, full_name, username, role_id,
              is_active, must_change_password, created_at
       FROM users
       WHERE id = $1
         AND role_id IN (
           SELECT id FROM roles
           WHERE name IN ('Cashier', 'Pharmacist')
         )`,
      [employeeId]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Employee not found."
      });
    }

    const oldEmployee = oldResult.rows[0];

    const result = await pool.query(
      `UPDATE users
       SET is_active = TRUE
       WHERE id = $1
       RETURNING id, full_name, username, is_active`,
      [employeeId]
    );

    const employee = result.rows[0];

    await createAuditLog(pool, {
      userId: adminId,
      action: "REACTIVATE",
      entityType: "Employee",
      entityId: employeeId,
      oldValues: oldEmployee,
      newValues: employee
    });

    return res.status(200).json({
      message: "Employee account reactivated successfully.",
      employee
    });

  } catch (error) {
    console.error("Reactivate employee error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin manually unlocks an employee account
export const unlockEmployeeAccount = async (req, res) => {
  try {
    const employeeId = Number(req.params.id);
    const adminId = req.user.userId;

    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({
        message: "Invalid employee ID."
      });
    }

    const oldResult = await pool.query(
      `SELECT id, full_name, username,
              failed_login_attempts, locked_at
       FROM users
       WHERE id = $1
         AND role_id IN (
           SELECT id FROM roles
           WHERE name IN ('Cashier', 'Pharmacist')
         )`,
      [employeeId]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Employee not found."
      });
    }

    const oldEmployee = oldResult.rows[0];

    const result = await pool.query(
      `UPDATE users
       SET failed_login_attempts = 0,
           locked_at = NULL
       WHERE id = $1
       RETURNING id, full_name, username,
                 failed_login_attempts, locked_at`,
      [employeeId]
    );

    const employee = result.rows[0];

    await createAuditLog(pool, {
      userId: adminId,
      action: "UNLOCK",
      entityType: "Employee",
      entityId: employeeId,
      oldValues: oldEmployee,
      newValues: employee
    });

    return res.status(200).json({
      message: "Employee account unlocked successfully.",
      employee
    });

  } catch (error) {
    console.error("Unlock employee account error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
// Admin resets an employee's password
export const resetEmployeePassword = async (req, res) => {
  try {
    const employeeId = Number(req.params.id);
    const adminId = req.user.userId;
    const { new_password } = req.body;

    if (!Number.isInteger(employeeId) || employeeId <= 0) {
      return res.status(400).json({
        message: "Invalid employee ID."
      });
    }

    if (typeof new_password !== "string" || new_password.length < 8) {
      return res.status(400).json({
        message: "New password must contain at least 8 characters."
      });
    }

    const employeeResult = await pool.query(
      `SELECT id, full_name, username, must_change_password, is_active
       FROM users
       WHERE id = $1
         AND role_id IN (
           SELECT id FROM roles
           WHERE name IN ('Cashier', 'Pharmacist')
         )`,
      [employeeId]
    );

    if (employeeResult.rows.length === 0) {
      return res.status(404).json({
        message: "Employee not found."
      });
    }

    const oldEmployee = employeeResult.rows[0];
    const passwordHash = await bcrypt.hash(new_password, 12);

    const result = await pool.query(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = TRUE,
           failed_login_attempts = 0,
           locked_at = NULL
       WHERE id = $2
       RETURNING id, full_name, username,
                 must_change_password, is_active`,
      [passwordHash, employeeId]
    );

    const employee = result.rows[0];

    await createAuditLog(pool, {
      userId: adminId,
      action: "RESET_PASSWORD",
      entityType: "Employee",
      entityId: employeeId,
      oldValues: oldEmployee,
      newValues: employee
    });

    return res.status(200).json({
      message: "Employee password reset successfully. They must change it when logging in.",
      employee
    });

  } catch (error) {
    console.error("Reset employee password error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
