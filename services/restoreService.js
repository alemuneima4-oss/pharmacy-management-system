
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import pool from "../config/db.js";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PG_RESTORE_PATH =
  "C:\\Program Files\\PostgreSQL\\17\\bin\\pg_restore.exe";

const BACKUP_FOLDER = path.resolve(__dirname, "../backups");

let restoreInProgress = false;

// Record successful and failed restore attempts.
const logRestore = async (fileName, status, errorMessage = null) => {
  try {
    const isValidBackupName =
      typeof fileName === "string" &&
      path.basename(fileName) === fileName &&
      /^pharmacy_backup_.*\.dump$/.test(fileName);

    const backupPath = isValidBackupName
      ? path.join(BACKUP_FOLDER, fileName)
      : null;

    await pool.query(
      `INSERT INTO backup_logs (
         backup_type,
         backup_location,
         status,
         error_message,
         started_at,
         completed_at
       )
       VALUES ('Restore', $1, $2, $3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
      [backupPath, status, errorMessage]
    );
  } catch (error) {
    console.error("Restore logging error:", error.message);
  }
};

export const restoreLocalBackupToTestDatabase = async (fileName) => {
  if (restoreInProgress) {
    throw new Error("Another restore operation is already in progress.");
  }

  restoreInProgress = true;

  try {
    const targetDatabase = process.env.RESTORE_TEST_DB_NAME;

    // Allow restoration only into the dedicated test database.
    if (
      targetDatabase !== "pharmacy_restore_test" ||
      targetDatabase === process.env.DB_NAME
    ) {
      throw new Error("Invalid or unsafe restore target database.");
    }

    // Validate the backup filename.
    if (
      typeof fileName !== "string" ||
      path.basename(fileName) !== fileName ||
      !/^pharmacy_backup_.*\.dump$/.test(fileName)
    ) {
      throw new Error("Invalid backup filename.");
    }

    const backupPath = path.resolve(BACKUP_FOLDER, fileName);

    // Resolve real paths to prevent access through symbolic links.
    const realBackupFolder = await fs.realpath(BACKUP_FOLDER);
    const realBackupPath = await fs.realpath(backupPath);

    if (path.dirname(realBackupPath) !== realBackupFolder) {
      throw new Error("Backup file is outside the permitted folder.");
    }

    const fileStats = await fs.stat(realBackupPath);

    if (!fileStats.isFile()) {
      throw new Error("Backup file does not exist.");
    }

    const commandOptions = {
      env: {
        ...process.env,
        PGPASSWORD: process.env.DB_PASSWORD
      },
      maxBuffer: 10 * 1024 * 1024
    };

    // Verify that PostgreSQL can read the backup archive.
    await execFileAsync(
      PG_RESTORE_PATH,
      ["--list", realBackupPath],
      commandOptions
    );

    // Restore into the dedicated test database.
    const args = [
      "-h", process.env.DB_HOST,
      "-p", String(process.env.DB_PORT),
      "-U", process.env.DB_USER,
      "-d", targetDatabase,
      "--clean",
      "--if-exists",
      "--no-owner",
      "--no-privileges",
      "--exit-on-error",
      realBackupPath
    ];

    await execFileAsync(PG_RESTORE_PATH, args, commandOptions);

    await logRestore(fileName, "Success");

    return {
      message: "Backup restored successfully into the test database.",
      database: targetDatabase,
      backup_file: fileName
    };

  } catch (error) {
    console.error("Restore operation error:", error);

    await logRestore(fileName, "Failed", error.message);

    throw error;

  } finally {
    restoreInProgress = false;
  }
};
