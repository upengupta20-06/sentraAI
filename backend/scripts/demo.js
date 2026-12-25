// Runs the whole app with sample data and a throwaway in-memory database.
const crypto = require("crypto");
const { MongoMemoryServer } = require("mongodb-memory-server");

async function main() {
  console.log("Starting a temporary database. The first run downloads MongoDB, which can take a minute.");
  const mongo = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongo.getUri("sentraai-demo");
  process.env.JWT_SECRET = crypto.randomBytes(48).toString("hex");
  process.env.LOG_LEVEL ||= "warn";

  const { connectDB } = require("../database");
  const { seed, DEMO_ACCOUNTS, DEMO_PASSWORD } = require("./seed");
  await connectDB();
  await seed();
  await require("mongoose").disconnect();
  await require("../server").start();

  const accounts = DEMO_ACCOUNTS.map(({ email, role }) => `  ${role.padEnd(7)} ${email}`).join("\n");
  const { port } = require("../config");
  console.log(`\nOpen http://localhost:${port}/app for staff, or http://localhost:${port} for customers.`);
  console.log(`\nDemo accounts (password: ${DEMO_PASSWORD})\n${accounts}\n\nNothing is kept when you stop the server.\n`);
}

main().catch((error) => {
  console.error("Could not start the demo:", error.message);
  process.exit(1);
});
