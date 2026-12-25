const User = require("../models/user");
const { HttpError } = require("./errors");
const { COOKIE_NAME, verifySession, verifyTrack } = require("../services/tokens");

const signInAgain = () => new HttpError(401, "Sign in to continue.", "UNAUTHENTICATED");

async function loadUser(req) {
  const session = verifySession(req.cookies?.[COOKIE_NAME] || "");
  if (!session) return null;
  const user = await User.findById(session.sub).lean();
  return user && user.active && user.tokenVersion === session.v ? user : null;
}

// Any signed-in person, including one who still has to replace a temporary password.
async function requireSession(req, res, next) {
  req.user = await loadUser(req);
  if (!req.user) throw signInAgain();
  next();
}

function requirePasswordSet(req, res, next) {
  if (req.user.mustChangePassword) {
    throw new HttpError(403, "Choose a new password first.", "PASSWORD_CHANGE_REQUIRED");
  }
  next();
}

const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      throw new HttpError(403, "Your role doesn't allow this.", "FORBIDDEN");
    }
    next();
  };

function requireTrackToken(req, res, next) {
  const token = (req.get("authorization") || "").replace(/^Bearer /, "");
  const claims = verifyTrack(token);
  if (!claims) throw new HttpError(401, "Look up your complaint again to continue.", "TRACK_EXPIRED");
  req.complaintId = claims.sub;
  next();
}

module.exports = {
  requireSession,
  requireStaff: [requireSession, requirePasswordSet],
  requireAdmin: requireRole("admin"),
  requireAgent: requireRole("admin", "agent"),
  requireTrackToken,
};
