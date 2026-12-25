const mongoose = require("mongoose");

const NotificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  type: { type: String, required: true },
  title: { type: String, required: true },
  body: { type: String, default: "" },
  complaint: { type: mongoose.Schema.Types.ObjectId, ref: "Complaint", default: null },
  readAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
});

NotificationSchema.index({ user: 1, createdAt: -1 });
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

module.exports = mongoose.model("Notification", NotificationSchema);
