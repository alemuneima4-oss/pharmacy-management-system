
import {createLocalBackupWithRetry,
        cleanupOldBackups
 } from "../services/backupService.js";
import pool from "../config/db.js";
import { restoreLocalBackupToTestDatabase } from "../services/restoreService.js";

export const createBackup = async (req, res) => {
  try {
    const result = await createLocalBackupWithRetry();
    await cleanupOldBackups();

    return res.status(201).json(result);

  } catch (error) {
    console.error("Backup creation error:", error);

    return res.status(500).json({
      message: "Failed to create database backup."
    });
  }
};


export const getBackupHistory = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         id,
         backup_type,
         backup_location,
         status,
         error_message,
         started_at,
         completed_at
       FROM backup_logs
       ORDER BY started_at DESC`
    );

    return res.status(200).json({
      count: result.rows.length,
      backups: result.rows
    });

  } catch (error) {
    console.error("Backup history error:", error);

    return res.status(500).json({
      message: "Failed to retrieve backup history."
    });
  }
};

export const restoreBackup = async (req, res) => {
  try {
    const { file_name } = req.body;

    if (typeof file_name !== "string" || !file_name.trim()) {
      return res.status(400).json({
        message: "Backup filename is required."
      });
    }

    const result = await restoreLocalBackupToTestDatabase(file_name);

    return res.status(200).json(result);

  } catch (error) {
    console.error("Backup restoration error:", error);

    return res.status(500).json({
  message: "Failed to restore database backup. Check the backup file and server logs."
});
  }
};