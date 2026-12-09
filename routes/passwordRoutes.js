
import express from "express";
import { verifyToken } from "../middleware/authMiddleware.js";
import { changePassword } from "../controllers/passwordController.js";

const router = express.Router();

router.put("/change", verifyToken, changePassword);

export default router;
