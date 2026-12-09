
import "dotenv/config";
import express from "express";
import cors from "cors";
import pool from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import passwordRoutes from "./routes/passwordRoutes.js";
import medicineRoutes from "./routes/medicineRoutes.js";
import batchRoutes from "./routes/batchRoutes.js";
import heldSaleRoutes from "./routes/heldSaleRoutes.js";
import salesRoutes from "./routes/salesRoutes.js";
import refundRoutes from "./routes/refundRoutes.js";
import reversalRoutes from "./routes/reversalRoutes.js";
import employeeRoutes from "./routes/employeeRoutes.js";
import purchaseRoutes from "./routes/purchaseRoutes.js";
import purchasePaymentRoutes from "./routes/purchasePaymentRoutes.js";
import expenseRoutes from "./routes/expenseRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import auditRoutes from "./routes/auditRoutes.js";
import { startExpiryScheduler } from "./services/expiryScheduler.js";
import backupRoutes from "./routes/backupRoutes.js";
import { startBackupScheduler } from "./services/backupService.js";
const app = express();

app.use(cors());
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/password", passwordRoutes);
app.use("/api/medicines", medicineRoutes);
app.use("/api/batches", batchRoutes);
app.use("/api/held-sales", heldSaleRoutes);
app.use("/api/sales", salesRoutes);
app.use("/api/refunds", refundRoutes);
app.use("/api/reversals", reversalRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/purchases", purchaseRoutes);
app.use("/api/purchase-payments", purchasePaymentRoutes);
app.use("/api/expenses", expenseRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/audit-logs", auditRoutes);
app.use("/api/backups", backupRoutes);

// Test route
app.get("/", (req, res) => {
  res.json({
    message: "Pharmacy Management API is running"
  });
});

// Test database connection
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");

    res.json({
      status: "OK",
      database: "connected",
      time: result.rows[0].now
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "ERROR",
      database: "disconnected"
    });
  }
});

startExpiryScheduler();
startBackupScheduler();
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

