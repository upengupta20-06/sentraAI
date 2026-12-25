const path = require("path");
const crypto = require("crypto");

require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const env = process.env;
const isProduction = env.NODE_ENV === "production";
const isTest = env.NODE_ENV === "test";

const list = (value) =>
  (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

function readJwtSecret() {
  const secret = env.JWT_SECRET || "";
  if (secret.length >= 32) return secret;
  if (isProduction) {
    throw new Error(
      "JWT_SECRET must be set to a random string of at least 32 characters in production. " +
        "Generate one with: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
    );
  }
  if (!isTest) {
    console.warn("JWT_SECRET is missing or too short. Using a temporary one: everyone is signed out on restart.");
  }
  return crypto.randomBytes(48).toString("hex");
}

// The placeholder values that earlier versions of the setup script wrote to .env.
function readOpenAiKey() {
  const key = (env.OPENAI_API_KEY || "").trim();
  return /^$|your_/i.test(key) ? null : key;
}

function readTrustProxy() {
  const value = Number.parseInt(env.TRUST_PROXY || "0", 10);
  return Number.isInteger(value) && value > 0 ? value : false;
}

module.exports = {
  isProduction,
  isTest,
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGO_URI || (isProduction ? null : "mongodb://127.0.0.1:27017/sentraai"),
  dnsServers: list(env.DNS_SERVERS),
  jwtSecret: readJwtSecret(),
  sessionHours: Number(env.SESSION_HOURS) || 12,
  publicUrl: (env.PUBLIC_URL || "").replace(/\/+$/, ""),
  corsOrigins: list(env.CORS_ORIGINS),
  trustProxy: readTrustProxy(),
  openaiKey: readOpenAiKey(),
  openaiModel: env.OPENAI_MODEL || "gpt-4o-mini",
  adminEmail: (env.ADMIN_EMAIL || "").trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || "",
  logLevel: env.LOG_LEVEL || (isTest ? "silent" : "info"),
  staticDir: path.join(__dirname, "..", "..", "frontend", "dist"),
};
