const dns = require("dns");
const mongoose = require("mongoose");
const config = require("./config");
const logger = require("./config/logger");

// Fail fast instead of queueing queries while the database is unreachable.
mongoose.set("bufferCommands", false);
// services/bootstrap.js builds the indexes, after it has upgraded old data.
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);

const PUBLIC_DNS = ["8.8.8.8", "1.1.1.1"];
const isSrvLookupError = (error) => /querySrv|queryTxt/i.test(error?.message || "");

const connectOnce = (uri) =>
  mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 20 });

async function connectDB(uri = config.mongoUri) {
  if (!uri) throw new Error("MONGO_URI is not set.");
  if (config.dnsServers.length) dns.setServers(config.dnsServers);

  try {
    await connectOnce(uri);
  } catch (error) {
    // Some internet providers don't resolve the SRV records that Atlas uses.
    if (!isSrvLookupError(error) || config.dnsServers.length) throw error;
    logger.warn("DNS lookup for MongoDB failed. Retrying with public DNS servers.");
    dns.setServers(PUBLIC_DNS);
    await connectOnce(uri);
  }
}

const isConnected = () => mongoose.connection.readyState === 1;

module.exports = { connectDB, isConnected };
