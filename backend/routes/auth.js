const express = require("express");
const User = require("../models/user");
const { HttpError } = require("../middleware/errors");
const { requireSession, requireStaff } = require("../middleware/auth");
const { limits } = require("../middleware/security");
const { audit } = require("../services/audit");
const { disconnectUser } = require("../services/realtime");
const { toUser } = require("../services/present");
const tokens = require("../services/tokens");
const config = require("../config");
const schemas = require("./schemas");

const router = express.Router();

const cookieOptions = (req) => ({
  httpOnly: true,
  sameSite: "lax",
  secure: req.secure || config.publicUrl.startsWith("https://"),
  path: "/",
});

const startSession = (req, res, user) =>
  res.cookie(tokens.COOKIE_NAME, tokens.signSession(user), {
    ...cookieOptions(req),
    maxAge: config.sessionHours * 60 * 60 * 1000,
  });

router.post("/login", limits.login, async (req, res) => {
  const { email, password } = schemas.login.parse(req.body);
  const user = await User.findOne({ email }).select("+passwordHash");
  const matches = await tokens.verifyPassword(password, user?.passwordHash);
  if (!matches || !user.active) {
    await audit(req, "auth.failed", { target: email });
    throw new HttpError(401, "The email or password is wrong.", "BAD_CREDENTIALS");
  }
  user.lastLoginAt = new Date();
  await user.save();
  startSession(req, res, user);
  await audit(req, "auth.login", { actor: user, target: user.email });
  res.json({ user: toUser(user) });
});

router.post("/logout", (req, res) => {
  res.clearCookie(tokens.COOKIE_NAME, cookieOptions(req));
  res.status(204).end();
});

router.get("/me", requireSession, (req, res) => res.json({ user: toUser(req.user) }));

router.patch("/me", requireStaff, async (req, res) => {
  const { name } = schemas.profile.parse(req.body);
  const user = await User.findByIdAndUpdate(req.user._id, { name }, { returnDocument: "after" });
  res.json({ user: toUser(user) });
});

router.post("/password", requireSession, limits.login, async (req, res) => {
  const { current, next } = schemas.passwordChange.parse(req.body);
  const user = await User.findById(req.user._id).select("+passwordHash");
  if (!(await tokens.verifyPassword(current, user.passwordHash))) {
    throw new HttpError(400, "Your current password is wrong.", "BAD_CREDENTIALS");
  }
  if (current === next) throw new HttpError(400, "Choose a password you haven't used here.", "SAME_PASSWORD");
  user.passwordHash = await tokens.hashPassword(next);
  user.mustChangePassword = false;
  user.tokenVersion += 1;
  await user.save();
  disconnectUser(user._id);
  startSession(req, res, user);
  await audit(req, "auth.password-changed", { target: user.email });
  res.json({ user: toUser(user) });
});

module.exports = router;
