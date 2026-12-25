const mongoose = require("mongoose");
const { STATUSES, LEVELS, SENTIMENTS, CATEGORIES } = require("../config/constants");

const { Schema } = mongoose;

const HistorySchema = new Schema({
  // customer: written by the customer. reply: sent to the customer.
  // note: visible to staff only. event: a recorded change.
  type: { type: String, enum: ["customer", "reply", "note", "event"], required: true },
  message: { type: String, required: true },
  // Events shown to the customer, such as status changes.
  public: { type: Boolean, default: false },
  author: { type: Schema.Types.ObjectId, ref: "User", default: null },
  authorName: { type: String, default: "" },
  timestamp: { type: Date, default: Date.now },
});

const ComplaintSchema = new Schema(
  {
    reference: { type: String, required: true, unique: true },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    text: { type: String, required: true, maxlength: 5000 },
    channel: { type: String, enum: ["portal", "agent"], default: "portal" },
    customer: {
      name: { type: String, default: "", trim: true },
      email: { type: String, default: "", trim: true, lowercase: true },
      phone: { type: String, default: "", trim: true },
    },

    // Triage
    category: { type: String, enum: CATEGORIES, default: "General" },
    severity: { type: String, enum: LEVELS, default: "Medium" },
    priority: { type: String, enum: LEVELS, default: "Medium" },
    sentiment: { type: String, enum: SENTIMENTS, default: "Neutral" },
    product: { type: String, default: "" },
    rootCause: { type: String, default: "" },
    nextBestAction: { type: String, default: "" },
    regulatoryFlag: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
    analysisSource: { type: String, enum: ["ai", "rules"], default: "rules" },
    // Set once a person changes the triage, so a late AI result never overwrites them.
    triageEdited: { type: Boolean, default: false },
    similar: [
      {
        _id: false,
        complaint: { type: Schema.Types.ObjectId, ref: "Complaint" },
        reference: String,
        subject: String,
        score: Number,
      },
    ],

    // Workflow
    status: { type: String, enum: STATUSES, default: "Open" },
    assignee: { type: Schema.Types.ObjectId, ref: "User", default: null },
    firstResponseAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    history: { type: [HistorySchema], default: [] },

    // SLA
    slaStartedAt: { type: Date, default: Date.now },
    slaDeadline: { type: Date, required: true },
    slaWarnAt: { type: Date, required: true },
    slaWarned: { type: Boolean, default: false },
    slaPausedAt: { type: Date, default: null },
    slaPausedMs: { type: Number, default: 0 },
    slaMet: { type: Boolean, default: null },
    escalated: { type: Boolean, default: false },
    escalatedAt: { type: Date, default: null },

    rating: {
      score: { type: Number, min: 1, max: 5, default: null },
      comment: { type: String, default: "" },
      at: { type: Date, default: null },
    },
  },
  { timestamps: true, optimisticConcurrency: true }
);

ComplaintSchema.index({ createdAt: -1 });
ComplaintSchema.index({ status: 1, slaDeadline: 1 });
ComplaintSchema.index({ assignee: 1, status: 1 });
ComplaintSchema.index({ category: 1, createdAt: -1 });
ComplaintSchema.index({ resolvedAt: -1 });
ComplaintSchema.index({ subject: "text", text: "text" }, { name: "complaint_text" });

module.exports = mongoose.model("Complaint", ComplaintSchema);
