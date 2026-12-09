
import pool from "../config/db.js";

// Admin views sales summary for a selected date range
export const getSalesSummary = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    if (
      start_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(start_date)
    ) {
      return res.status(400).json({
        message: "Start date must use YYYY-MM-DD format."
      });
    }

    if (
      end_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(end_date)
    ) {
      return res.status(400).json({
        message: "End date must use YYYY-MM-DD format."
      });
    }

    if (start_date && end_date && start_date > end_date) {
      return res.status(400).json({
        message: "Start date cannot be later than end date."
      });
    }

    const values = [];
    let dateFilter = "";

    if (start_date) {
      values.push(start_date);
      dateFilter += ` AND s.sale_date >= $${values.length}::date`;
    }

    if (end_date) {
      values.push(end_date);
      dateFilter += ` AND s.sale_date < ($${values.length}::date + INTERVAL '1 day')`;
    }

    const result = await pool.query(
      `SELECT
         COUNT(*)::INTEGER AS total_transactions,
         COALESCE(SUM(sale_totals.gross_sales), 0) AS gross_sales,
         COALESCE(SUM(sale_totals.total_refunds), 0) AS total_refunds,
         COALESCE(
           SUM(sale_totals.gross_sales - sale_totals.total_refunds),
           0
         ) AS net_sales
       FROM (
         SELECT
           s.id,
           COALESCE(SUM(si.line_total), 0) AS gross_sales,
           COALESCE((
             SELECT SUM(r.total_refund)
             FROM returns r
             WHERE r.sale_id = s.id
           ), 0) AS total_refunds
         FROM sales s
         LEFT JOIN sale_items si ON si.sale_id = s.id
         WHERE s.status IN ('Completed', 'Corrected')
         ${dateFilter}
         GROUP BY s.id
       ) sale_totals`,
      values
    );

    return res.status(200).json({
      sales_summary: result.rows[0]
    });

  } catch (error) {
    console.error("Get sales summary error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin views purchase summary for a selected date range
export const getPurchaseSummary = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    if (
      start_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(start_date)
    ) {
      return res.status(400).json({
        message: "Start date must use YYYY-MM-DD format."
      });
    }

    if (
      end_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(end_date)
    ) {
      return res.status(400).json({
        message: "End date must use YYYY-MM-DD format."
      });
    }

    if (start_date && end_date && start_date > end_date) {
      return res.status(400).json({
        message: "Start date cannot be later than end date."
      });
    }

    const values = [];
    let dateFilter = "";

    if (start_date) {
      values.push(start_date);
      dateFilter += ` AND p.purchase_date >= $${values.length}::date`;
    }

    if (end_date) {
      values.push(end_date);
      dateFilter += ` AND p.purchase_date < ($${values.length}::date + INTERVAL '1 day')`;
    }

    const result = await pool.query(
      `SELECT
         COUNT(*)::INTEGER AS total_purchases,
         COALESCE(SUM(purchase_totals.total_amount), 0) AS total_purchase_amount,
         COALESCE(SUM(purchase_totals.paid_amount), 0) AS total_paid,
         COALESCE(
           SUM(purchase_totals.total_amount - purchase_totals.paid_amount),
           0
         ) AS outstanding_balance
       FROM (
         SELECT
           p.id,
           COALESCE((
             SELECT SUM(pi.line_total)
             FROM purchase_items pi
             WHERE pi.purchase_id = p.id
           ), 0) AS total_amount,
           COALESCE((
             SELECT SUM(pp.amount)
             FROM purchase_payments pp
             WHERE pp.purchase_id = p.id
           ), 0) AS paid_amount
         FROM purchases p
         WHERE 1 = 1
         ${dateFilter}
       ) purchase_totals`,
      values
    );

    return res.status(200).json({
      purchase_summary: result.rows[0]
    });

  } catch (error) {
    console.error("Get purchase summary error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin views expense summary for a selected date range
export const getExpenseSummary = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    if (
      start_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(start_date)
    ) {
      return res.status(400).json({
        message: "Start date must use YYYY-MM-DD format."
      });
    }

    if (
      end_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(end_date)
    ) {
      return res.status(400).json({
        message: "End date must use YYYY-MM-DD format."
      });
    }

    if (start_date && end_date && start_date > end_date) {
      return res.status(400).json({
        message: "Start date cannot be later than end date."
      });
    }

    const values = [];
    let dateFilter = "";

    if (start_date) {
      values.push(start_date);
      dateFilter += ` AND expense_date >= $${values.length}::date`;
    }

    if (end_date) {
      values.push(end_date);
      dateFilter += ` AND expense_date <= $${values.length}::date`;
    }

    const result = await pool.query(
      `SELECT
         COUNT(*)::INTEGER AS total_expenses,
         COALESCE(SUM(amount), 0) AS total_expense_amount
       FROM expenses
       WHERE 1 = 1
       ${dateFilter}`,
      values
    );

    return res.status(200).json({
      expense_summary: result.rows[0]
    });

  } catch (error) {
    console.error("Get expense summary error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Admin views profit summary for a selected date range
export const getProfitSummary = async (req, res) => {
  try {
    const { start_date, end_date } = req.query;

    if (
      start_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(start_date)
    ) {
      return res.status(400).json({
        message: "Start date must use YYYY-MM-DD format."
      });
    }

    if (
      end_date &&
      !/^\d{4}-\d{2}-\d{2}$/.test(end_date)
    ) {
      return res.status(400).json({
        message: "End date must use YYYY-MM-DD format."
      });
    }

    if (start_date && end_date && start_date > end_date) {
      return res.status(400).json({
        message: "Start date cannot be later than end date."
      });
    }

    const salesValues = [];
    let salesDateFilter = "";

    if (start_date) {
      salesValues.push(start_date);
      salesDateFilter += ` AND s.sale_date >= $${salesValues.length}::date`;
    }

    if (end_date) {
      salesValues.push(end_date);
      salesDateFilter += ` AND s.sale_date < ($${salesValues.length}::date + INTERVAL '1 day')`;
    }

    const salesResult = await pool.query(
      `SELECT
         COALESCE(SUM(
           si.line_total -
           COALESCE(returned.return_amount, 0)
         ), 0) AS net_sales,

         COALESCE(SUM(
           (si.quantity - COALESCE(returned.returned_quantity, 0))
           * b.purchase_cost
         ), 0) AS cost_of_goods_sold,

         COALESCE(SUM(
           COALESCE(returned.return_amount, 0)
         ), 0) AS total_refunds

       FROM sales s
       JOIN sale_items si ON si.sale_id = s.id
       JOIN batches b ON b.id = si.batch_id

       LEFT JOIN LATERAL (
         SELECT
           COALESCE(SUM(ri.quantity), 0) AS returned_quantity,
           COALESCE(SUM(ri.line_refund), 0) AS return_amount
         FROM return_items ri
         WHERE ri.sale_item_id = si.id
       ) returned ON TRUE

       WHERE s.status IN ('Completed', 'Corrected')
       ${salesDateFilter}`,
      salesValues
    );

    const expenseValues = [];
    let expenseDateFilter = "";

    if (start_date) {
      expenseValues.push(start_date);
      expenseDateFilter += ` AND expense_date >= $${expenseValues.length}::date`;
    }

    if (end_date) {
      expenseValues.push(end_date);
      expenseDateFilter += ` AND expense_date <= $${expenseValues.length}::date`;
    }

    const expenseResult = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_expenses
       FROM expenses
       WHERE 1 = 1
       ${expenseDateFilter}`,
      expenseValues
    );

    const netSales = Number(salesResult.rows[0].net_sales);
    const costOfGoodsSold = Number(
      salesResult.rows[0].cost_of_goods_sold
    );
    const totalRefunds = Number(
      salesResult.rows[0].total_refunds
    );
    const totalExpenses = Number(
      expenseResult.rows[0].total_expenses
    );

    const grossProfit = netSales - costOfGoodsSold;
    const netProfit = grossProfit - totalExpenses;

    return res.status(200).json({
      profit_summary: {
        net_sales: netSales.toFixed(2),
        total_refunds: totalRefunds.toFixed(2),
        cost_of_goods_sold: costOfGoodsSold.toFixed(2),
        gross_profit: grossProfit.toFixed(2),
        total_expenses: totalExpenses.toFixed(2),
        net_profit: netProfit.toFixed(2)
      }
    });

  } catch (error) {
    console.error("Get profit summary error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
