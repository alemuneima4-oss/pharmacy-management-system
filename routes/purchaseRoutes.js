
import express from "express";

import {
  createPurchase,
  getPurchases,
  getPurchaseById
} from "../controllers/purchaseController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// All purchase routes are Admin only
router.use(verifyToken, requirePasswordChange, authorizeRoles("Admin"));

// Record a new purchase
router.post("/", createPurchase);

// View purchase history
router.get("/", getPurchases);

// View one purchase
router.get("/:id", getPurchaseById);

export default router;
