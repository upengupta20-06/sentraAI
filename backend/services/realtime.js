const { Server } = require("socket.io");
const { parseCookie } = require("cookie");
const config = require("../config");
const User = require("../models/user");
const { COOKIE_NAME, verifySession, verifyTrack } = require("./tokens");

const STAFF_ROOM = "staff";
const userRoom = (id) => `user:${id}`;
const trackRoom = (id) => `track:${id}`;

let io = null;

async function authenticateStaff(socket, next) {
  try {
    const token = parseCookie(socket.request.headers.cookie || "")[COOKIE_NAME];
    const session = token && verifySession(token);
    const user = session && (await User.findById(session.sub).lean());
    if (!user || !user.active || user.tokenVersion !== session.v || user.mustChangePassword) {
      return next(new Error("unauthorized"));
    }
    socket.data.userId = String(user._id);
    // A socket must not outlive the session that opened it.
    socket.data.expiresAt = session.exp * 1000;
    return next();
  } catch (error) {
    return next(error);
  }
}

function startRealtime(server, isAllowedOrigin) {
  io = new Server(server, {
    cors: { origin: config.corsOrigins, credentials: true },
    // Browsers don't apply same-origin rules to WebSockets, so check here.
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req.headers.origin, req.headers)),
  });

  io.use(authenticateStaff);
  io.on("connection", (socket) => {
    socket.join([STAFF_ROOM, userRoom(socket.data.userId)]);
    const timer = setTimeout(() => socket.disconnect(true), socket.data.expiresAt - Date.now());
    socket.on("disconnect", () => clearTimeout(timer));
  });

  // Customers on the tracking page. They only learn that something changed.
  const track = io.of("/track");
  track.use((socket, next) => {
    const claims = verifyTrack(socket.handshake.auth?.token || "");
    if (!claims) return next(new Error("unauthorized"));
    socket.data.complaintId = claims.sub;
    return next();
  });
  track.on("connection", (socket) => socket.join(trackRoom(socket.data.complaintId)));

  return io;
}

const toStaff = (event, payload) => io?.to(STAFF_ROOM).emit(event, payload);
const toUser = (userId, event, payload) => io?.to(userRoom(userId)).emit(event, payload);
const toCustomer = (complaintId) => io?.of("/track").to(trackRoom(complaintId)).emit("updated");
const disconnectUser = (userId) => io?.in(userRoom(userId)).disconnectSockets(true);

async function stopRealtime() {
  if (io) await io.close();
  io = null;
}

module.exports = { startRealtime, stopRealtime, toStaff, toUser, toCustomer, disconnectUser };
