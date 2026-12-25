const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const config = require("../config");
const { HttpError } = require("./errors");
const { COOKIE_NAME, verifySession } = require("../services/tokens");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const allowedOrigins = new Set(
  [config.publicUrl, ...config.corsOrigins].filter(Boolean).map((url) => new URL(url).origin)
);

// Requests without an Origin header don't come from a page in a browser.
function isAllowedOrigin(origin, headers) {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const forwarded = config.trustProxy && headers["x-forwarded-host"];
  return host === (forwarded || headers.host);
}

// Stops other websites from acting with a signed-in person's cookie.
function checkOrigin(req, res, next) {
  if (!SAFE_METHODS.has(req.method) && !isAllowedOrigin(req.get("origin"), req.headers)) {
    throw new HttpError(403, "This request came from another website.", "BAD_ORIGIN");
  }
  next();
}

const MINUTE = 60 * 1000;

// Signed-in staff each get their own allowance, because an office often shares
// one address. Everyone else is counted by address.
function sessionOrAddress(req) {
  const session = verifySession(req.cookies?.[COOKIE_NAME] || "");
  return session ? `user:${session.sub}` : ipKeyGenerator(req.ip);
}

const limiter = (limit, windowMs, message, options = {}) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => config.isTest && !process.env.TEST_RATE_LIMITS,
    handler: (req, res, next) => next(new HttpError(429, message, "RATE_LIMITED")),
    ...options,
  });

module.exports = {
  isAllowedOrigin,
  checkOrigin,
  limits: {
    api: limiter(600, 5 * MINUTE, "Too many requests. Wait a few minutes and try again.", {
      keyGenerator: sessionOrAddress,
    }),
    login: limiter(10, 15 * MINUTE, "Too many failed sign-ins. Try again in 15 minutes.", {
      skipSuccessfulRequests: true,
    }),
    intake: limiter(20, 60 * MINUTE, "Too many complaints from this network. Try again later."),
    message: limiter(60, 60 * MINUTE, "Too many messages from this network. Try again later."),
    lookup: limiter(30, 15 * MINUTE, "Too many attempts. Try again in 15 minutes."),
    assist: limiter(60, 10 * MINUTE, "Too many AI requests. Wait a few minutes and try again.", {
      keyGenerator: (req) => String(req.user._id),
    }),
  },
};
