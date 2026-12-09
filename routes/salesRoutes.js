
import express from "express";
import {
  getSales,
  getSaleById
} from "../controllers/salesController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// View sales history
router.get(
  "/",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier"),
  getSales
);

// View individual sale details
router.get(
  "/:id",
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Cashier"),
  getSaleById
);

export default router;
