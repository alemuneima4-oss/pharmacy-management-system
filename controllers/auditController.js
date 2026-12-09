
import pool from "../config/db.js";

// Admin views audit logs
export const getAuditLogs = async (req, res) => {
  try {
    const { action, entity_type, start_date, end_date } = req.query;

    const values = [];
    const conditions = [];

    if (action) {
      values.push(action);
      conditions.push(`a.action = $${values.length}`);
    }

    if (entity_type) {
      values.push(entity_type);
      conditions.push(`a.entity_type = $${values.length}`);
    }

    if (start_date) {
      values.push(start_date);
      conditions.push(`a.created_at >= $${values.length}::date`);
    }

    if (end_date) {
      values.push(end_date);
      conditions.push(`a.created_at < ($${values.length}::date + INTERVAL '1 day')`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const result = await pool.query(
      `SELECT
         a.id,
         a.user_id,
         u.full_name AS employee_name,
         u.username,
         a.action,
         a.entity_type,
         a.entity_id,
         a.old_values,
         a.new_values,
         a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ${whereClause}
       ORDER BY a.created_at DESC
       LIMIT 200`,
      values
    );

    return res.status(200).json({
      count: result.rows.length,
      audit_logs: result.rows
    });
  } catch (error) {
    console.error("Get audit logs error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
