
import pool from "../config/db.js";
import { checkBatchStock } from "../services/notificationService.js";

// Cashier submits a refund request
export const createRefundRequest = async (req, res) => {
  try {
    const { sale_id, reason, requested_amount } = req.body;
    const userId = req.user.userId;

    if (!sale_id || !reason || !requested_amount) {
      return res.status(400).json({
        message: "Sale ID, reason, and requested amount are required."
      });
    }

    const saleId = Number(sale_id);
    const amount = Number(requested_amount);

    if (!Number.isInteger(saleId) || saleId <= 0) {
      return res.status(400).json({
        message: "Invalid sale ID."
      });
    }

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({
        message: "Requested amount must be greater than zero."
      });
    }

    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        message: "Please provide a valid reason."
      });
    }

    const saleResult = await pool.query(
      `SELECT id, cashier_id, total_amount, status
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
        message: "You can only request refunds for your own sales."
      });
    }

    if (!["Completed", "Corrected"].includes(sale.status)) {
  return res.status(400).json({
    message: "Refund requests can only be submitted for completed or partially returned sales."
  });
}

    if (amount > Number(sale.total_amount)) {
      return res.status(400).json({
        message: "Requested refund cannot exceed the original sale amount."
      });
    }

    const existingRequest = await pool.query(
      `SELECT id
       FROM refund_requests
       WHERE sale_id = $1
         AND status = 'Pending'`,
      [saleId]
    );

    if (existingRequest.rows.length > 0) {
      return res.status(409).json({
        message: "This sale already has a pending refund request."
      });
    }

    const result = await pool.query(
      `INSERT INTO refund_requests (
         sale_id,
         requested_by,
         reason,
         requested_amount
       )
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [saleId, userId, reason.trim(), amount]
    );

    return res.status(201).json({
      message: "Refund request submitted successfully.",
      refundRequest: result.rows[0]
    });

  } catch (error) {
    console.error("Create refund request error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// View refund requests
export const getRefundRequests = async (req, res) => {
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
        rr.requested_amount,
        rr.status,
        rr.reviewed_by,
        reviewer.full_name AS reviewer_name,
        rr.reviewed_at,
        rr.admin_note,
        rr.created_at
      FROM refund_requests rr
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
      refundRequests: result.rows
    });

  } catch (error) {
    console.error("Get refund requests error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin approves or rejects a refund request
export const reviewRefundRequest = async (req, res) => {
  try {
    const requestId = Number(req.params.id);
    const { decision, admin_note } = req.body;
    const adminId = req.user.userId;

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "Invalid refund request ID."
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
      `UPDATE refund_requests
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
        message: "Pending refund request not found."
      });
    }

    return res.status(200).json({
      message: `Refund request ${decision.toLowerCase()} successfully.`,
      refundRequest: result.rows[0]
    });

  } catch (error) {
    console.error("Review refund request error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin processes an approved refund and restores returned stock
export const processRefund = async (req, res) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const requestId = Number(req.params.id);
    const { items, refund_method } = req.body;
    const adminId = req.user.userId;

    if (!Number.isInteger(requestId) || requestId <= 0) {
      return res.status(400).json({
        message: "Invalid refund request ID."
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "At least one returned item is required."
      });
    }

    if (!["Cash", "Digital"].includes(refund_method)) {
      return res.status(400).json({
        message: "Refund method must be Cash or Digital."
      });
    }

    const seenItems = new Set();

    for (const item of items) {
      const itemId = Number(item.sale_item_id);
      const quantity = Number(item.quantity);

      if (
        !Number.isInteger(itemId) ||
        itemId <= 0 ||
        !Number.isInteger(quantity) ||
        quantity <= 0 ||
        seenItems.has(itemId)
      ) {
        return res.status(400).json({
          message: "Each item must have a unique valid sale item ID and positive integer quantity."
        });
      }

      seenItems.add(itemId);
    }

    await client.query("BEGIN");
    transactionStarted = true;

    // Lock the refund request
    const requestResult = await client.query(
      `SELECT
         rr.id,
         rr.sale_id,
         rr.reason,
         rr.requested_amount,
         rr.status
       FROM refund_requests rr
       WHERE rr.id = $1
       FOR UPDATE`,
      [requestId]
    );

    if (requestResult.rows.length === 0) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(404).json({
        message: "Refund request not found."
      });
    }

    const refundRequest = requestResult.rows[0];

    if (refundRequest.status !== "Approved") {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "Only approved refund requests can be processed."
      });
    }

    const returnedItems = [];
    let totalRefundCents = 0;

    // Validate each returned item
    for (const item of items) {
      const saleItemId = Number(item.sale_item_id);
      const quantity = Number(item.quantity);

      const saleItemResult = await client.query(
        `SELECT
           id,
           batch_id,
           quantity,
           unit_price
         FROM sale_items
         WHERE id = $1 AND sale_id = $2
         FOR UPDATE`,
        [saleItemId, refundRequest.sale_id]
      );

      if (saleItemResult.rows.length === 0) {
        await client.query("ROLLBACK");
        transactionStarted = false;

        return res.status(400).json({
          message: `Sale item ${saleItemId} does not belong to this sale.`
        });
      }

      const saleItem = saleItemResult.rows[0];

      const previousReturns = await client.query(
        `SELECT COALESCE(SUM(quantity), 0) AS returned_quantity
         FROM return_items
         WHERE sale_item_id = $1`,
        [saleItemId]
      );

      const alreadyReturned = Number(
        previousReturns.rows[0].returned_quantity
      );

      const remaining = Number(saleItem.quantity) - alreadyReturned;

      if (quantity > remaining) {
        await client.query("ROLLBACK");
        transactionStarted = false;

        return res.status(400).json({
          message: `Only ${remaining} unit(s) remain returnable for sale item ${saleItemId}.`
        });
      }

      const unitPriceCents = Math.round(
        Number(saleItem.unit_price) * 100
      );

      const lineRefundCents = unitPriceCents * quantity;

      totalRefundCents += lineRefundCents;

      returnedItems.push({
        saleItemId,
        batchId: saleItem.batch_id,
        quantity,
        unitPrice: saleItem.unit_price,
        lineRefundCents
      });
    }

    // Refund must exactly match the approved amount
    const approvedAmountCents = Math.round(
      Number(refundRequest.requested_amount) * 100
    );

    if (totalRefundCents !== approvedAmountCents) {
      await client.query("ROLLBACK");
      transactionStarted = false;

      return res.status(400).json({
        message: "The returned items total must exactly match the approved refund amount.",
        calculated_refund: (totalRefundCents / 100).toFixed(2),
        approved_refund: (approvedAmountCents / 100).toFixed(2)
      });
    }

    const totalRefund = (totalRefundCents / 100).toFixed(2);

    // Create the return record
    const returnResult = await client.query(
      `INSERT INTO returns (
         sale_id,
         processed_by,
         return_date,
         reason,
         total_refund,
         refund_method
       )
       VALUES ($1, $2, CURRENT_TIMESTAMP, $3, $4, $5)
       RETURNING *`,
      [
        refundRequest.sale_id,
        adminId,
        refundRequest.reason,
        totalRefund,
        refund_method
      ]
    );

    const returnRecord = returnResult.rows[0];

    // Restore each item to its original batch
    for (const item of returnedItems) {
      const batchResult = await client.query(
        `UPDATE batches
         SET quantity_on_hand = quantity_on_hand + $1
         WHERE id = $2
           AND expiry_date >= CURRENT_DATE
         RETURNING id`,
        [item.quantity, item.batchId]
      );

      if (batchResult.rows.length === 0) {
        throw new Error(
          `Batch ${item.batchId} is missing or expired. Returned stock cannot be made sellable.`
        );
      }

      await checkBatchStock(client, item.batchId);

      // Record the returned item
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
          returnRecord.id,
          item.saleItemId,
          item.batchId,
          item.quantity,
          item.unitPrice
        ]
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
         VALUES ($1, 'Return', $2, $3, $4, 'Return', $5)`,
        [
          item.batchId,
          item.quantity,
          "Accepted customer return",
          returnRecord.id,
          adminId
        ]
      );
    }
    
    // Check whether all items from the original sale have been returned
    const returnStatusResult = await client.query(
      `SELECT NOT EXISTS (
         SELECT 1
         FROM sale_items si
         WHERE si.sale_id = $1
           AND si.quantity > (
             SELECT COALESCE(SUM(ri.quantity), 0)
             FROM return_items ri
             WHERE ri.sale_item_id = si.id
           )
       ) AS fully_returned`,
      [refundRequest.sale_id]
    );

    const fullyReturned = returnStatusResult.rows[0].fully_returned;

    // Update the original sale status
    await client.query(
      `UPDATE sales
       SET status = $1
       WHERE id = $2`,
      [
        fullyReturned ? "Reversed" : "Corrected",
        refundRequest.sale_id
      ]
    );

    // Mark the refund request as processed
    await client.query(
      `UPDATE refund_requests
       SET status = 'Processed'
       WHERE id = $1`,
      [requestId]
    );


    await client.query("COMMIT");
    transactionStarted = false;

    return res.status(200).json({
      message: "Refund processed and returned stock restored successfully.",
      return: returnRecord,
      returned_items: returnedItems.map(item => ({
        sale_item_id: item.saleItemId,
        batch_id: item.batchId,
        quantity: item.quantity,
        refund_amount: (item.lineRefundCents / 100).toFixed(2)
      })),
      total_refund: totalRefund,
      refund_method
    });

  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK");
    }

    console.error("Process refund error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred while processing the refund."
    });

  } finally {
    client.release();
  }
};

