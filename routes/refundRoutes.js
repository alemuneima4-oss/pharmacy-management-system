
import express from "express";

import {
  createRefundRequest,
  getRefundRequests,
  reviewRefundRequest,
  processRefund
} from "../controllers/refundController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// Cashier submits a refund request
router.post(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Cashier"),
  createRefundRequest
);

// Admin and Cashier view refund requests
router.get(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier"),
  getRefundRequests
);

// Admin approves or rejects a refund request
router.patch(
  "/:id/review",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  reviewRefundRequest
);

// Admin processes an approved refund
router.post(
  "/:id/process",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  processRefund
);

export default router;
