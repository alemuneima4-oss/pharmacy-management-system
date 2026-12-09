
import express from "express";

import {
  recordPurchasePayment,
  getPurchasePayments
} from "../controllers/purchasePaymentController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// All purchase payment routes are Admin only
router.use(verifyToken, requirePasswordChange, authorizeRoles("Admin"));

// Record a payment for a purchase
router.post("/:id", recordPurchasePayment);

// View payments for a purchase
router.get("/:id", getPurchasePayments);

export default router;
