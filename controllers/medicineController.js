
import pool from "../config/db.js";
import { createAuditLog } from "../services/auditService.js";

// Register a new medicine

export const createMedicine = async (req, res) => {
  try {
    const { name, barcode, selling_price } = req.body;

    // Validate required fields
    if (!name || selling_price === undefined || selling_price === null) {
      return res.status(400).json({
        message: "Medicine name and selling price are required."
      });
    }

    const price = Number(selling_price);

    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({
        message: "Selling price must be a valid non-negative number."
      });
    }

    // Insert medicine into database
    const result = await pool.query(
      `INSERT INTO medicines (name, barcode, selling_price)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [
        name.trim(),
        barcode?.trim() || null,
        price
      ]
    );

    const medicine = result.rows[0];

    // Record the action in audit logs
    await createAuditLog(pool, {
      userId: req.user.userId,
      action: "CREATE",
      entityType: "Medicine",
      entityId: medicine.id,
      newValues: medicine
    });

    return res.status(201).json({
      message: "Medicine registered successfully.",
      medicine
    });

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        message: "A medicine with this barcode already exists."
      });
    }

    console.error("Medicine registration error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


 
// Get medicines with search and active status filter
export const getMedicines = async (req, res) => {
  try {
    const { active, search } = req.query;
    const userRole = req.user.role;

    let query = `
      SELECT id, name, barcode, selling_price, is_active,
             created_at, updated_at
      FROM medicines
      WHERE 1 = 1
    `;

    const values = [];

    if (userRole === "Cashier") {
        query += " AND is_active = TRUE";
    } else if (active === "true" || active === "false") {
        values.push(active === "true");
        query += ` AND is_active = $${values.length}`;
}

    if (search && search.trim()) {
      values.push(`%${search.trim()}%`);
      query += `
        AND (
          name ILIKE $${values.length}
          OR barcode ILIKE $${values.length}
        )
      `;
    }

    query += " ORDER BY name ASC";

    const result = await pool.query(query, values);

    return res.status(200).json({
      count: result.rows.length,
      medicines: result.rows
    });

  } catch (error) {
    console.error("Get medicines error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};

 // Update medicine information

export const updateMedicine = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, barcode, selling_price } = req.body;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        message: "Invalid medicine ID."
      });
    }

    if (!name || selling_price === undefined || selling_price === null) {
      return res.status(400).json({
        message: "Medicine name and selling price are required."
      });
    }

    const price = Number(selling_price);

    if (!Number.isFinite(price) || price < 0) {
      return res.status(400).json({
        message: "Selling price must be a valid non-negative number."
      });
    }

    // Get the old medicine details
    const oldResult = await pool.query(
      "SELECT * FROM medicines WHERE id = $1",
      [id]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Medicine not found."
      });
    }

    const oldMedicine = oldResult.rows[0];

    // Update medicine
    const result = await pool.query(
      `UPDATE medicines
       SET name = $1,
           barcode = $2,
           selling_price = $3
       WHERE id = $4
       RETURNING *`,
      [name.trim(), barcode?.trim() || null, price, id]
    );

    const updatedMedicine = result.rows[0];

    // Record the update in audit logs
    await createAuditLog(pool, {
      userId: req.user.userId,
      action: "UPDATE",
      entityType: "Medicine",
      entityId: updatedMedicine.id,
      oldValues: oldMedicine,
      newValues: updatedMedicine
    });

    return res.status(200).json({
      message: "Medicine updated successfully.",
      medicine: updatedMedicine
    });

  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({
        message: "A medicine with this barcode already exists."
      });
    }

    console.error("Update medicine error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Deactivate a medicine

export const deactivateMedicine = async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        message: "Invalid medicine ID."
      });
    }

    // Get the current medicine details
    const oldResult = await pool.query(
      "SELECT * FROM medicines WHERE id = $1",
      [id]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Medicine not found."
      });
    }

    const oldMedicine = oldResult.rows[0];

    if (!oldMedicine.is_active) {
      return res.status(400).json({
        message: "Medicine is already deactivated."
      });
    }

    // Deactivate medicine
    const result = await pool.query(
      `UPDATE medicines
       SET is_active = FALSE
       WHERE id = $1
       RETURNING *`,
      [id]
    );

    const updatedMedicine = result.rows[0];

    // Record the action in audit logs
    await createAuditLog(pool, {
      userId: req.user.userId,
      action: "DEACTIVATE",
      entityType: "Medicine",
      entityId: updatedMedicine.id,
      oldValues: oldMedicine,
      newValues: updatedMedicine
    });

    return res.status(200).json({
      message: "Medicine deactivated successfully.",
      medicine: updatedMedicine
    });

  } catch (error) {
    console.error("Deactivate medicine error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};


// Reactivate a medicine
export const reactivateMedicine = async (req, res) => {
  try {
    const { id } = req.params;

    if (!/^\d+$/.test(id)) {
      return res.status(400).json({
        message: "Invalid medicine ID."
      });
    }

    // Get the medicine before reactivation
    const oldResult = await pool.query(
      `SELECT * FROM medicines WHERE id = $1`,
      [id]
    );

    if (oldResult.rows.length === 0) {
      return res.status(404).json({
        message: "Medicine not found."
      });
    }

    const oldMedicine = oldResult.rows[0];

    if (oldMedicine.is_active) {
      return res.status(400).json({
        message: "Medicine is already active."
      });
    }

    // Reactivate the medicine
    const result = await pool.query(
      `UPDATE medicines
       SET is_active = TRUE
       WHERE id = $1
       RETURNING *`,
      [id]
    );

    const updatedMedicine = result.rows[0];

    // Record the action in audit logs
    await createAuditLog(pool, {
      userId: req.user.userId,
      action: "REACTIVATE",
      entityType: "Medicine",
      entityId: updatedMedicine.id,
      oldValues: oldMedicine,
      newValues: updatedMedicine
    });

    return res.status(200).json({
      message: "Medicine reactivated successfully.",
      medicine: updatedMedicine
    });

  } catch (error) {
    console.error("Reactivate medicine error:", error);

    return res.status(500).json({
      message: "An unexpected error occurred."
    });
  }
};