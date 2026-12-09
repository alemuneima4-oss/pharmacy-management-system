
import express from "express";

import {
  createExpense,
  getExpenses,
  updateExpense,
  deleteExpense
} from "../controllers/expenseController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// All expense routes are Admin only
router.use(verifyToken, requirePasswordChange, authorizeRoles("Admin"));

// Record a new expense
router.post("/", createExpense);

// View expense history
router.get("/", getExpenses);

// Update an expense
router.put("/:id", updateExpense);

// Delete an expense
router.delete("/:id", deleteExpense);

export default router;
