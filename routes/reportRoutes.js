
import express from "express";

import {
  getSalesSummary,
  getPurchaseSummary,
  getExpenseSummary,
  getProfitSummary
} from "../controllers/reportController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// All report routes are Admin only
router.use(verifyToken, requirePasswordChange, authorizeRoles("Admin"));

// Sales summary
router.get("/sales", getSalesSummary);

// Purchase summary
router.get("/purchases", getPurchaseSummary);

// Expense summary
router.get("/expenses", getExpenseSummary);

// Profit summary
router.get("/profit", getProfitSummary);

export default router;
