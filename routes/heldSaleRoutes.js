import express from "express";
import { createHeldSale,
        getHeldSales,
        getHeldSaleById,
        cancelHeldSale,
        transferHeldSale,
        completeHeldSale
 } from "../controllers/heldSaleController.js";
import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// Create a held sale (Cashier only)
router.post(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Cashier"),
  createHeldSale
);

// Get held sales (Admin and Cashier)
router.get(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier"),
  getHeldSales
);

// Get details of one held sale
router.get(
  "/:id",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier"),
  getHeldSaleById
);

// Cancel a held sale (Admin or assigned Cashier)
router.patch(
  "/:id/cancel",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier"),
  cancelHeldSale
);

router.patch(
  "/:id/transfer",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  transferHeldSale
);

router.post(
  "/:id/complete",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Cashier"),
  completeHeldSale
);
export default router;