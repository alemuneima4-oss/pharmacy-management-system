
import express from "express";
import { getAuditLogs } from "../controllers/auditController.js";
import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// Only Admin can access audit logs
router.use(
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin")
);

router.get("/", getAuditLogs);

export default router;
