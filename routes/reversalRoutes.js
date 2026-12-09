
import express from "express";

import {
  createReversalRequest,
  getReversalRequests,
  reviewReversalRequest,
  processReversal
} from "../controllers/reversalController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// Cashier submits a reversal request
router.post(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Cashier"),
  createReversalRequest
);

// Admin and Cashier view reversal requests
router.get(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier"),
  getReversalRequests
);

// Admin approves or rejects a reversal request
router.patch(
  "/:id/review",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  reviewReversalRequest
);

// Admin processes an approved reversal
router.post(
  "/:id/process",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin"),
  processReversal
);

export default router;
