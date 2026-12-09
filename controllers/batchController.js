
import pool from "../config/db.js";
import {
  checkBatchStock,
  checkBatchExpiry
} from "../services/notificationService.js";
import { createAuditLog } from "../services/auditService.js";

// Register a new batch through a purchase

export const createBatch = async (req, res) => {
  const client = await pool.connect();

  try {
    const {
      medicine_id,
      batch_number,
      expiry_date,
      purchase_cost,
      quantity,
      notes
    } = req.body;

    if (
      !medicine_id ||
      !batch_number?.trim() ||
      !expiry_date ||
      purchase_cost === undefined ||
      quantity === undefined
    ) {
      return res.status(400).json({
        message: "All batch fields are required."
      });
    }

    const cost = Number(purchase_cost);
    const batchQuantity = Number(quantity);
    const medicineId = Number(medicine_id);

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

    if (!Number.isInteger(batchQuantity) || batchQuantity <= 0) {
      return res.status(400).json({
        message: "Quantity must be a positive whole number."
      });
    }

    if (!Number.isFinite(Date.parse(expiry_date))) {
      return res.status(400).json({
        message: "Invalid expiry date."
      });
    }

    await client.query("BEGIN");

    const medicineResult = await client.query(
      `SELECT id
       FROM medicines
       WHERE id = $1 AND is_active = TRUE`,
      [medicineId]
    );

    if (medicineResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Active medicine not found."
      });
    }

    const purchaseResult = await client.query(
      `INSERT INTO purchases (recorded_by, notes)
       VALUES ($1, $2)
       RETURNING *`,
      [req.user.userId, notes?.trim() || null]
    );

    const purchaseId = purchaseResult.rows[0].id;

    const batchResult = await client.query(
      `INSERT INTO batches
       (medicine_id, batch_number, expiry_date, purchase_cost, quantity_on_hand)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [medicineId, batch_number.trim(), expiry_date, cost, batchQuantity]
    );

    const batch = batchResult.rows[0];
    const batchId = batch.id;

    await client.query(
      `INSERT INTO purchase_items
       (purchase_id, batch_id, quantity, unit_cost)
       VALUES ($1, $2, $3, $4)`,
      [purchaseId, batchId, batchQuantity, cost]
    );

    await client.query(
      `INSERT INTO stock_movements
       (batch_id, movement_type, quantity_change, reason,
        reference_id, reference_type, performed_by)
       VALUES ($1, 'Purchase', $2, $3, $4, $5, $6)`,
      [
        batchId,
        batchQuantity,
        "Initial batch purchase",
        purchaseId,
        "Purchase",
        req.user.userId
      ]
    );

    await checkBatchStock(client, batchId);
    await checkBatchExpiry(client, batchId);

    // Record batch creation in audit logs
    await createAuditLog(client, {
      userId: req.user.userId,
      action: "CREATE",
      entityType: "Batch",
      entityId: batchId,
      newValues: {
        ...batch,
        purchase_id: purchaseId
      }
    });

    await client.query("COMMIT");

    return res.status(201).json({
      message: "Medicine batch registered successfully.",
      purchase: purchaseResult.rows[0],
      batch
    });

  } catch (error) {
    await client.query("ROLLBACK");

    if (error.code === "23505") {
      return res.status(409).json({
        message: "This batch number is already registered for this medicine."
      });
    }

    console.error("Batch registration error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};


// Get all batches with optional filters
export const getBatches = async (req, res) => {
  try {
    const { medicine_id, status } = req.query;

    const allowedStatuses = [
      "expired",
      "near_expiry",
      "low_stock",
      "out_of_stock"
    ];

    if (status && !allowedStatuses.includes(status)) {
      return res.status(400).json({
        message: "Invalid batch status filter."
      });
    }

    let query = `
      SELECT
        b.id,
        b.medicine_id,
        m.name AS medicine_name,
        b.batch_number,
        b.expiry_date,
        b.purchase_cost,
        b.quantity_on_hand,
        b.quantity_reserved,
        b.quantity_damaged,
        (b.quantity_on_hand - b.quantity_reserved - b.quantity_damaged)
          AS available_quantity
      FROM batches b
      JOIN medicines m ON m.id = b.medicine_id
    `;

    const values = [];
    const conditions = [];

    if (medicine_id) {
      const medicineId = Number(medicine_id);

      if (!Number.isInteger(medicineId) || medicineId <= 0) {
        return res.status(400).json({
          message: "Invalid medicine ID."
        });
      }

      values.push(medicineId);
      conditions.push(`b.medicine_id = $${values.length}`);
    }

    if (status === "expired") {
      conditions.push("b.expiry_date < CURRENT_DATE");
    }

    if (status === "near_expiry") {
      conditions.push(`
        b.expiry_date >= CURRENT_DATE
        AND b.expiry_date <= CURRENT_DATE + INTERVAL '90 days'
      `);
    }

    if (status === "low_stock") {
      conditions.push(`
        (b.quantity_on_hand - b.quantity_reserved - b.quantity_damaged) <= 10
        AND (b.quantity_on_hand - b.quantity_reserved - b.quantity_damaged) > 0
      `);
    }

    if (status === "out_of_stock") {
      conditions.push(`
        (b.quantity_on_hand - b.quantity_reserved - b.quantity_damaged) = 0
      `);
    }

    if (conditions.length > 0) {
      query += " WHERE " + conditions.join(" AND ");
    }

    query += " ORDER BY b.expiry_date ASC";

    const result = await pool.query(query, values);

    return res.status(200).json({
      count: result.rows.length,
      batches: result.rows
    });

  } catch (error) {
    console.error("Get batches error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Adjust batch stock quantity (Admin only)

export const adjustStock = async (req, res) => {
  const { id } = req.params;
  const { quantity_change, reason } = req.body;

  const batchId = Number(id);
  const adjustment = Number(quantity_change);

  if (!Number.isInteger(batchId) || batchId <= 0) {
    return res.status(400).json({
      message: "Invalid batch ID."
    });
  }

  if (
    quantity_change === undefined ||
    !Number.isInteger(adjustment) ||
    adjustment === 0
  ) {
    return res.status(400).json({
      message: "Quantity change must be a non-zero whole number."
    });
  }

  if (typeof reason !== "string" || !reason.trim()) {
    return res.status(400).json({
      message: "Adjustment reason is required."
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const batchResult = await client.query(
      `SELECT *
       FROM batches
       WHERE id = $1
       FOR UPDATE`,
      [batchId]
    );

    if (batchResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Batch not found."
      });
    }

    const batch = batchResult.rows[0];

    const newQuantity = Number(batch.quantity_on_hand) + adjustment;

    if (
      newQuantity <
      Number(batch.quantity_reserved) + Number(batch.quantity_damaged)
    ) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Adjustment would make stock lower than reserved and damaged quantities."
      });
    }

    const updateResult = await client.query(
      `UPDATE batches
       SET quantity_on_hand = $1
       WHERE id = $2
       RETURNING *`,
      [newQuantity, batchId]
    );

    const updatedBatch = updateResult.rows[0];

    await client.query(
      `INSERT INTO stock_movements
       (batch_id, movement_type, quantity_change, reason,
        reference_type, performed_by)
       VALUES ($1, 'Adjustment', $2, $3, 'Stock Adjustment', $4)`,
      [batchId, adjustment, reason.trim(), req.user.userId]
    );

    await checkBatchStock(client, batchId);
    await checkBatchExpiry(client, batchId);

    // Record stock adjustment in audit logs
    await createAuditLog(client, {
      userId: req.user.userId,
      action: "ADJUST",
      entityType: "Batch",
      entityId: batchId,
      oldValues: {
        quantity_on_hand: batch.quantity_on_hand,
        quantity_reserved: batch.quantity_reserved,
        quantity_damaged: batch.quantity_damaged
      },
      newValues: {
        quantity_on_hand: updatedBatch.quantity_on_hand,
        quantity_reserved: updatedBatch.quantity_reserved,
        quantity_damaged: updatedBatch.quantity_damaged,
        adjustment_reason: reason.trim(),
        quantity_change: adjustment
      }
    });

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Stock adjusted successfully.",
      batch: updatedBatch
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Stock adjustment error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};


// Mark batch stock as damaged (Admin only)

export const markDamagedStock = async (req, res) => {
  const { id } = req.params;
  const { quantity, reason } = req.body;

  const batchId = Number(id);
  const damagedQuantity = Number(quantity);

  if (!Number.isInteger(batchId) || batchId <= 0) {
    return res.status(400).json({
      message: "Invalid batch ID."
    });
  }

  if (
    quantity === undefined ||
    !Number.isInteger(damagedQuantity) ||
    damagedQuantity <= 0
  ) {
    return res.status(400).json({
      message: "Damaged quantity must be a positive whole number."
    });
  }

  if (typeof reason !== "string" || !reason.trim()) {
    return res.status(400).json({
      message: "Damage reason is required."
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const batchResult = await client.query(
      `SELECT *
       FROM batches
       WHERE id = $1
       FOR UPDATE`,
      [batchId]
    );

    if (batchResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Batch not found."
      });
    }

    const batch = batchResult.rows[0];

    const availableQuantity =
      Number(batch.quantity_on_hand) -
      Number(batch.quantity_reserved) -
      Number(batch.quantity_damaged);

    if (damagedQuantity > availableQuantity) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Damaged quantity cannot exceed available stock."
      });
    }

    const newQuantityDamaged =
      Number(batch.quantity_damaged) + damagedQuantity;

    const updateResult = await client.query(
      `UPDATE batches
       SET quantity_damaged = $1
       WHERE id = $2
       RETURNING *`,
      [newQuantityDamaged, batchId]
    );

    const updatedBatch = updateResult.rows[0];

    await client.query(
      `INSERT INTO stock_movements
       (batch_id, movement_type, quantity_change, reason,
        reference_type, performed_by)
       VALUES ($1, 'Damage', $2, $3, 'Stock Damage', $4)`,
      [batchId, -damagedQuantity, reason.trim(), req.user.userId]
    );

    await checkBatchStock(client, batchId);

    // Record damaged stock action in audit logs
    await createAuditLog(client, {
      userId: req.user.userId,
      action: "MARK_DAMAGED",
      entityType: "Batch",
      entityId: batchId,
      oldValues: {
        quantity_damaged: batch.quantity_damaged,
        quantity_on_hand: batch.quantity_on_hand,
        quantity_reserved: batch.quantity_reserved
      },
      newValues: {
        quantity_damaged: updatedBatch.quantity_damaged,
        quantity_on_hand: updatedBatch.quantity_on_hand,
        quantity_reserved: updatedBatch.quantity_reserved,
        damaged_quantity_added: damagedQuantity,
        damage_reason: reason.trim()
      }
    });

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Batch stock marked as damaged successfully.",
      batch: updatedBatch
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Mark damaged stock error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};

// Reserve batch stock

export const reserveStock = async (req, res) => {
  const client = await pool.connect();

  try {
    const batchId = Number(req.params.id);
    const { quantity } = req.body;

    if (!Number.isInteger(batchId) || batchId <= 0) {
      return res.status(400).json({
        message: "Invalid batch ID."
      });
    }

    if (!Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({
        message: "Quantity must be a positive integer."
      });
    }

    await client.query("BEGIN");

    const batchResult = await client.query(
      `SELECT *
       FROM batches
       WHERE id = $1
       FOR UPDATE`,
      [batchId]
    );

    if (batchResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Batch not found."
      });
    }

    const batch = batchResult.rows[0];

    const availableQuantity =
      Number(batch.quantity_on_hand) -
      Number(batch.quantity_reserved) -
      Number(batch.quantity_damaged);

    if (quantity > availableQuantity) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Insufficient available stock.",
        available_quantity: availableQuantity
      });
    }

    const newReservedQuantity =
      Number(batch.quantity_reserved) + quantity;

    const updatedBatch = await client.query(
      `UPDATE batches
       SET quantity_reserved = $1
       WHERE id = $2
       RETURNING *`,
      [newReservedQuantity, batchId]
    );
    await checkBatchStock(client, batchId);
    await client.query(
      `INSERT INTO stock_movements
       (batch_id, movement_type, quantity_change, reason,
        reference_type, performed_by)
       VALUES ($1, 'Reservation', $2, $3, 'Stock Reservation', $4)`,
      [
        batchId,
        quantity,
        "Stock reserved for held sale",
        req.user.userId
      ]
    );

    // Record stock reservation in audit logs
    await createAuditLog(client, {
      userId: req.user.userId,
      action: "RESERVE_STOCK",
      entityType: "Batch",
      entityId: batchId,
      oldValues: {
        quantity_on_hand: Number(batch.quantity_on_hand),
        quantity_reserved: Number(batch.quantity_reserved),
        quantity_damaged: Number(batch.quantity_damaged)
      },
      newValues: {
        quantity_on_hand: Number(updatedBatch.rows[0].quantity_on_hand),
        quantity_reserved: Number(updatedBatch.rows[0].quantity_reserved),
        quantity_damaged: Number(updatedBatch.rows[0].quantity_damaged),
        quantity_reserved_added: quantity
      }
    });

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Stock reserved successfully.",
      batch: updatedBatch.rows[0],
      available_quantity: availableQuantity - quantity
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Reserve stock error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};

// Release reserved batch stock

export const releaseStock = async (req, res) => {
  const client = await pool.connect();

  try {
    const batchId = Number(req.params.id);
    const { quantity } = req.body;

    if (!Number.isInteger(batchId) || batchId <= 0) {
      return res.status(400).json({
        message: "Invalid batch ID."
      });
    }

    if (!Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({
        message: "Quantity must be a positive integer."
      });
    }

    await client.query("BEGIN");

    const batchResult = await client.query(
      `SELECT *
       FROM batches
       WHERE id = $1
       FOR UPDATE`,
      [batchId]
    );

    if (batchResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Batch not found."
      });
    }

    const batch = batchResult.rows[0];
    const reservedQuantity = Number(batch.quantity_reserved);

    if (quantity > reservedQuantity) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Cannot release more stock than the reserved quantity.",
        reserved_quantity: reservedQuantity
      });
    }

    const newReservedQuantity = reservedQuantity - quantity;

    const updatedBatch = await client.query(
      `UPDATE batches
       SET quantity_reserved = $1
       WHERE id = $2
       RETURNING *`,
      [newReservedQuantity, batchId]
    );

    await client.query(
      `INSERT INTO stock_movements
       (batch_id, movement_type, quantity_change, reason,
        reference_type, performed_by)
       VALUES ($1, 'Reservation Release', $2, $3, 'Stock Reservation Release', $4)`,
      [
        batchId,
        -quantity,
        "Reserved stock released",
        req.user.userId
      ]
    );

    // Record stock release in audit logs
    await createAuditLog(client, {
      userId: req.user.userId,
      action: "RELEASE_STOCK",
      entityType: "Batch",
      entityId: batchId,
      oldValues: {
        quantity_on_hand: Number(batch.quantity_on_hand),
        quantity_reserved: reservedQuantity,
        quantity_damaged: Number(batch.quantity_damaged)
      },
      newValues: {
        quantity_on_hand: Number(updatedBatch.rows[0].quantity_on_hand),
        quantity_reserved: Number(updatedBatch.rows[0].quantity_reserved),
        quantity_damaged: Number(updatedBatch.rows[0].quantity_damaged),
        quantity_released: quantity
      }
    });

    await client.query("COMMIT");

    const availableQuantity =
      Number(batch.quantity_on_hand) -
      newReservedQuantity -
      Number(batch.quantity_damaged);

    return res.status(200).json({
      message: "Reserved stock released successfully.",
      batch: updatedBatch.rows[0],
      available_quantity: availableQuantity
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Release stock error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};
