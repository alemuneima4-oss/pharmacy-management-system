
// Record an employee action in the audit_logs table
export const createAuditLog = async (
  client,
  {
    userId,
    action,
    entityType,
    entityId = null,
    oldValues = null,
    newValues = null
  }
) => {
  await client.query(
    `INSERT INTO audit_logs (
       user_id,
       action,
       entity_type,
       entity_id,
       old_values,
       new_values
     )
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      userId,
      action,
      entityType,
      entityId,
      oldValues ? JSON.stringify(oldValues) : null,
      newValues ? JSON.stringify(newValues) : null
    ]
  );
};
