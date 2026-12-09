
import pool from "../config/db.js";

// Get sales history
export const getSales = async (req, res) => {
  try {
    const { search, start_date, end_date } = req.query;
    const userRole = req.user.role;
    const userId = req.user.userId;

    let query = `
      SELECT
        s.id,
        s.receipt_number,
        s.cashier_id,
        u.full_name AS cashier_name,
        s.total_amount,
        s.sale_date,
        s.status,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'payment_method', sp.payment_method,
                'amount', sp.amount
              )
            )
            FROM sale_payments sp
            WHERE sp.sale_id = s.id
          ),
          '[]'::json
        ) AS payments
      FROM sales s
      JOIN users u ON u.id = s.cashier_id
      WHERE 1 = 1
    `;

    const values = [];

    // Cashiers can only see their own sales
    if (userRole === "Cashier") {
      values.push(userId);
      query += ` AND s.cashier_id = $${values.length}`;
    }

    // Search by receipt number
    if (search && search.trim()) {
      values.push(`%${search.trim()}%`);
      query += ` AND s.receipt_number ILIKE $${values.length}`;
    }

    // Filter from a start date
    if (start_date) {
      values.push(start_date);
      query += ` AND s.sale_date >= $${values.length}::date`;
    }

    // Filter through an end date
    if (end_date) {
      values.push(end_date);
      query += ` AND s.sale_date < ($${values.length}::date + INTERVAL '1 day')`;
    }

    query += " ORDER BY s.sale_date DESC, s.id DESC";

    const result = await pool.query(query, values);

    return res.status(200).json({
      count: result.rows.length,
      sales: result.rows
    });

  } catch (error) {
    console.error("Get sales error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Get individual sale details
export const getSaleById = async (req, res) => {
  try {
    const saleId = Number(req.params.id);
    const userRole = req.user.role;
    const userId = req.user.userId;

    if (!Number.isInteger(saleId) || saleId <= 0) {
      return res.status(400).json({
        message: "Invalid sale ID."
      });
    }

    let query = `
      SELECT
        s.id,
        s.receipt_number,
        s.cashier_id,
        u.full_name AS cashier_name,
        s.total_amount,
        s.sale_date,
        s.status
      FROM sales s
      JOIN users u ON u.id = s.cashier_id
      WHERE s.id = $1
    `;

    const values = [saleId];

    // Cashiers can only access their own sales
    if (userRole === "Cashier") {
      values.push(userId);
      query += ` AND s.cashier_id = $2`;
    }

    const saleResult = await pool.query(query, values);

    if (saleResult.rows.length === 0) {
      return res.status(404).json({
        message: "Sale not found."
      });
    }

    const sale = saleResult.rows[0];

    // Get sold items
    const itemsResult = await pool.query(
      `SELECT
         si.id,
         si.medicine_id,
         m.name AS medicine_name,
         si.batch_id,
         b.batch_number,
         si.quantity,
         si.unit_price,
         si.line_total
       FROM sale_items si
       JOIN medicines m ON m.id = si.medicine_id
       JOIN batches b ON b.id = si.batch_id
       WHERE si.sale_id = $1
       ORDER BY si.id`,
      [saleId]
    );

    // Get payments
    const paymentsResult = await pool.query(
      `SELECT
         id,
         amount,
         payment_method,
         payment_date
       FROM sale_payments
       WHERE sale_id = $1
       ORDER BY id`,
      [saleId]
    );

    return res.status(200).json({
      sale: {
        ...sale,
        items: itemsResult.rows,
        payments: paymentsResult.rows
      }
    });

  } catch (error) {
    console.error("Get sale details error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};
