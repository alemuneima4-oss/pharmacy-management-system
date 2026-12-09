import "dotenv/config";
import bcrypt from "bcrypt";
import pool from "../config/db.js";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const rl = readline.createInterface({ input, output });

async function createCashier() {
  try {
    const fullName = await rl.question("Enter Cashier full name: ");
    const username = await rl.question("Enter Cashier username: ");
    const password = await rl.question("Enter temporary password: ");

    if (!fullName.trim() || !username.trim() || !password) {
      throw new Error("All fields are required.");
    }

    if (password.length < 8) {
      throw new Error("Password must contain at least 8 characters.");
    }

    const roleResult = await pool.query(
      "SELECT id FROM roles WHERE name = $1",
      ["Cashier"]
    );

    if (roleResult.rows.length === 0) {
      throw new Error("Cashier role was not found.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users
       (full_name, username, password_hash, role_id, must_change_password)
       VALUES ($1, $2, $3, $4, TRUE)
       RETURNING id, full_name, username, role_id`,
      [
        fullName.trim(),
        username.trim(),
        passwordHash,
        roleResult.rows[0].id
      ]
    );

    console.log("Cashier account created successfully.");
    console.log(result.rows[0]);

  } catch (error) {
    if (error.code === "23505") {
      console.error("This username already exists.");
    } else {
      console.error("Cashier creation failed:", error.message);
    }
  } finally {
    rl.close();
    await pool.end();
  }
}

createCashier();