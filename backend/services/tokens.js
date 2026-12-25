const crypto = require("crypto");
const { promisify } = require("util");
const jwt = require("jsonwebtoken");
const config = require("../config");

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 32;

const STAFF = "staff";
const TRACK = "track";
const COOKIE_NAME = "sentra_session";

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH, SCRYPT);
  return `${salt.toString("base64")}.${key.toString("base64")}`;
}

// Checked when the account doesn't exist, so both cases take the same time.
const dummyHash = hashPassword(crypto.randomBytes(16).toString("hex"));

async function verifyPassword(password, stored) {
  const [salt, key] = (stored || (await dummyHash)).split(".").map((part) => Buffer.from(part, "base64"));
  const candidate = await scrypt(password, salt, KEY_LENGTH, SCRYPT);
  return crypto.timingSafeEqual(candidate, key) && Boolean(stored);
}

const sign = (payload, audience, expiresIn) =>
  jwt.sign(payload, config.jwtSecret, { algorithm: "HS256", audience, expiresIn });

function verify(token, audience) {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"], audience });
  } catch {
    return null;
  }
}

const signSession = (user) =>
  sign({ sub: String(user._id), v: user.tokenVersion }, STAFF, `${config.sessionHours}h`);
const verifySession = (token) => verify(token, STAFF);

const signTrack = (complaintId) => sign({ sub: String(complaintId) }, TRACK, "12h");
const verifyTrack = (token) => verify(token, TRACK);

const temporaryPassword = () => crypto.randomBytes(12).toString("base64url");

module.exports = {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  signSession,
  verifySession,
  signTrack,
  verifyTrack,
  temporaryPassword,
};
