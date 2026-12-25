process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-the-check";
process.env.OPENAI_API_KEY = "";

const mongoose = require("mongoose");
const request = require("supertest");
const { connectDB } = require("../database");
const { createApp } = require("../app");
const User = require("../models/user");
const { prepareDatabase } = require("../services/bootstrap");
const { backgroundIdle } = require("../services/complaints");
const { hashPassword } = require("../services/tokens");

const PASSWORD = "correct-horse-battery";
let memoryServer = null;

// Uses TEST_MONGO_URI when it is set, and downloads a temporary MongoDB otherwise.
async function startDatabase(name) {
  let uri = process.env.TEST_MONGO_URI;
  if (uri) {
    uri = `${uri.replace(/\/+$/, "")}/sentra_test_${name}`;
  } else {
    const { MongoMemoryServer } = require("mongodb-memory-server");
    memoryServer = await MongoMemoryServer.create();
    uri = memoryServer.getUri(`sentra_test_${name}`);
  }
  await connectDB(uri);
  await mongoose.connection.dropDatabase();
  await prepareDatabase();
}

async function stopDatabase() {
  await backgroundIdle();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await memoryServer?.stop();
}

async function createUser(role, overrides = {}) {
  return User.create({
    name: `${role} person`,
    email: `${role}-${Math.random().toString(36).slice(2)}@example.com`,
    role,
    passwordHash: await hashPassword(PASSWORD),
    ...overrides,
  });
}

async function signIn(app, user) {
  const agent = request.agent(app);
  await agent.post("/api/auth/login").send({ email: user.email, password: PASSWORD }).expect(200);
  return agent;
}

const complaintInput = (overrides = {}) => ({
  subject: "Charged twice",
  text: "I was charged twice for one order and I would like the duplicate payment refunded.",
  customer: { name: "Priya Nair", email: "priya@example.com" },
  ...overrides,
});

module.exports = { PASSWORD, createApp, request, startDatabase, stopDatabase, createUser, signIn, complaintInput };
