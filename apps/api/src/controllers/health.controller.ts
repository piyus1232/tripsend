export function getHealthHandler() {
  return {
    status: "ok",
    timestamp: new Date().toISOString(),
  };
}
