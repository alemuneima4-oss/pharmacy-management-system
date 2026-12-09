// Create a notification and assign it to selected roles
export const createNotification = async (
  client,
  { title, message, type, roles = ["Admin", "Pharmacist"] }
) => {
  // Avoid creating the same notification repeatedly within 24 hours
  const existing = await client.query(
    `SELECT id
     FROM notifications
     WHERE title = $1
       AND message = $2
       AND notification_type = $3
       AND created_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
     LIMIT 1`,
    [title, message, type]
  );

  if (existing.rows.length > 0) {
    return existing.rows[0];
  }

  const notificationResult = await client.query(
    `INSERT INTO notifications
       (title, message, notification_type)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [title, message, type]
  );

  const notification = notificationResult.rows[0];

  await client.query(
    `INSERT INTO notification_recipients (notification_id, user_id)
     SELECT $1, u.id
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE r.name = ANY($2::text[])
       AND u.is_active = TRUE
     ON CONFLICT (notification_id, user_id) DO NOTHING`,
    [notification.id, roles]
  );

  return notification;
};


// Check a batch and create a stock alert when needed
export const checkBatchStock = async (client, batchId) => {
  const result = await client.query(
    `SELECT
       b.id,
       b.batch_number,
       m.name AS medicine_name,
       (b.quantity_on_hand - b.quantity_reserved - b.quantity_damaged)
         AS available_quantity
     FROM batches b
     JOIN medicines m ON m.id = b.medicine_id
     WHERE b.id = $1`,
    [batchId]
  );

  if (result.rows.length === 0) {
    return;
  }

  const batch = result.rows[0];
  const available = Number(batch.available_quantity);

  if (available <= 0) {
    await createNotification(client, {
      title: "Out of Stock",
      message: `${batch.medicine_name} (Batch ${batch.batch_number}) is out of stock.`,
      type: "Out of Stock"
    });
  } else if (available <= 10) {
    await createNotification(client, {
      title: "Low Stock",
      message: `${batch.medicine_name} (Batch ${batch.batch_number}) has only ${available} units available.`,
      type: "Low Stock"
    });
  }
};


// Check batch expiry and create expiry notifications
export const checkBatchExpiry = async (client, batchId) => {
  const result = await client.query(
    `SELECT
       b.id,
       b.batch_number,
       b.expiry_date,
       m.name AS medicine_name,
       (b.quantity_on_hand - b.quantity_reserved - b.quantity_damaged)
         AS available_quantity,
       (b.expiry_date - CURRENT_DATE) AS days_until_expiry
     FROM batches b
     JOIN medicines m ON m.id = b.medicine_id
     WHERE b.id = $1`,
    [batchId]
  );

  if (result.rows.length === 0) {
    return;
  }

  const batch = result.rows[0];
  const available = Number(batch.available_quantity);
  const daysUntilExpiry = Number(batch.days_until_expiry);

  // Do not notify about batches with no available stock
  if (available <= 0) {
    return;
  }

  if (daysUntilExpiry < 0) {
    await createNotification(client, {
      title: "Expired Medicine",
      message: `${batch.medicine_name} (Batch ${batch.batch_number}) has expired and still has ${available} units available.`,
      type: "Expired"
    });
  } else if (daysUntilExpiry <= 30) {
    await createNotification(client, {
      title: "Near Expiry",
      message: `${batch.medicine_name} (Batch ${batch.batch_number}) will expire in ${daysUntilExpiry} days.`,
      type: "Near Expiry"
    });
  }
};
