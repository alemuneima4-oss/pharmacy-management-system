
import pool from "../config/db.js";

// Cashier submits a sale reversal request
export const createReversalRequest = async (req, res) => {
  try {
    const { sale_id, reason } = req.body;
    const userId = req.user.userId;

    if (!sale_id || !reason) {
      return res.status(400).json({
        message: "Sale ID and reason are required."
      });
    }

    const saleId = Number(sale_id);

    if (!Number.isInteger(saleId) || saleId <= 0) {
      return res.status(400).json({
        message: "Invalid sale ID."
      });
    }

    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        message: "Please provide a valid reason."
      });
    }

    const saleResult = await pool.query(
      `SELECT id, cashier_id, status
       FROM sales
       WHERE id = $1`,
      [saleId]
    );

    if (saleResult.rows.length === 0) {
      return res.status(404).json({
        message: "Sale not found."
      });
    }

    const sale = saleResult.rows[0];

    if (sale.cashier_id !== String(userId)) {
      return res.status(403).json({
        message: "You can only request reversal of your own sales."
      });
    }

    if (sale.status !== "Completed") {
      return res.status(400).json({
        message: "Only completed sales can be reversed."
      });
    }

    const existingRequest = await pool.query(
      `SELECT id
       FROM sale_reversal_requests
       WHERE sale_id = $1
         AND status = 'Pending'`,
      [saleId]
    );

    if (existingRequest.rows.length > 0) {
      return res.status(409).json({
        message: "This sale already has a pending reversal request."
      });
    }

    const result = await pool.query(
      `INSERT INTO sale_reversal_requests (
         sale_id,
         requested_by,
         reason
       )
       VALUES ($1, $2, $3)
       RETURNING *`,
      [saleId, userId, reason.trim()]
    );

    return res.status(201).json({
      message: "Sale reversal request submitted successfully.",
      reversalRequest: result.rows[0]
    });

  } catch (error) {
    console.error("Create reversal request error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// View sale reversal requests
export const getReversalRequests = async (req, res) => {
  try {
    const userRole = req.user.role;
    const userId = req.user.userId;

    let query = `
      SELECT
        rr.id,
        rr.sale_id,
        s.receipt_number,
        rr.requested_by,
        u.full_name AS cashier_name,
        rr.reason,
        rr.status,
        rr.reviewed_by,
        reviewer.full_name AS reviewer_name,
        rr.reviewed_at,
        rr.admin_note,
        rr.created_at
      FROM sale_reversal_requests rr
      JOIN sales s ON s.id = rr.sale_id
      JOIN users u ON u.id = rr.requested_by
      LEFT JOIN users reviewer ON reviewer.id = rr.reviewed_by
      WHERE 1 = 1
    `;

    const values = [];

    // Cashiers can only view their own requests
    if (userRole === "Cashier") {
      values.push(userId);
      query += ` AND rr.requested_by = $${values.length}`;
    }

    query += " ORDER BY rr.created_at DESC, rr.id DESC";

    const result = await pool.query(query, values);

    return res.status(200).json({
      count: result.rows.length,
      reversalRequests: result.rows
    });

  } catch (error) {
    console.error("Get reversal requests error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin approves or rejects a sale reversal request
export const reviewReversalRequest = async (req, res) => {
  try {
    const requestId = Number(req.params.id);
    const { decision, admin_note } = req.body;
    const adminId = req.user.userId;

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "Invalid reversal request ID."
      });
    }

    if (!["Approved", "Rejected"].includes(decision)) {
      return res.status(400).json({
        message: "Decision must be Approved or Rejected."
      });
    }

    if (
      admin_note !== undefined &&
      (typeof admin_note !== "string" || admin_note.length > 1000)
    ) {
      return res.status(400).json({
        message: "Admin note must be text with a maximum of 1000 characters."
      });
    }

    const result = await pool.query(
      `UPDATE sale_reversal_requests
       SET status = $1,
           reviewed_by = $2,
           reviewed_at = CURRENT_TIMESTAMP,
           admin_note = $3
       WHERE id = $4
         AND status = 'Pending'
       RETURNING *`,
      [decision, adminId, admin_note?.trim() || null, requestId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Pending reversal request not found."
      });
    }

    return res.status(200).json({
      message: `Sale reversal request ${decision.toLowerCase()} successfully.`,
      reversalRequest: result.rows[0]
    });

  } catch (error) {
    console.error("Review reversal request error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin processes an approved sale reversal

export const processReversal = async (req, res) => {
  const client = await pool.connect();

  try {
    const requestId = Number(req.params.id);
    const { refund_method } = req.body;
    const adminId = req.user.userId;

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "Invalid reversal request ID."
      });
    }

    if (!["Cash", "Digital"].includes(refund_method)) {
      return res.status(400).json({
        message: "Refund method must be Cash or Digital."
      });
    }

    await client.query("BEGIN");

    // Retrieve and lock the approved reversal request
    const requestResult = await client.query(
      `SELECT *
       FROM sale_reversal_requests
       WHERE id = $1
       FOR UPDATE`,
      [requestId]
    );

    if (requestResult.rows.length === 0) {
      throw new Error("Reversal request not found.");
    }

    const reversalRequest = requestResult.rows[0];

    if (reversalRequest.status !== "Approved") {
      throw new Error("Only approved reversal requests can be processed.");
    }

    // Retrieve and lock the original sale
    const saleResult = await client.query(
      `SELECT *
       FROM sales
       WHERE id = $1
       FOR UPDATE`,
      [reversalRequest.sale_id]
    );

    if (
      saleResult.rows.length === 0 ||
      saleResult.rows[0].status !== "Completed"
    ) {
      throw new Error("Only completed sales can be reversed.");
    }

    const sale = saleResult.rows[0];

    // Retrieve original sale items and lock their batches
    const itemsResult = await client.query(
      `SELECT
         si.id AS sale_item_id,
         si.batch_id,
         si.medicine_id,
         si.quantity,
         si.unit_price,
         b.batch_number,
         b.expiry_date
       FROM sale_items si
       JOIN batches b ON b.id = si.batch_id
       WHERE si.sale_id = $1
       ORDER BY si.id
       FOR UPDATE OF b`,
      [reversalRequest.sale_id]
    );

    if (itemsResult.rows.length === 0) {
      throw new Error("No sale items were found.");
    }

    // Verify that all original batches are still valid
    for (const item of itemsResult.rows) {
      const expiryResult = await client.query(
        `SELECT expiry_date >= CURRENT_DATE AS is_valid
         FROM batches
         WHERE id = $1`,
        [item.batch_id]
      );

      if (!expiryResult.rows[0].is_valid) {
        throw new Error(
          `Cannot reverse sale because batch ${item.batch_number} has expired.`
        );
      }
    }

    // Create the full refund record
    const returnResult = await client.query(
      `INSERT INTO returns (
         sale_id,
         processed_by,
         reason,
         total_refund,
         refund_method
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        reversalRequest.sale_id,
        adminId,
        `Full sale reversal: ${reversalRequest.reason}`,
        sale.total_amount,
        refund_method
      ]
    );

    const returnId = returnResult.rows[0].id;

    // Restore stock and record each returned item
    for (const item of itemsResult.rows) {

      await client.query(
        `UPDATE batches
         SET quantity_on_hand = quantity_on_hand + $1
         WHERE id = $2`,
        [item.quantity, item.batch_id]
      );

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
         VALUES ($1, 'Reversal', $2, $3, $4, 'Sale Reversal', $5)`,
        [
          item.batch_id,
          item.quantity,
          "Stock restored after sale reversal",
          requestId,
          adminId
        ]
      );

      // Record the returned sale item
      await client.query(
        `INSERT INTO return_items (
           return_id,
           sale_item_id,
           batch_id,
           quantity,
           refund_unit_price
         )
         VALUES ($1, $2, $3, $4, $5)`,
        [
          returnId,
          item.sale_item_id,
          item.batch_id,
          item.quantity,
          item.unit_price
        ]
      );
    }

    // Mark the original sale as reversed
    await client.query(
      `UPDATE sales
       SET status = 'Reversed'
       WHERE id = $1`,
      [reversalRequest.sale_id]
    );

    // Mark the reversal request as processed
    const processedResult = await client.query(
      `UPDATE sale_reversal_requests
       SET status = 'Processed',
           refund_method = $1
       WHERE id = $2
       RETURNING *`,
      [refund_method, requestId]
    );

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Sale reversal processed successfully. Refund recorded and stock restored.",
      reversalRequest: processedResult.rows[0],
      sale_id: reversalRequest.sale_id,
      return_id: returnId,
      total_refund: sale.total_amount,
      refund_method,
      restored_items: itemsResult.rows.length
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Process reversal error:", error);

    const knownErrors = [
      "Reversal request not found.",
      "Only approved reversal requests can be processed.",
      "Only completed sales can be reversed.",
      "No sale items were found."
    ];

    if (
      knownErrors.includes(error.message) ||
      error.message.startsWith("Cannot reverse sale")
    ) {
      return res.status(400).json({
        message: error.message
      });
    }

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};
