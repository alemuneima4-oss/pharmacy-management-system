
import pool from "../config/db.js";
import { createAuditLog } from "../services/auditService.js";
// Admin records a payment for a purchase

export const recordPurchasePayment = async (req, res) => {
  const client = await pool.connect();

  try {
    const purchaseId = Number(req.params.id);
    const { amount, payment_method, notes } = req.body;
    const adminId = req.user.userId;

    if (!Number.isInteger(purchaseId) || purchaseId <= 0) {
      return res.status(400).json({
        message: "Invalid purchase ID."
      });
    }

    const paymentAmount = Number(amount);

    if (
      amount === undefined ||
      !Number.isFinite(paymentAmount) ||
      paymentAmount <= 0 ||
      !/^\d+(\.\d{1,2})?$/.test(String(amount))
    ) {
      return res.status(400).json({
        message: "Payment amount must be a positive number with at most two decimal places."
      });
    }

    if (!["Cash", "Bank Transfer"].includes(payment_method)) {
      return res.status(400).json({
        message: "Payment method must be Cash or Bank Transfer."
      });
    }

    if (
      notes !== undefined &&
      (typeof notes !== "string" || notes.length > 500)
    ) {
      return res.status(400).json({
        message: "Notes must be text with a maximum of 500 characters."
      });
    }

    await client.query("BEGIN");

    // Lock the purchase while calculating its remaining balance
    const purchaseResult = await client.query(
      `SELECT id
       FROM purchases
       WHERE id = $1
       FOR UPDATE`,
      [purchaseId]
    );

    if (purchaseResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Purchase not found."
      });
    }

    // Calculate total purchase cost
    const totalResult = await client.query(
      `SELECT COALESCE(SUM(line_total), 0) AS total_amount
       FROM purchase_items
       WHERE purchase_id = $1`,
      [purchaseId]
    );

    // Calculate amount already paid
    const paidResult = await client.query(
      `SELECT COALESCE(SUM(amount), 0) AS paid_amount
       FROM purchase_payments
       WHERE purchase_id = $1`,
      [purchaseId]
    );

    const totalAmount = Number(totalResult.rows[0].total_amount);
    const paidAmount = Number(paidResult.rows[0].paid_amount);
    const remainingBalance = totalAmount - paidAmount;

    if (paymentAmount > remainingBalance + 0.000001) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Payment exceeds the remaining purchase balance.",
        total_amount: totalAmount.toFixed(2),
        paid_amount: paidAmount.toFixed(2),
        remaining_balance: remainingBalance.toFixed(2)
      });
    }

    // Save payment
    const paymentResult = await client.query(
      `INSERT INTO purchase_payments (
         purchase_id,
         amount,
         payment_method,
         recorded_by,
         notes
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        purchaseId,
        paymentAmount,
        payment_method,
        adminId,
        notes?.trim() || null
      ]
    );

    const payment = paymentResult.rows[0];

    const newPaidAmount = paidAmount + paymentAmount;
    const newRemainingBalance = totalAmount - newPaidAmount;

    // Record payment in audit logs
    await createAuditLog(client, {
      userId: adminId,
      action: "CREATE",
      entityType: "Purchase Payment",
      entityId: payment.id,
      newValues: {
        ...payment,
        total_amount: totalAmount.toFixed(2),
        previous_paid_amount: paidAmount.toFixed(2),
        new_paid_amount: newPaidAmount.toFixed(2),
        remaining_balance: newRemainingBalance.toFixed(2)
      }
    });

    await client.query("COMMIT");

    return res.status(201).json({
      message: "Purchase payment recorded successfully.",
      payment,
      total_amount: totalAmount.toFixed(2),
      paid_amount: newPaidAmount.toFixed(2),
      remaining_balance: newRemainingBalance.toFixed(2)
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Record purchase payment error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });

  } finally {
    client.release();
  }
};


// Admin views all payments for one purchase
export const getPurchasePayments = async (req, res) => {
  try {
    const purchaseId = Number(req.params.id);

    if (!Number.isInteger(purchaseId) || purchaseId <= 0) {
      return res.status(400).json({
        message: "Invalid purchase ID."
      });
    }

    const purchaseResult = await pool.query(
      `SELECT id
       FROM purchases
       WHERE id = $1`,
      [purchaseId]
    );

    if (purchaseResult.rows.length === 0) {
      return res.status(404).json({
        message: "Purchase not found."
      });
    }

    const result = await pool.query(
      `SELECT
         pp.id,
         pp.purchase_id,
         pp.amount,
         pp.payment_method,
         pp.payment_date,
         pp.recorded_by,
         u.full_name AS recorded_by_name,
         pp.notes
       FROM purchase_payments pp
       JOIN users u ON u.id = pp.recorded_by
       WHERE pp.purchase_id = $1
       ORDER BY pp.payment_date DESC, pp.id DESC`,
      [purchaseId]
    );

    const totalResult = await pool.query(
      `SELECT COALESCE(SUM(line_total), 0) AS total_amount
       FROM purchase_items
       WHERE purchase_id = $1`,
      [purchaseId]
    );

    const paidAmount = result.rows.reduce(
      (total, payment) => total + Number(payment.amount),
      0
    );

    const totalAmount = Number(totalResult.rows[0].total_amount);

    return res.status(200).json({
      purchase_id: purchaseId,
      total_amount: totalAmount.toFixed(2),
      paid_amount: paidAmount.toFixed(2),
      remaining_balance: (totalAmount - paidAmount).toFixed(2),
      payment_count: result.rows.length,
      payments: result.rows
    });

  } catch (error) {
    console.error("Get purchase payments error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
