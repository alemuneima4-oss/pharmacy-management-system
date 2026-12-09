
import express from "express";

import {
  createEmployee,
  getEmployees,
  updateEmployee,
  deactivateEmployee,
  reactivateEmployee,
  resetEmployeePassword,
  unlockEmployeeAccount
} from "../controllers/employeeController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// All employee management routes are Admin only
router.use(verifyToken, requirePasswordChange, authorizeRoles("Admin"));

// Create employee
router.post("/", createEmployee);

// View employees
router.get("/", getEmployees);

// Update employee information
router.put("/:id", updateEmployee);

// Deactivate employee
router.patch("/:id/deactivate", deactivateEmployee);

// Reactivate employee
router.patch("/:id/reactivate", reactivateEmployee);

// Reset employee password
router.patch("/:id/reset-password", resetEmployeePassword);

// Manually unlock employee account
router.patch("/:id/unlock", unlockEmployeeAccount);

export default router;
