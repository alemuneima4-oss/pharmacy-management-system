
import express from "express";
import {
  createMedicine,
  getMedicines,
  updateMedicine,
  deactivateMedicine,
  reactivateMedicine
} from "../controllers/medicineController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";

const router = express.Router();

// Register a medicine (Admin only)
router.post(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  createMedicine
);

// View all medicines (Admin and Pharmacist)
router.get(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier", "Pharmacist"),
  getMedicines
);

// Update medicine (Admin only)
router.put(
  "/:id",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  updateMedicine
);

// Deactivate a medicine (Admin only)
router.patch(
  "/:id/deactivate",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  deactivateMedicine
);
// Reactivate a medicine (Admin only)
router.patch(
  "/:id/reactivate",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  reactivateMedicine
);

export default router;
