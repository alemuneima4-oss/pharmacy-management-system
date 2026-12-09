
import express from "express";

import {
  getNotifications,
  markNotificationAsRead
} from "../controllers/notificationController.js";

import { verifyToken } from "../middleware/authMiddleware.js";
import { requirePasswordChange } from "../middleware/passwordChangeMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";

const router = express.Router();

// Only Admin and Pharmacist can view notifications
router.use(
  verifyToken,
  requirePasswordChange,
  authorizeRoles("Admin", "Pharmacist")
);

router.get("/", getNotifications);
router.patch("/:id/read", markNotificationAsRead);

export default router;
