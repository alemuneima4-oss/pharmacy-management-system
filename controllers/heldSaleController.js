
import pool from "../config/db.js";
import { checkBatchStock } from "../services/notificationService.js";

// Create a held sale and reserve its stock
export const createHeldSale = async (req, res) => {
  const client = await pool.connect();

  try {
    const { items } = req.body;
    const userId = req.user.userId;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "At least one medicine item is required."
      });
    }

    for (const item of items) {
      if (
        !Number.isInteger(Number(item.medicine_id)) ||
        Number(item.medicine_id) <= 0 ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0
      ) {
        return res.status(400).json({
          message: "Each item must have a valid medicine ID and positive integer quantity."
        });
      }
    }

    await client.query("BEGIN");

    // Create the held sale
    const saleResult = await client.query(
      `INSERT INTO held_sales
       (created_by, assigned_to, status)
       VALUES ($1, $1, 'Held')
       RETURNING *`,
      [userId]
    );

    const heldSale = saleResult.rows[0];
    const reservedItems = [];

    // Process each requested medicine
    for (const item of items) {
      const medicineId = Number(item.medicine_id);
      let remainingQuantity = item.quantity;

      // Check that the medicine exists and is active
      const medicineResult = await client.query(
        `SELECT id, selling_price
         FROM medicines
         WHERE id = $1 AND is_active = TRUE`,
        [medicineId]
      );

      if (medicineResult.rows.length === 0) {
        throw new Error(`Medicine ${medicineId} does not exist or is inactive.`);
      }

      const unitPrice = Number(medicineResult.rows[0].selling_price);

      // Find available batches using FEFO
      const batchResult = await client.query(
        `SELECT *,
                quantity_on_hand - quantity_reserved - quantity_damaged
                AS available_quantity
         FROM batches
         WHERE medicine_id = $1
           AND expiry_date >= CURRENT_DATE
           AND quantity_on_hand - quantity_reserved - quantity_damaged > 0
         ORDER BY expiry_date ASC, id ASC
         FOR UPDATE`,
        [medicineId]
      );

      for (const batch of batchResult.rows) {
        if (remainingQuantity === 0) break;

        const available = Number(batch.available_quantity);
        const quantityToReserve = Math.min(
          remainingQuantity,
          available
        );

        // Create held-sale item
        const heldItemResult = await client.query(
          `INSERT INTO held_sale_items
           (held_sale_id, medicine_id, batch_id, quantity, unit_price)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [
            heldSale.id,
            medicineId,
            batch.id,
            quantityToReserve,
            unitPrice
          ]
        );

        // Increase reserved stock
        await client.query(
          `UPDATE batches
           SET quantity_reserved = quantity_reserved + $1
           WHERE id = $2`,
          [quantityToReserve, batch.id]
        );

        // Record stock movement
        await client.query(
          `INSERT INTO stock_movements
           (batch_id, movement_type, quantity_change, reason,
            reference_id, reference_type, performed_by)
           VALUES ($1, 'Reservation', $2, $3, $4, $5, $6)`,
          [
            batch.id,
            quantityToReserve,
            "Stock reserved for held sale",
            heldSale.id,
            "Held Sale",
            userId
          ]
        );

        reservedItems.push(heldItemResult.rows[0]);

        remainingQuantity -= quantityToReserve;
      }

      if (remainingQuantity > 0) {
        throw new Error(
          `Insufficient available stock for medicine ${medicineId}.`
        );
      }
    }

    await client.query("COMMIT");

    return res.status(201).json({
      message: "Held sale created and stock reserved successfully.",
      heldSale,
      items: reservedItems
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Create held sale error:", error);

    const isValidationError =
      error.message.startsWith("Medicine ") ||
      error.message.startsWith("Insufficient available stock");

    return res.status(isValidationError ? 400 : 500).json({
      message: isValidationError
        ? error.message
        : "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};

// Get held sales
export const getHeldSales = async (req, res) => {
  try {
    const userId = req.user.userId;
    const userRole = req.user.role;

    let query = `
      SELECT
        hs.id,
        hs.created_by,
        creator.full_name AS created_by_name,
        hs.assigned_to,
        assignee.full_name AS assigned_to_name,
        hs.status,
        hs.held_at,
        COUNT(hsi.id) AS total_items,
        COALESCE(SUM(hsi.quantity * hsi.unit_price), 0) AS total_amount
      FROM held_sales hs
      JOIN users creator ON creator.id = hs.created_by
      JOIN users assignee ON assignee.id = hs.assigned_to
      LEFT JOIN held_sale_items hsi ON hsi.held_sale_id = hs.id
    `;

    const values = [];

    // Cashiers can only see their own assigned held sales
    if (userRole === "Cashier") {
      values.push(userId);
      query += ` WHERE hs.assigned_to = $1`;
    }

    query += `
      GROUP BY
        hs.id,
        creator.full_name,
        assignee.full_name
      ORDER BY hs.held_at DESC
    `;

    const result = await pool.query(query, values);

    return res.status(200).json({
      count: result.rows.length,
      heldSales: result.rows
    });

  } catch (error) {
    console.error("Get held sales error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};

// Get details of one held sale
export const getHeldSaleById = async (req, res) => {
  try {
    const heldSaleId = Number(req.params.id);
    const userId = req.user.userId;
    const userRole = req.user.role;

    if (!Number.isInteger(heldSaleId) || heldSaleId <= 0) {
      return res.status(400).json({
        message: "Invalid held sale ID."
      });
    }

    let query = `
      SELECT
        hs.id,
        hs.created_by,
        creator.full_name AS created_by_name,
        hs.assigned_to,
        assignee.full_name AS assigned_to_name,
        hs.status,
        hs.held_at,
        hsi.id AS item_id,
        hsi.medicine_id,
        m.name AS medicine_name,
        hsi.batch_id,
        b.batch_number,
        hsi.quantity,
        hsi.unit_price,
        (hsi.quantity * hsi.unit_price) AS line_total
      FROM held_sales hs
      JOIN users creator ON creator.id = hs.created_by
      JOIN users assignee ON assignee.id = hs.assigned_to
      LEFT JOIN held_sale_items hsi ON hsi.held_sale_id = hs.id
      LEFT JOIN medicines m ON m.id = hsi.medicine_id
      LEFT JOIN batches b ON b.id = hsi.batch_id
      WHERE hs.id = $1
    `;

    const values = [heldSaleId];

    // Cashiers can only view held sales assigned to them
    if (userRole === "Cashier") {
      values.push(userId);
      query += ` AND hs.assigned_to = $2`;
    }

    const result = await pool.query(query, values);

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Held sale not found."
      });
    }

    const firstRow = result.rows[0];

    const items = result.rows
      .filter(row => row.item_id !== null)
      .map(row => ({
        id: row.item_id,
        medicine_id: row.medicine_id,
        medicine_name: row.medicine_name,
        batch_id: row.batch_id,
        batch_number: row.batch_number,
        quantity: row.quantity,
        unit_price: row.unit_price,
        line_total: row.line_total
      }));

    const totalAmount = items.reduce(
      (total, item) =>
        total + Number(item.line_total),
      0
    );

    return res.status(200).json({
      heldSale: {
        id: firstRow.id,
        created_by: firstRow.created_by,
        created_by_name: firstRow.created_by_name,
        assigned_to: firstRow.assigned_to,
        assigned_to_name: firstRow.assigned_to_name,
        status: firstRow.status,
        held_at: firstRow.held_at,
        items,
        total_amount: totalAmount.toFixed(2)
      }
    });

  } catch (error) {
    console.error("Get held sale details error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Cancel a held sale and release its reserved stock
export const cancelHeldSale = async (req, res) => {
  const client = await pool.connect();

  try {
    const heldSaleId = Number(req.params.id);
    const userId = req.user.userId;

    if (!Number.isInteger(heldSaleId) || heldSaleId <= 0) {
      return res.status(400).json({
        message: "Invalid held sale ID."
      });
    }

    await client.query("BEGIN");

    // Lock the held sale
    const saleResult = await client.query(
      `SELECT *
       FROM held_sales
       WHERE id = $1
       FOR UPDATE`,
      [heldSaleId]
    );

    if (saleResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Held sale not found."
      });
    }

    const heldSale = saleResult.rows[0];

    // Only the assigned cashier or an Admin can cancel
    if (
      req.user.role !== "Admin" &&
      Number(heldSale.assigned_to) !== Number(userId)
    ) {
      await client.query("ROLLBACK");

      return res.status(403).json({
        message: "You cannot cancel this held sale."
      });
    }

    if (heldSale.status !== "Held") {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Only held sales can be cancelled."
      });
    }

    // Get all items in the held sale
    const itemsResult = await client.query(
      `SELECT *
       FROM held_sale_items
       WHERE held_sale_id = $1`,
      [heldSaleId]
    );

    // Release reserved stock for each item
    for (const item of itemsResult.rows) {
      const batchResult = await client.query(
        `SELECT *
         FROM batches
         WHERE id = $1
         FOR UPDATE`,
        [item.batch_id]
      );

      if (batchResult.rows.length === 0) {
        throw new Error(
          `Batch ${item.batch_id} not found.`
        );
      }

      const batch = batchResult.rows[0];

      if (Number(batch.quantity_reserved) < Number(item.quantity)) {
        throw new Error(
          `Reserved stock is insufficient for batch ${item.batch_id}.`
        );
      }

      await client.query(
        `UPDATE batches
         SET quantity_reserved = quantity_reserved - $1
         WHERE id = $2`,
        [item.quantity, item.batch_id]
      );

      await client.query(
        `INSERT INTO stock_movements
         (batch_id, movement_type, quantity_change, reason,
          reference_id, reference_type, performed_by)
         VALUES ($1, 'Reservation Release', $2, $3, $4, $5, $6)`,
        [
          item.batch_id,
          -Number(item.quantity),
          "Reserved stock released because held sale was cancelled",
          heldSaleId,
          "Held Sale",
          userId
        ]
      );
    }

    // Update held sale status
    const updatedSale = await client.query(
      `UPDATE held_sales
       SET status = 'Cancelled'
       WHERE id = $1
       RETURNING *`,
      [heldSaleId]
    );

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Held sale cancelled and reserved stock released successfully.",
      heldSale: updatedSale.rows[0]
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Cancel held sale error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};


// Transfer a held sale to another cashier
export const transferHeldSale = async (req, res) => {
  const client = await pool.connect();

  try {
    const heldSaleId = Number(req.params.id);
    const { new_cashier_id } = req.body;
    const adminId = req.user.userId;

    if (!Number.isInteger(heldSaleId) || heldSaleId <= 0) {
      return res.status(400).json({
        message: "Invalid held sale ID."
      });
    }

    if (
      !Number.isInteger(Number(new_cashier_id)) ||
      Number(new_cashier_id) <= 0
    ) {
      return res.status(400).json({
        message: "A valid new cashier ID is required."
      });
    }

    await client.query("BEGIN");

    // Find and lock the held sale
    const saleResult = await client.query(
      `SELECT *
       FROM held_sales
       WHERE id = $1
       FOR UPDATE`,
      [heldSaleId]
    );

    if (saleResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Held sale not found."
      });
    }

    const heldSale = saleResult.rows[0];

    if (heldSale.status !== "Held") {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Only active held sales can be transferred."
      });
    }

    const previousCashierId = Number(heldSale.assigned_to);
    const newCashierId = Number(new_cashier_id);

    if (previousCashierId === newCashierId) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "The held sale is already assigned to this cashier."
      });
    }

    // Verify that the new user is an active cashier
    const cashierResult = await client.query(
      `SELECT u.id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE u.id = $1
         AND r.name = 'Cashier'
         AND u.is_active = TRUE`,
      [newCashierId]
    );

    if (cashierResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "The selected user is not an active cashier."
      });
    }

    // Update the held sale assignment
    const updatedSale = await client.query(
      `UPDATE held_sales
       SET assigned_to = $1,
           transferred_by = $2,
           transferred_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [newCashierId, adminId, heldSaleId]
    );

    // Record the transfer history
    await client.query(
      `INSERT INTO held_sale_transfers
       (held_sale_id, transferred_from, transferred_to, transferred_by)
       VALUES ($1, $2, $3, $4)`,
      [
        heldSaleId,
        previousCashierId,
        newCashierId,
        adminId
      ]
    );

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Held sale transferred successfully.",
      heldSale: updatedSale.rows[0]
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Transfer held sale error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};


// Complete a held sale and record its payments
export const completeHeldSale = async (req, res) => {
  const client = await pool.connect();

  try {
    const heldSaleId = Number(req.params.id);
    const cashierId = req.user.userId;
    const { payments } = req.body;

    if (!Number.isInteger(heldSaleId) || heldSaleId <= 0) {
      return res.status(400).json({
        message: "Invalid held sale ID."
      });
    }

    if (!Array.isArray(payments) || payments.length === 0) {
      return res.status(400).json({
        message: "At least one payment is required."
      });
    }

    // Validate payment details
    for (const payment of payments) {
      const amount = Number(payment.amount);

      if (
        !["Cash", "Digital"].includes(payment.payment_method) ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001
      ) {
        return res.status(400).json({
          message: "Each payment must have a valid method and positive amount with at most two decimal places."
        });
      }
    }

    await client.query("BEGIN");

    // Lock the held sale
    const heldSaleResult = await client.query(
      `SELECT *
       FROM held_sales
       WHERE id = $1
       FOR UPDATE`,
      [heldSaleId]
    );

    if (heldSaleResult.rows.length === 0) {
      const error = new Error("Held sale not found.");
      error.statusCode = 404;
      throw error;
    }

    const heldSale = heldSaleResult.rows[0];

    if (heldSale.status !== "Held") {
      const error = new Error("This held sale is not active.");
      error.statusCode = 400;
      throw error;
    }

    // Only the assigned cashier can complete this sale
    if (Number(heldSale.assigned_to) !== Number(cashierId)) {
      const error = new Error(
        "You are not authorized to complete this held sale."
      );
      error.statusCode = 403;
      throw error;
    }

    // Get all held sale items
    const itemsResult = await client.query(
      `SELECT *
       FROM held_sale_items
       WHERE held_sale_id = $1
       ORDER BY batch_id ASC`,
      [heldSaleId]
    );

    const items = itemsResult.rows;

    if (items.length === 0) {
      const error = new Error("This held sale has no items.");
      error.statusCode = 400;
      throw error;
    }

    // Calculate total amount using integer cents
    const totalCents = items.reduce((total, item) => {
      return total +
        Math.round(Number(item.unit_price) * 100) * Number(item.quantity);
    }, 0);

    const paymentCents = payments.reduce((total, payment) => {
      return total + Math.round(Number(payment.amount) * 100);
    }, 0);

    if (paymentCents !== totalCents) {
      const error = new Error(
        "The total payment must exactly equal the sale amount."
      );
      error.statusCode = 400;
      throw error;
    }

    // Generate a unique receipt number
    const receiptResult = await client.query(
      `SELECT
         'RCP-' ||
         TO_CHAR(CURRENT_DATE, 'YYYYMMDD') ||
         '-' ||
         LPAD(NEXTVAL('receipt_number_seq')::TEXT, 6, '0')
         AS receipt_number`
    );

    const receiptNumber = receiptResult.rows[0].receipt_number;
    const totalAmount = (totalCents / 100).toFixed(2);

    // Create the completed sale
    const saleResult = await client.query(
      `INSERT INTO sales
       (receipt_number, cashier_id, total_amount, status)
       VALUES ($1, $2, $3, 'Completed')
       RETURNING *`,
      [receiptNumber, cashierId, totalAmount]
    );

    const sale = saleResult.rows[0];
    const soldItems = [];

    // Process each reserved item
    for (const item of items) {
      const batchResult = await client.query(
        `SELECT *
         FROM batches
         WHERE id = $1
         FOR UPDATE`,
        [item.batch_id]
      );

      if (batchResult.rows.length === 0) {
        const error = new Error(
          `Batch ${item.batch_id} was not found.`
        );
        error.statusCode = 400;
        throw error;
      }

      const batch = batchResult.rows[0];

      const expiryCheck = await client.query(
  `SELECT $1::DATE < CURRENT_DATE AS is_expired`,
  [batch.expiry_date]
);

if (expiryCheck.rows[0].is_expired) {
        const error = new Error(
          `Batch ${item.batch_id} has expired.`
        );
        error.statusCode = 400;
        throw error;
      }

      if (
        Number(batch.quantity_reserved) < Number(item.quantity) ||
        Number(batch.quantity_on_hand) < Number(item.quantity)
      ) {
        const error = new Error(
          `Insufficient reserved or physical stock for batch ${item.batch_id}.`
        );
        error.statusCode = 400;
        throw error;
      }

      // Deduct sold stock and release its reservation
      await client.query(
        `UPDATE batches
         SET quantity_on_hand = quantity_on_hand - $1,
             quantity_reserved = quantity_reserved - $1
         WHERE id = $2`,
        [item.quantity, item.batch_id]
      );
      await checkBatchStock(client, item.batch_id);

      // Record the sale item
      const saleItemResult = await client.query(
        `INSERT INTO sale_items
         (sale_id, medicine_id, batch_id, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          sale.id,
          item.medicine_id,
          item.batch_id,
          item.quantity,
          item.unit_price
        ]
      );

      soldItems.push(saleItemResult.rows[0]);

      // Record stock movement
      await client.query(
        `INSERT INTO stock_movements
         (batch_id, movement_type, quantity_change, reason,
          reference_id, reference_type, performed_by)
         VALUES ($1, 'Sale', $2, $3, $4, $5, $6)`,
        [
          item.batch_id,
          -Number(item.quantity),
          "Stock deducted for completed sale",
          sale.id,
          "Sale",
          cashierId
        ]
      );
    }

    // Record payments
    const recordedPayments = [];

    for (const payment of payments) {
      const paymentResult = await client.query(
        `INSERT INTO sale_payments
         (sale_id, amount, payment_method)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [
          sale.id,
          Number(payment.amount).toFixed(2),
          payment.payment_method
        ]
      );

      recordedPayments.push(paymentResult.rows[0]);
    }

    // Mark held sale as completed
    const completedHeldSale = await client.query(
      `UPDATE held_sales
       SET status = 'Completed'
       WHERE id = $1
       RETURNING *`,
      [heldSaleId]
    );

    await client.query("COMMIT");

    return res.status(200).json({
      message: "Sale completed successfully.",
      receipt: {
        receipt_number: sale.receipt_number,
        sale_id: sale.id,
        cashier_id: sale.cashier_id,
        total_amount: sale.total_amount,
        status: sale.status,
        items: soldItems,
        payments: recordedPayments
      },
      heldSale: completedHeldSale.rows[0]
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Complete held sale error:", error);

    return res.status(error.statusCode || 500).json({
      message: error.statusCode
        ? error.message
        : "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};

