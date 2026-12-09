
import pool from "../config/db.js";
import { checkBatchStock } from "../services/notificationService.js";
import { createAuditLog } from "../services/auditService.js";
// Admin records a new purchase with multiple items

export const createPurchase = async (req, res) => {
  const client = await pool.connect();

  try {
    const { items, notes } = req.body;
    const adminId = req.user.userId;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "At least one purchase item is required."
      });
    }

    if (
      notes !== undefined &&
      (typeof notes !== "string" || notes.length > 1000)
    ) {
      return res.status(400).json({
        message: "Notes must be text with a maximum of 1000 characters."
      });
    }

    // Validate purchase items
    for (const item of items) {
      const {
        medicine_id,
        batch_number,
        expiry_date,
        purchase_cost,
        quantity
      } = item;

      if (
        !medicine_id ||
        typeof batch_number !== "string" ||
        !batch_number.trim() ||
        !expiry_date ||
        purchase_cost === undefined ||
        quantity === undefined
      ) {
        return res.status(400).json({
          message: "Each item must include medicine, batch number, expiry date, purchase cost, and quantity."
        });
      }

      const medicineId = Number(medicine_id);
      const cost = Number(purchase_cost);
      const qty = Number(quantity);

      if (!Number.isInteger(medicineId) || medicineId <= 0) {
        return res.status(400).json({
          message: "Invalid medicine ID."
        });
      }

      if (!Number.isFinite(cost) || cost < 0) {
        return res.status(400).json({
          message: "Purchase cost must be a valid non-negative number."
        });
      }

      if (!Number.isInteger(qty) || qty <= 0) {
        return res.status(400).json({
          message: "Quantity must be a positive whole number."
        });
      }

      if (
        typeof expiry_date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(expiry_date)
      ) {
        return res.status(400).json({
          message: "Expiry date must use YYYY-MM-DD format."
        });
      }

      const parsedDate = new Date(`${expiry_date}T00:00:00Z`);

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== expiry_date
      ) {
        return res.status(400).json({
          message: "Invalid expiry date."
        });
      }
    }

    await client.query("BEGIN");

    // Create purchase record
    const purchaseResult = await client.query(
      `INSERT INTO purchases (
         recorded_by,
         notes
       )
       VALUES ($1, $2)
       RETURNING *`,
      [adminId, notes?.trim() || null]
    );

    const purchase = purchaseResult.rows[0];
    const purchaseItems = [];

    // Process each medicine item
    for (const item of items) {
      const medicineId = Number(item.medicine_id);
      const cost = Number(item.purchase_cost);
      const qty = Number(item.quantity);

      // Check medicine exists and is active
      const medicineResult = await client.query(
        `SELECT id, name
         FROM medicines
         WHERE id = $1
           AND is_active = TRUE`,
        [medicineId]
      );

      if (medicineResult.rows.length === 0) {
        throw new Error(
          `Medicine with ID ${medicineId} not found or inactive.`
        );
      }

      // Create batch
      const batchResult = await client.query(
        `INSERT INTO batches (
           medicine_id,
           batch_number,
           expiry_date,
           purchase_cost,
           quantity_on_hand
         )
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          medicineId,
          item.batch_number.trim(),
          item.expiry_date,
          cost,
          qty
        ]
      );

      const batch = batchResult.rows[0];

      // Add item to purchase
      const purchaseItemResult = await client.query(
        `INSERT INTO purchase_items (
           purchase_id,
           batch_id,
           quantity,
           unit_cost
         )
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [purchase.id, batch.id, qty, cost]
      );

      // Record stock movement
      await client.query(
        `INSERT INTO stock_movements (
           batch_id,
           movement_type,
           quantity_change,
           reason,
           reference_id,
           reference_type,
           performed_by
         )
         VALUES (
           $1,
           'Purchase',
           $2,
           'Stock added through purchase',
           $3,
           'Purchase',
           $4
         )`,
        [batch.id, qty, purchase.id, adminId]
      );

      await checkBatchStock(client, batch.id);

      purchaseItems.push({
        medicine: medicineResult.rows[0].name,
        batch,
        purchaseItem: purchaseItemResult.rows[0]
      });
    }

    // Record purchase creation in audit logs
    await createAuditLog(client, {
      userId: adminId,
      action: "CREATE",
      entityType: "Purchase",
      entityId: purchase.id,
      newValues: {
        ...purchase,
        items: purchaseItems
      }
    });

    await client.query("COMMIT");

    return res.status(201).json({
      message: "Purchase recorded successfully.",
      purchase,
      items: purchaseItems
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Create purchase error:", error);

    if (error.message.startsWith("Medicine with ID")) {
      return res.status(400).json({
        message: error.message
      });
    }

    if (error.code === "23505") {
      return res.status(409).json({
        message: "A batch with this number already exists for the selected medicine."
      });
    }

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};


// Admin views purchase history
export const getPurchases = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    let query = `
      SELECT
        p.id,
        p.purchase_date,
        p.recorded_by,
        u.full_name AS recorded_by_name,
        p.notes,
        p.created_at,
        COUNT(pi.id)::INTEGER AS total_items,
        COALESCE(SUM(pi.line_total), 0) AS total_amount
      FROM purchases p
      JOIN users u ON u.id = p.recorded_by
      LEFT JOIN purchase_items pi ON pi.purchase_id = p.id
      WHERE 1 = 1
    `;

    const values = [];

    if (start_date) {
      values.push(start_date);
      query += ` AND p.purchase_date >= $${values.length}::date`;
    }

    if (end_date) {
      values.push(end_date);
      query += ` AND p.purchase_date < ($${values.length}::date + INTERVAL '1 day')`;
    }

    query += `
      GROUP BY p.id, u.full_name
      ORDER BY p.purchase_date DESC, p.id DESC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      count: result.rows.length,
      purchases: result.rows
    });

  } catch (error) {
    console.error("Get purchases error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin views details of one purchase
export const getPurchaseById = async (req, res) => {
  try {
    const purchaseId = Number(req.params.id);

    if (!Number.isInteger(purchaseId) || purchaseId <= 0) {
      return res.status(400).json({
        message: "Invalid purchase ID."
      });
    }

    const purchaseResult = await pool.query(
      `SELECT
         p.id,
         p.purchase_date,
         p.recorded_by,
         u.full_name AS recorded_by_name,
         p.notes,
         p.created_at
       FROM purchases p
       JOIN users u ON u.id = p.recorded_by
       WHERE p.id = $1`,
      [purchaseId]
    );

    if (purchaseResult.rows.length === 0) {
      return res.status(404).json({
        message: "Purchase not found."
      });
    }

    const itemsResult = await pool.query(
      `SELECT
         pi.id,
         pi.batch_id,
         pi.quantity,
         pi.unit_cost,
         pi.line_total,
         m.id AS medicine_id,
         m.name AS medicine_name,
         b.batch_number,
         b.expiry_date
       FROM purchase_items pi
       JOIN batches b ON b.id = pi.batch_id
       JOIN medicines m ON m.id = b.medicine_id
       WHERE pi.purchase_id = $1
       ORDER BY pi.id`,
      [purchaseId]
    );

    const totalAmount = itemsResult.rows.reduce(
      (total, item) => total + Number(item.line_total),
      0
    );

    return res.status(200).json({
      purchase: purchaseResult.rows[0],
      total_items: itemsResult.rows.length,
      total_amount: totalAmount.toFixed(2),
      items: itemsResult.rows
    });

  } catch (error) {
    console.error("Get purchase details error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
