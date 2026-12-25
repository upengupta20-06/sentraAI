const mongoose = require("mongoose");
const { ROLES } = require("../config/constants");

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: "agent" },
    active: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    // Raising this number signs the person out everywhere.
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", UserSchema);
