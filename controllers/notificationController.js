
import pool from "../config/db.js";

// Admin views all notifications
export const getNotifications = async (req, res) => {
  try {
    const { type, unread_only } = req.query;

    const values = [req.user.userId];
    let conditions = [];

    if (type) {
      values.push(type);
      conditions.push(`n.notification_type = $${values.length}`);
    }

    if (unread_only === "true") {
      conditions.push("nr.is_read = FALSE");
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const result = await pool.query(
      `SELECT
         n.id,
         n.title,
         n.message,
         n.notification_type,
         n.created_at,
         nr.is_read,
         nr.read_at
       FROM notifications n
       JOIN notification_recipients nr
        ON nr.notification_id = n.id
        AND nr.user_id = $1
       ${whereClause}
       ORDER BY n.created_at DESC`,
      values
    );

    return res.status(200).json({
      count: result.rows.length,
      notifications: result.rows
    });
  } catch (error) {
    console.error("Get notifications error:", error);
    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};

// Mark a notification as read
export const markNotificationAsRead = async (req, res) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        message: "Invalid notification ID."
      });
    }

    const result = await pool.query(
      `UPDATE notification_recipients
       SET is_read = TRUE,
           read_at = CURRENT_TIMESTAMP
       WHERE notification_id = $1
         AND user_id = $2
       RETURNING notification_id, user_id, is_read, read_at`,
      [id, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Notification not found for this user."
      });
    }

    return res.status(200).json({
      message: "Notification marked as read.",
      notification: result.rows[0]
    });
  } catch (error) {
    console.error("Mark notification as read error:", error);
    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
