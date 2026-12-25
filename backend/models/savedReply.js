const mongoose = require("mongoose");
const { CATEGORIES } = require("../config/constants");

const SavedReplySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    body: { type: String, required: true, maxlength: 4000 },
    category: { type: String, enum: [...CATEGORIES, null], default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SavedReply", SavedReplySchema);
