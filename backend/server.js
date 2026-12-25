const http = require("http");
const mongoose = require("mongoose");
const config = require("./config");
const logger = require("./config/logger");
const { connectDB } = require("./database");
const { createApp } = require("./app");
const { isAllowedOrigin } = require("./middleware/security");
const { prepareDatabase, ensureFirstAdmin } = require("./services/bootstrap");
const { backgroundIdle } = require("./services/complaints");
const { startRealtime, stopRealtime } = require("./services/realtime");
const { startSlaMonitor } = require("./services/slaMonitor");
const ai = require("./ai/client");

const RETRY_MS = 5000;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let stopping = false;

async function connectWithRetry() {
  while (!stopping) {
    try {
      await connectDB();
      await prepareDatabase();
      await ensureFirstAdmin();
      logger.info("MongoDB connected");
      return;
    } catch (error) {
      logger.error(`MongoDB is not available (${error.message}). Trying again in 5 seconds.`);
      await mongoose.disconnect().catch(() => {});
      await wait(RETRY_MS);
    }
  }
}

async function start() {
  const server = http.createServer(createApp());
  startRealtime(server, isAllowedOrigin);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, resolve);
  });
  logger.info(`SentraAI is listening on port ${config.port}`);
  logger.info(ai.isEnabled() ? `AI analysis uses ${config.openaiModel}` : "No OpenAI key set. Using rules-based analysis.");

  await connectWithRetry();
  const stopMonitor = startSlaMonitor();

  const shutdown = async (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info(`${signal} received, shutting down`);
    setTimeout(() => process.exit(1), 10000).unref();
    stopMonitor();
    // Closing Socket.IO also closes the HTTP server underneath it.
    await stopRealtime();
    await backgroundIdle();
    await mongoose.disconnect();
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

if (require.main === module) {
  start().catch((error) => {
    logger.fatal(error.code === "EADDRINUSE" ? `Port ${config.port} is already in use.` : error);
    process.exit(1);
  });
}

module.exports = { start };
