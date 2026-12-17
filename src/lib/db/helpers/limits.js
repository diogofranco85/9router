/** Shared limit column helpers for ApiKey and User rows. */

export function limitFromColumns(row) {
  if (!row?.limitType || !(Number(row.limitValue) > 0)) return null;
  return {
    type: row.limitType,
    value: Number(row.limitValue),
    reset: row.limitReset || "never",
  };
}

export function limitToColumns(limit) {
  if (!limit) {
    return { limitType: null, limitValue: null, limitReset: null };
  }
  return {
    limitType: limit.type,
    limitValue: Number(limit.value),
    limitReset: limit.reset || "never",
  };
}
