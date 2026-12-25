const fs = require("fs");
const path = require("path");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const compression = require("compression");
const cookieParser = require("cookie-parser");
const { pinoHttp } = require("pino-http");
const config = require("./config");
const logger = require("./config/logger");
const { isConnected } = require("./database");
const { HttpError, notFound, errorHandler } = require("./middleware/errors");
const { requireStaff } = require("./middleware/auth");
const { checkOrigin, limits } = require("./middleware/security");

const servedOverHttps = config.publicUrl.startsWith("https://");

function createApp() {
  const app = express();
  app.set("trust proxy", config.trustProxy);
  app.disable("x-powered-by");

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "img-src": ["'self'", "data:"],
          "font-src": ["'self'", "data:"],
          "style-src": ["'self'", "'unsafe-inline'"],
          "connect-src": ["'self'"],
          "upgrade-insecure-requests": servedOverHttps ? [] : null,
        },
      },
      strictTransportSecurity: servedOverHttps,
    })
  );

  app.get("/api/health", (req, res) => res.json({ status: "ok" }));
  app.get("/api/ready", (req, res) => {
    const ready = isConnected();
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "database unavailable" });
  });

  app.use("/api", pinoHttp({ logger, autoLogging: true }));
  app.use(compression());
  if (config.corsOrigins.length) app.use("/api", cors({ origin: config.corsOrigins, credentials: true }));
  app.use("/api", cookieParser(), limits.api, checkOrigin, express.json({ limit: "100kb" }));
  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!isConnected()) {
      throw new HttpError(503, "The database is not reachable right now. Try again shortly.", "DB_UNAVAILABLE");
    }
    next();
  });

  app.use("/api/auth", require("./routes/auth"));
  app.use("/api/public", require("./routes/public"));
  app.use("/api/complaints", requireStaff, require("./routes/complaints"));
  app.use("/api", requireStaff, require("./routes/workspace"));
  app.use("/api", () => {
    throw notFound("That address");
  });

  serveFrontend(app);
  app.use(errorHandler);
  return app;
}

// In production the API also serves the built web app, so one process is enough.
function serveFrontend(app) {
  const index = path.join(config.staticDir, "index.html");
  if (!fs.existsSync(index)) return;
  app.use(
    "/assets",
    express.static(path.join(config.staticDir, "assets"), { immutable: true, maxAge: "1y", fallthrough: false })
  );
  app.use(express.static(config.staticDir, { index: false, maxAge: "1h" }));
  app.get("/{*path}", (req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(index);
  });
}

module.exports = { createApp };
