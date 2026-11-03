// pm2 process definitions for the Lightsail box.
//
// Both apps are fork mode with instances: 1 — deliberately, not as a default.
// The SSE notification registry in apps/api/src/services/realtime.service.ts is
// a module-level Map held in process memory, so a second API instance would
// silently fail to deliver live events to users connected to the other one.
// Do not switch either app to cluster mode without replacing that registry
// (Redis pub/sub or a Postgres outbox).
//
// The pg-boss export worker runs in-process with the API (startExportWorker()
// is called from server.ts). On a 512MB box that is the right call — a split
// worker process would cost another ~100MB we don't have. If the instance is
// ever resized, splitting it out is the first thing worth doing.

module.exports = {
  apps: [
    {
      name: "tripsend-api",
      cwd: "/opt/tripsend/api/apps/api",
      script: "/usr/local/bin/bun",
      args: "src/server.ts",
      interpreter: "none",
      exec_mode: "fork",
      instances: 1,
      // Env comes from /opt/tripsend/api/apps/api/.env, which Bun loads from cwd.
      max_memory_restart: "280M",
      kill_timeout: 15000, // give the SIGTERM handler time to drain pg-boss
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      merge_logs: true,
      time: true,
    },
    {
      name: "tripsend-web",
      cwd: "/opt/tripsend/web/apps/web",
      script: "server.js",
      interpreter: "node",
      node_args: "--max-old-space-size=192",
      exec_mode: "fork",
      instances: 1,
      env: {
        NODE_ENV: "production",
        PORT: "3000",
        // Bind loopback only — nginx is the only thing that should reach it.
        HOSTNAME: "127.0.0.1",
      },
      max_memory_restart: "220M",
      autorestart: true,
      max_restarts: 10,
      restart_delay: 3000,
      merge_logs: true,
      time: true,
    },
  ],
};
