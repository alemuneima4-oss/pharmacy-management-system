import cron from "node-cron";
import pool from "../config/db.js";
import { checkBatchExpiry } from "./notificationService.js";

export const startExpiryScheduler = () => {
  // Run every day at midnight
  cron.schedule("0 0 * * *", async () => {
    const client = await pool.connect();

    try {
      console.log("Starting daily expiry check...");

      await client.query("BEGIN");

      const result = await client.query(
        `SELECT id
         FROM batches
         WHERE quantity_on_hand - quantity_reserved - quantity_damaged > 0`
      );

      for (const batch of result.rows) {
        await checkBatchExpiry(client, batch.id);
      }

      await client.query("COMMIT");

      console.log(
        `Daily expiry check completed. Checked ${result.rows.length} batches.`
      );

    } catch (error) {
      await client.query("ROLLBACK");

      console.error("Daily expiry check failed:", error);

    } finally {
      client.release();
    }
  });

  console.log("Daily expiry scheduler started.");
};