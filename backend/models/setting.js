const mongoose = require("mongoose");

// One document, with the fixed id "app".
const SettingSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "app" },
    companyName: String,
    slaHours: { type: mongoose.Schema.Types.Mixed },
    priorityCaps: { type: mongoose.Schema.Types.Mixed },
    warnPercent: Number,
    autoEscalate: Boolean,
  },
  { timestamps: true }
);

module.exports = mongoose.model("Setting", SettingSchema);
