import express from "express";
import { createBatch,
        getBatches,
        adjustStock,
        markDamagedStock,
        reserveStock,
        releaseStock
 } from "../controllers/batchController.js";
import { verifyToken } from "../middleware/authMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";

const router = express.Router();

// Register a batch (Admin only)
router.post(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  createBatch
);

// View batches (Admin, Cashier, Pharmacist)
router.get(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Pharmacist"),
  getBatches
);

// Adjust batch stock (Admin only)
router.patch(
  "/:id/adjust",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  adjustStock
);

// Mark batch stock as damaged (Admin only)
router.patch(
  "/:id/damage",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  markDamagedStock
);

// Reserve batch stock (Admin only for now)
router.patch(
  "/:id/reserve",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  reserveStock
);

// Release reserved batch stock (Admin only for now)
router.patch(
  "/:id/release",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  releaseStock
);
export default router;