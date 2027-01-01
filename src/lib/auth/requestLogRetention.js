export const REQUEST_LOG_RETENTION_DAYS = 30;

export function requestLogCutoff(now = new Date()) {
  return new Date(now.getTime() - REQUEST_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
}
