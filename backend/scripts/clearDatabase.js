// Deletes every complaint and notification. Accounts and settings stay.
// npm run clear-db -- --yes
const mongoose = require("mongoose");
const { connectDB } = require("../database");
const Complaint = require("../models/complaint");
const Notification = require("../models/notification");

async function main() {
  await connectDB();
  const count = await Complaint.countDocuments();
  const where = `${mongoose.connection.host}/${mongoose.connection.name}`;
  if (!process.argv.includes("--yes")) {
    console.log(`This would permanently delete ${count} complaints from ${where}.`);
    console.log("To go ahead, run: npm run clear-db -- --yes");
    return;
  }
  await Promise.all([Complaint.deleteMany({}), Notification.deleteMany({})]);
  console.log(`Deleted ${count} complaints from ${where}.`);
}

main()
  .catch((error) => {
    console.error("Could not clear the database:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
