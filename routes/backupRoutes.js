
import express from "express";
import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";
import { createBackup,
        getBackupHistory,
        restoreBackup
 } from "../controllers/backupController.js";


const router = express.Router();

router.use(
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin")
);

router.post("/local", createBackup);

router.get("/history", getBackupHistory);

router.post("/restore-test", restoreBackup);

export default router;
