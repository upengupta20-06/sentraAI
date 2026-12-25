// Creates an admin account: npm run create-admin -- you@company.com "Your Name"
const mongoose = require("mongoose");
const { connectDB } = require("../database");
const User = require("../models/user");
const { hashPassword, temporaryPassword } = require("../services/tokens");
const schemas = require("../routes/schemas");

async function main() {
  const [emailArg, nameArg = "Administrator"] = process.argv.slice(2);
  if (!emailArg) {
    throw new Error('Pass an email address: npm run create-admin -- you@company.com "Your Name"');
  }
  const { email, name } = schemas.newUser.parse({ email: emailArg, name: nameArg, role: "admin" });

  await connectDB();
  if (await User.exists({ email })) throw new Error(`${email} already has an account.`);
  const password = temporaryPassword();
  await User.create({
    email,
    name,
    role: "admin",
    passwordHash: await hashPassword(password),
    mustChangePassword: true,
  });
  console.log(`\nCreated an admin account.\n\n  Email:               ${email}\n  Temporary password:  ${password}\n`);
  console.log("You will choose your own password when you first sign in.\n");
}

main()
  .catch((error) => {
    console.error(error.issues?.[0]?.message || error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
