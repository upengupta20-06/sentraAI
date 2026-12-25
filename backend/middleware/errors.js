const { ZodError } = require("zod");
const mongoose = require("mongoose");
const logger = require("../config/logger");

class HttpError extends Error {
  constructor(status, message, code = undefined) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const notFound = (what) => new HttpError(404, `${what} was not found.`, "NOT_FOUND");

function toResponse(error) {
  if (error instanceof HttpError) {
    return { status: error.status, body: { message: error.message, code: error.code } };
  }
  if (error instanceof ZodError) {
    const fields = {};
    for (const issue of error.issues) fields[issue.path.join(".") || "form"] ??= issue.message;
    return {
      status: 400,
      body: { message: Object.values(fields)[0] || "Check the form.", code: "INVALID", fields },
    };
  }
  if (error instanceof mongoose.Error.VersionError) {
    return {
      status: 409,
      body: { message: "Someone else just changed this complaint. Reload and try again.", code: "CONFLICT" },
    };
  }
  // Body parser errors carry their own 4xx status.
  if (error.expose && error.status >= 400 && error.status < 500) {
    return { status: error.status, body: { message: "The request could not be read.", code: "BAD_REQUEST" } };
  }
  return { status: 500, body: { message: "Something went wrong on our side. Try again.", code: "SERVER_ERROR" } };
}

// Express recognises error handlers by their four parameters.
// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
  const { status, body } = toResponse(error);
  if (status >= 500) (req.log || logger).error({ err: error }, "Request failed");
  if (res.headersSent) return res.destroy(error);
  return res.status(status).json({ error: body });
}

module.exports = { HttpError, notFound, errorHandler };
