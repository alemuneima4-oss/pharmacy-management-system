
import pool from "../config/db.js";
import { createAuditLog } from "../services/auditService.js";

// Admin records a new pharmacy expense

export const createExpense = async (req, res) => {
  try {
    const { amount, reason, expense_date } = req.body;
    const adminId = req.user.userId;

    const expenseAmount = Number(amount);

    if (
      amount === undefined ||
      !Number.isFinite(expenseAmount) ||
      expenseAmount <= 0 ||
      !/^\d+(\.\d{1,2})?$/.test(String(amount))
    ) {
      return res.status(400).json({
        message: "Expense amount must be a positive number with at most two decimal places."
      });
    }

    if (
      typeof reason !== "string" ||
      !reason.trim() ||
      reason.trim().length > 500
    ) {
      return res.status(400).json({
        message: "A valid expense reason is required (maximum 500 characters)."
      });
    }

    if (expense_date !== undefined) {
      if (
        typeof expense_date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(expense_date)
      ) {
        return res.status(400).json({
          message: "Expense date must use YYYY-MM-DD format."
        });
      }

      const parsedDate = new Date(`${expense_date}T00:00:00Z`);

      if (
        Number.isNaN(parsedDate.getTime()) ||
        parsedDate.toISOString().slice(0, 10) !== expense_date
      ) {
        return res.status(400).json({
          message: "Invalid expense date."
        });
      }
    }

    const result = await pool.query(
      `INSERT INTO expenses (
         amount,
         reason,
         expense_date,
         recorded_by
       )
       VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4)
       RETURNING *`,
      [
        expenseAmount,
        reason.trim(),
        expense_date || null,
        adminId
      ]
    );

    const expense = result.rows[0];

    // Record expense creation in audit logs
    await createAuditLog(pool, {
      userId: adminId,
      action: "CREATE",
      entityType: "Expense",
      entityId: expense.id,
      newValues: expense
    });

    return res.status(201).json({
      message: "Expense recorded successfully.",
      expense
    });

  } catch (error) {
    console.error("Create expense error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};



// Admin views expense history
export const getExpenses = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    let query = `
      SELECT
        e.id,
        e.amount,
        e.reason,
        e.expense_date,
        e.recorded_by,
        u.full_name AS recorded_by_name,
        e.created_at,
        e.updated_at
      FROM expenses e
      JOIN users u ON u.id = e.recorded_by
      WHERE 1 = 1
    `;

    const values = [];

    if (start_date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start_date)) {
        return res.status(400).json({
          message: "Start date must use YYYY-MM-DD format."
        });
      }

      values.push(start_date);
      query += ` AND e.expense_date >= $${values.length}::date`;
    }

    if (end_date) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end_date)) {
        return res.status(400).json({
          message: "End date must use YYYY-MM-DD format."
        });
      }

      values.push(end_date);
      query += ` AND e.expense_date <= $${values.length}::date`;
    }

    if (start_date && end_date && start_date > end_date) {
      return res.status(400).json({
        message: "Start date cannot be later than end date."
      });
    }

    query += `
      ORDER BY e.expense_date DESC, e.id DESC
    `;

    const result = await pool.query(query, values);

    const totalAmount = result.rows.reduce(
      (total, expense) => total + Number(expense.amount),
      0
    );

    return res.status(200).json({
      count: result.rows.length,
      total_amount: totalAmount.toFixed(2),
      expenses: result.rows
    });

  } catch (error) {
    console.error("Get expenses error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin updates an existing expense
export const updateExpense = async (req, res) => {
  try {
    const expenseId = Number(req.params.id);
    const { amount, reason, expense_date } = req.body;
    const adminId = req.user.userId;

    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      return res.status(400).json({
        message: "Invalid expense ID."
      });
    }

    const expenseAmount = Number(amount);

    if (
      amount === undefined ||
      !Number.isFinite(expenseAmount) ||
      expenseAmount <= 0 ||
      !/^\d+(\.\d{1,2})?$/.test(String(amount))
    ) {
      return res.status(400).json({
        message: "Expense amount must be a positive number with at most two decimal places."
      });
    }

    if (
      typeof reason !== "string" ||
      !reason.trim() ||
      reason.trim().length > 500
    ) {
      return res.status(400).json({
        message: "A valid expense reason is required (maximum 500 characters)."
      });
    }

    if (
      typeof expense_date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expense_date)
    ) {
      return res.status(400).json({
        message: "Expense date must use YYYY-MM-DD format."
      });
    }

    const parsedDate = new Date(`${expense_date}T00:00:00Z`);

    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== expense_date
    ) {
      return res.status(400).json({
        message: "Invalid expense date."
      });
    }

    const oldResult = await pool.query(
      `SELECT * FROM expenses WHERE id = $1`,
      [expenseId]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Expense not found."
      });
    }

    const oldExpense = oldResult.rows[0];

    const result = await pool.query(
      `UPDATE expenses
       SET amount = $1,
           reason = $2,
           expense_date = $3
       WHERE id = $4
       RETURNING *`,
      [expenseAmount, reason.trim(), expense_date, expenseId]
    );

    const updatedExpense = result.rows[0];

    // Record expense update in audit logs
    await createAuditLog(pool, {
      userId: adminId,
      action: "UPDATE",
      entityType: "Expense",
      entityId: expenseId,
      oldValues: oldExpense,
      newValues: updatedExpense
    });

    return res.status(200).json({
      message: "Expense updated successfully.",
      expense: updatedExpense
    });

  } catch (error) {
    console.error("Update expense error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};

// Admin deletes an expense
export const deleteExpense = async (req, res) => {
  try {
    const expenseId = Number(req.params.id);
    const adminId = req.user.userId;

    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      return res.status(400).json({
        message: "Invalid expense ID."
      });
    }

    const result = await pool.query(
      `DELETE FROM expenses
       WHERE id = $1
       RETURNING *`,
      [expenseId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Expense not found."
      });
    }

    const deletedExpense = result.rows[0];

    // Record expense deletion in audit logs
    await createAuditLog(pool, {
      userId: adminId,
      action: "DELETE",
      entityType: "Expense",
      entityId: expenseId,
      oldValues: deletedExpense
    });

    return res.status(200).json({
      message: "Expense deleted successfully.",
      expense: deletedExpense
    });

  } catch (error) {
    console.error("Delete expense error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};