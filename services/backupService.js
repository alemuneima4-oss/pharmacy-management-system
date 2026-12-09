
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import pool from "../config/db.js";
import cron from "node-cron";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PG_DUMP_PATH =
  "C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe";

const BACKUP_FOLDER = path.resolve(__dirname, "../backups");

export const createLocalBackup = async () => {
  const startedAt = new Date();

  const timestamp = startedAt.toISOString().replace(/[:.]/g, "-");

  const backupFile = `pharmacy_backup_${timestamp}.dump`;
  const backupPath = path.join(BACKUP_FOLDER, backupFile);

  try {
    await fs.mkdir(BACKUP_FOLDER, { recursive: true });

    const args = [
      "-h", process.env.DB_HOST,
      "-p", String(process.env.DB_PORT),
      "-U", process.env.DB_USER,
      "-F", "c",
      "-f", backupPath,
      process.env.DB_NAME
    ];

    await execFileAsync(PG_DUMP_PATH, args, {
      env: {
        ...process.env,
        PGPASSWORD: process.env.DB_PASSWORD
      }
    });

    await pool.query(
      `INSERT INTO backup_logs (
         backup_type,
         backup_location,
         status,
         started_at,
         completed_at
       )
       VALUES ('Local', $1, 'Success', $2, CURRENT_TIMESTAMP)`,
      [backupPath, startedAt]
    );

    return {
      message: "Local database backup created successfully.",
      backup_location: backupPath
    };

  } catch (error) {
  try {
    await pool.query(
      `INSERT INTO backup_logs (
         backup_type,
         backup_location,
         status,
         error_message,
         started_at,
         completed_at
       )
       VALUES ('Local', $1, 'Failed', $2, $3, CURRENT_TIMESTAMP)`,
      [backupPath, error.message, startedAt]
    );
  } catch (loggingError) {
    console.error(
      "Failed to record backup failure:",
      loggingError.message
    );
  }

  throw error;
}
};

export const startBackupScheduler = () => {
  // Create a local backup every day at midnight
  cron.schedule(
    "0 0 * * *",
    async () => {
      console.log("Starting automatic daily database backup...");

      try {
        const result = await createLocalBackupWithRetry();
        console.log(result.message);
        await cleanupOldBackups();
      } catch (error) {
        console.error("Automatic backup failed:", error.message);
      }
    },
    {
      timezone: "Africa/Nairobi"
    }
  );

  console.log("Daily backup scheduler started.");
};


const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

export const createLocalBackupWithRetry = async () => {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      console.log(`Backup attempt ${attempt} of ${maxAttempts}...`);

      return await createLocalBackup();

    } catch (error) {
      console.error(
        `Backup attempt ${attempt} failed:`,
        error.message
      );

      if (attempt === maxAttempts) {
        throw error;
      }

      console.log("Retrying backup in 1 minute...");

      await wait(60 * 1000);
    }
  }
};


export const cleanupOldBackups = async () => {
  const keepLatest = 30;

  const result = await pool.query(
    `SELECT id, backup_location
     FROM backup_logs
     WHERE backup_type = 'Local'
       AND status = 'Success'
     ORDER BY completed_at DESC NULLS LAST, started_at DESC
     OFFSET $1`,
    [keepLatest]
  );

  let deletedCount = 0;

  for (const backup of result.rows) {
    const realBackupFolder = await fs.realpath(BACKUP_FOLDER);
    const backupPath = path.resolve(backup.backup_location);
    const fileName = path.basename(backupPath);

    // Only delete backup files inside our backups folder
    if (
      path.dirname(backupPath) !== realBackupFolder ||
      !fileName.startsWith("pharmacy_backup_") ||
      !fileName.endsWith(".dump")
    ) {
      console.error("Skipping unsafe backup path:", backupPath);
      continue;
    }

    try {
      await fs.unlink(backupPath);
    } catch (error) {
      if (error.code !== "ENOENT") {
        console.error("Could not delete backup file:", error);
        continue;
      }
    }

    await pool.query(
      `DELETE FROM backup_logs WHERE id = $1`,
      [backup.id]
    );

    deletedCount++;
  }

  console.log(`Old backup cleanup completed. Deleted ${deletedCount} backups.`);

  return deletedCount;
};

