const express = require("express");
const Complaint = require("../models/complaint");
const { CATEGORIES } = require("../config/constants");
const { HttpError, notFound } = require("../middleware/errors");
const { requireTrackToken } = require("../middleware/auth");
const { limits } = require("../middleware/security");
const { createComplaint, addCustomerMessage, rateComplaint } = require("../services/complaints");
const { getSettings } = require("../services/settings");
const { signTrack } = require("../services/tokens");
const { toPublic } = require("../services/present");
const schemas = require("./schemas");

const router = express.Router();

router.get("/config", async (req, res) => {
  const { companyName } = await getSettings();
  res.json({ companyName, categories: CATEGORIES });
});

router.post("/complaints", limits.intake, async (req, res) => {
  // People never see this field, so only bots fill it in.
  if (req.body?.website) throw new HttpError(400, "The complaint could not be sent.", "REJECTED");
  const input = schemas.intake.parse(req.body);
  const complaint = await createComplaint({ ...input, channel: "portal" });
  res.status(201).json({ token: signTrack(complaint._id), complaint: toPublic(complaint) });
});

router.post("/track", limits.lookup, async (req, res) => {
  const { reference, email } = schemas.track.parse(req.body);
  const complaint = await Complaint.findOne({ reference }).lean();
  // The same answer for a wrong reference and a wrong email.
  if (!complaint || !complaint.customer.email || complaint.customer.email !== email) {
    throw new HttpError(404, "No complaint matches that reference and email address.", "NOT_FOUND");
  }
  res.json({ token: signTrack(complaint._id), complaint: toPublic(complaint) });
});

router.get("/track", requireTrackToken, async (req, res) => {
  const complaint = await Complaint.findById(req.complaintId).lean();
  if (!complaint) throw notFound("The complaint");
  res.json({ complaint: toPublic(complaint) });
});

router.post("/track/messages", limits.message, requireTrackToken, async (req, res) => {
  const { message } = schemas.customerMessage.parse(req.body);
  res.status(201).json({ complaint: toPublic(await addCustomerMessage(req.complaintId, message)) });
});

router.post("/track/rating", limits.message, requireTrackToken, async (req, res) => {
  const rating = schemas.rating.parse(req.body);
  res.json({ complaint: toPublic(await rateComplaint(req.complaintId, rating)) });
});

module.exports = router;
