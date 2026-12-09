
import "dotenv/config";
import bcrypt from "bcrypt";
import pool from "../config/db.js";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const rl = readline.createInterface({ input, output });

async function createAdmin() {
  try {
    const fullName = await rl.question("Enter Admin full name: ");
    const username = await rl.question("Enter Admin username: ");
    const password = await rl.question("Enter Admin password: ");

    if (!fullName.trim() || !username.trim() || !password) {
      throw new Error("All fields are required.");
    }

    if (password.length < 8) {
      throw new Error("Password must contain at least 8 characters.");
    }

    const roleResult = await pool.query(
      "SELECT id FROM roles WHERE name = $1",
      ["Admin"]
    );

    if (roleResult.rows.length === 0) {
      throw new Error("Admin role was not found in the roles table.");
    }

    const existingAdmin = await pool.query(
      `SELECT u.id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       WHERE r.name = 'Admin'
       LIMIT 1`
    );

    if (existingAdmin.rows.length > 0) {
      throw new Error("An Admin account already exists.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    await pool.query(
      `INSERT INTO users
       (full_name, username, password_hash, role_id, must_change_password)
       VALUES ($1, $2, $3, $4, TRUE)`,
      [fullName.trim(), username.trim(), passwordHash, roleResult.rows[0].id]
    );

    console.log("Admin account created successfully.");
    console.log("The Admin must change the password after the first login.");
  } catch (error) {
    console.error("Admin creation failed:", error.message);
  } finally {
    rl.close();
    await pool.end();
  }
}

createAdmin();
