const AuditLog = require("../models/auditLog");
const logger = require("../config/logger");

// A failed audit write must not undo the action it describes, so it is logged.
async function audit(req, action, { target = "", detail = "", actor = req?.user } = {}) {
  try {
    await AuditLog.create({
      actor: actor?._id || null,
      actorName: actor?.name || "System",
      action,
      target,
      detail,
      ip: req?.ip || "",
    });
  } catch (error) {
    logger.error({ err: error, action, target }, "Could not write the audit log");
  }
}

module.exports = { audit };
