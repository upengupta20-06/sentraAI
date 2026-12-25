// Fills an empty database with sample data: npm run seed
// To replace what is there: npm run seed -- --reset
const mongoose = require("mongoose");
const { connectDB } = require("../database");
const Complaint = require("../models/complaint");
const User = require("../models/user");
const SavedReply = require("../models/savedReply");
const { analyzeWithRules, draftWithRules } = require("../ai/rules");
const { findSimilar } = require("../ai/similarity");
const { prepareDatabase } = require("../services/bootstrap");
const { newReference, event } = require("../services/complaints");
const { getSettings } = require("../services/settings");
const { hashPassword } = require("../services/tokens");
const sla = require("../services/sla");
const config = require("../config");

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const DEMO_PASSWORD = "sentra-demo-pass";

const DEMO_ACCOUNTS = [
  { name: "Maya Fernandes", email: "admin@example.com", role: "admin" },
  { name: "Arjun Mehta", email: "arjun@example.com", role: "agent" },
  { name: "Sofia Lindqvist", email: "sofia@example.com", role: "agent" },
  { name: "Daniel Okafor", email: "daniel@example.com", role: "agent" },
  { name: "Hana Sato", email: "viewer@example.com", role: "viewer" },
];

const CUSTOMERS = [
  "Priya Nair", "Tom Becker", "Lucía Romero", "James Whitfield", "Aisha Khan", "Noah Dubois", "Mei Lin",
  "Oliver Grant", "Fatima Zahra", "Ben Carter", "Ingrid Solberg", "Rahul Verma", "Chloe Martin", "Samuel Osei",
  "Elena Petrova", "Diego Alvarez", "Grace Kim", "Hassan Ali", "Nora Byrne", "Victor Hugo Lima",
];

const STORIES = [
  ["Charged twice for one order", "I was charged twice for order 48213. My bank shows two payments of 89.90 on the same day and I only placed one order. Please refund the duplicate."],
  ["Refund promised, never arrived", "Your team promised a refund for my returned headphones three weeks ago and the money is still not in my account. This is the third time I am asking."],
  ["Payment failed but money was deducted", "The payment page showed an error and said the payment failed, but the amount was deducted from my card. I have no order confirmation."],
  ["Subscription renewed after I cancelled", "I cancelled my subscription in March and you still charged my card for another year. I want this payment reversed."],
  ["Invoice shows the wrong amount", "The invoice for last month does not match the plan I am on. I am paying for 5 seats and was billed for 8."],
  ["Parcel marked delivered, nothing here", "Tracking says my parcel was delivered yesterday at 14:05 but nothing arrived and none of my neighbours have it."],
  ["Delivery two weeks late", "My delivery was due on the 3rd and the courier keeps moving the date. Nobody replies to my emails about the shipment."],
  ["Left in the rain by the courier", "The courier left the package outside in the rain and the box was soaked. The driver did not ring the bell."],
  ["Wrong delivery address used", "My order was shipped to my old address even though I updated it before the package was dispatched."],
  ["Locked out of my account", "I am locked out of my account after too many login attempts and the password reset email never arrives. I need access today."],
  ["Verification code never arrives", "I cannot sign in because the verification code does not reach my phone. I have tried five times since this morning."],
  ["Someone changed my password", "I got an email saying my password was changed and it was not me. I think my account was hacked and there is an unauthorised purchase on it."],
  ["App crashes when I open my orders", "The app crashes every time I open the orders page since the last update. I am on Android 15."],
  ["Checkout page keeps freezing", "The checkout page freezes after I enter my address. I tried two browsers and the website shows an error each time."],
  ["Very slow since the update", "The website has been very slow since the update. Every screen takes about ten seconds to load."],
  ["Blender stopped working after a week", "The blender I bought stopped working after one week. It is clearly defective and I would like a replacement."],
  ["Received the wrong size", "I ordered a medium jacket and received an extra large. The label on the bag was correct but the wrong item was inside."],
  ["Charger got dangerously hot", "The charger that came with the lamp got so hot that it melted the plug. This is unsafe and I am worried it could have caught fire."],
  ["My data was shared without consent", "I received marketing calls from a company that says it got my number from you. I never agreed to that. This is a privacy breach and I will contact the regulator."],
  ["Taking this to consumer court", "You have ignored four emails about my broken washing machine. My lawyer is preparing a claim for consumer court unless I hear back this week."],
  ["Support chat closed on me", "I waited forty minutes in the chat and the agent closed it without answering. That was rude and unhelpful."],
  ["Suggestion for the order page", "Small suggestion: it would be nice to see the delivery window on the order page. Otherwise I am happy with the service, thank you."],
  ["Question about warranty length", "I have a question about how long the warranty on the kettle lasts. The page does not say."],
  ["Store hours are wrong online", "The opening hours on your site are wrong for the Harbour Street store. I drove there and it was closed."],
];

const FOLLOW_UPS = [
  "Thanks for getting back to me. I have sent the details you asked for.",
  "Any news on this? I would like to know when it will be sorted.",
  "I checked again this morning and nothing has changed on my side.",
];
const NOTES = [
  "Spoke to the finance team. They can see both transactions and will reverse the second one.",
  "Carrier opened a trace. They answer within two working days.",
  "Customer has contacted us before about the same thing, see the similar complaints.",
  "Verified the customer's identity by phone.",
];
const RATING_NOTES = ["Quick and friendly, thank you.", "Sorted in the end, but it took a while.", ""];

const SAVED_REPLIES = [
  { title: "Ask for the order number", category: null, body: "Hi {{name}},\n\nThank you for getting in touch. Could you send us your order number, so we can look into this right away?\n\nYour reference is {{reference}}." },
  { title: "Refund approved", category: "Payment Issue", body: "Hi {{name}},\n\nWe have approved your refund. It normally reaches your account within 5 to 7 working days, depending on your bank.\n\nYour reference is {{reference}}." },
  { title: "Carrier trace opened", category: "Delivery Issue", body: "Hi {{name}},\n\nWe have asked the carrier to trace your parcel. They usually answer within two working days, and we will update you here as soon as we hear back." },
  { title: "Identity check", category: "Account Access", body: "Hi {{name}},\n\nBefore we can restore your access, we need to confirm it is you. Please reply with the month you opened the account. Never send us your password." },
];

// The same sequence on every run, so screenshots and demos look alike.
function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

async function seed({ now = new Date() } = {}) {
  await prepareDatabase();
  const random = createRandom(20);
  const pick = (items) => items[Math.floor(random() * items.length)];
  const settings = await getSettings();

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const users = await User.insertMany(DEMO_ACCOUNTS.map((account) => ({ ...account, passwordHash })));
  const agents = users.filter((user) => user.role !== "viewer");
  await SavedReply.insertMany(SAVED_REPLIES);

  const build = (story, createdAt, { open = false, assigned = true, dueInHours = null } = {}) => {
    const [subject, text] = story;
    const customerName = pick(CUSTOMERS);
    const agent = pick(agents);
    const at = (hours) => new Date(createdAt.getTime() + hours * HOUR);
    const { regulatoryFlag, ...analysis } = analyzeWithRules(`${subject}. ${text}`);
    const complaint = {
      reference: newReference(),
      subject,
      text,
      channel: random() < 0.8 ? "portal" : "agent",
      customer: {
        name: customerName,
        email: `${customerName.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(/ /g, ".")}@example.com`,
        phone: "",
      },
      ...analysis,
      regulatoryFlag,
      priority: regulatoryFlag && ["Low", "Medium"].includes(analysis.severity) ? "High" : analysis.severity,
      status: regulatoryFlag ? "Regulatory Review" : "Open",
      createdAt,
      updatedAt: createdAt,
      slaStartedAt: createdAt,
      history: [{ type: "customer", message: text, public: true, authorName: customerName, timestamp: createdAt }],
    };
    sla.applyDeadline(complaint, settings);
    const add = (item, time) => {
      complaint.history.push({ ...item, timestamp: time });
      complaint.updatedAt = time;
    };

    if (open && dueInHours !== null) {
      // Place this one at an exact point relative to its deadline.
      const shift = now.getTime() + dueInHours * HOUR - complaint.slaDeadline.getTime();
      for (const field of ["createdAt", "slaStartedAt"]) complaint[field] = new Date(createdAt.getTime() + shift);
      complaint.updatedAt = complaint.createdAt;
      complaint.history[0].timestamp = complaint.createdAt;
      sla.applyDeadline(complaint, settings);
    }
    const started = complaint.createdAt.getTime();
    const age = (now.getTime() - started) / HOUR;

    if (open) {
      if (assigned) {
        complaint.assignee = agent._id;
        add(event(`Assigned to ${agent.name}`, users[0]), new Date(started + age * 0.2 * HOUR));
        if (random() < 0.6) {
          const replied = new Date(started + age * 0.4 * HOUR);
          add({ type: "reply", public: true, author: agent._id, authorName: agent.name, message: draftWithRules(complaint, "friendly", settings.companyName) }, replied);
          complaint.firstResponseAt = replied;
          if (complaint.status === "Open") complaint.status = "In Progress";
          if (random() < 0.5) add({ type: "note", author: agent._id, authorName: agent.name, message: pick(NOTES) }, new Date(started + age * 0.6 * HOUR));
          if (random() < 0.4) add({ type: "customer", public: true, authorName: customerName, message: pick(FOLLOW_UPS) }, new Date(started + age * 0.8 * HOUR));
        }
      }
      if (complaint.slaDeadline <= now) {
        complaint.escalated = true;
        complaint.escalatedAt = complaint.slaDeadline;
        complaint.slaWarned = true;
        complaint.priority = "Critical";
        if (complaint.status !== "Regulatory Review") complaint.status = "Escalated";
        add(event("Deadline missed. Escalated automatically"), complaint.slaDeadline);
      }
      return complaint;
    }

    const allowed = (complaint.slaDeadline - createdAt) / HOUR;
    const wanted = allowed * (random() < 0.88 ? 0.15 + random() * 0.6 : 1.1 + random() * 0.8);
    const duration = Math.min(wanted, age * 0.9);
    complaint.assignee = agent._id;
    add(event(`Assigned to ${agent.name}`, users[0]), at(duration * 0.05));
    complaint.firstResponseAt = at(duration * (0.1 + random() * 0.2));
    add({ type: "reply", public: true, author: agent._id, authorName: agent.name, message: draftWithRules(complaint, "friendly", settings.companyName) }, complaint.firstResponseAt);
    if (random() < 0.5) add({ type: "customer", public: true, authorName: customerName, message: pick(FOLLOW_UPS) }, at(duration * 0.5));
    if (random() < 0.4) add({ type: "note", author: agent._id, authorName: agent.name, message: pick(NOTES) }, at(duration * 0.6));
    complaint.resolvedAt = at(duration);
    complaint.status = "Resolved";
    complaint.slaMet = complaint.resolvedAt <= complaint.slaDeadline;
    if (!complaint.slaMet) complaint.escalated = true;
    add(event("Status changed to Resolved", agent, { isPublic: true }), complaint.resolvedAt);
    if (random() < 0.6) {
      const score = complaint.slaMet ? pick([4, 5, 5, 4, 3]) : pick([2, 3, 4, 1]);
      complaint.rating = { score, comment: pick(RATING_NOTES), at: at(duration + 1) };
      add(event(`Customer rated the outcome ${score} out of 5`, { name: customerName }), at(duration + 1));
    }
    return complaint;
  };

  const complaints = [];
  for (let day = 58; day >= 1; day -= 1) {
    const weekday = new Date(now - day * DAY).getUTCDay();
    const volume = Math.round((weekday === 0 || weekday === 6 ? 3 : 7) + random() * 4);
    for (let i = 0; i < volume; i += 1) {
      // Busiest around midday.
      const received = new Date(Math.floor((now - day * DAY) / DAY) * DAY + (6 + (random() + random() + random()) * 5) * HOUR);
      complaints.push(build(pick(STORIES), received));
    }
  }

  // Today's work, spread from missed deadlines to plenty of time left.
  const today = [
    [11, -5], [9, -1.5], [2, 0.4], [18, 0.8], [6, 1.6], [0, 2.2], [17, 2.9], [10, 3.4], [15, 7],
    [1, 5], [19, 6.5], [12, 9], [3, 8], [5, 14], [7, 10], [13, 16], [8, 20], [16, 28], [20, 11], [21, 40], [22, 36], [23, 44],
  ];
  today.forEach(([story, dueInHours], index) =>
    complaints.push(build(STORIES[story], now, { open: true, assigned: index % 3 !== 2, dueInHours }))
  );
  // A burst of the same problem, which shows up as a spike.
  for (let i = 0; i < 4; i += 1) {
    complaints.push(build(STORIES[2], now, { open: true, assigned: false, dueInHours: 9 + i * 0.7 }));
  }

  // Keep the given dates instead of stamping everything with the current time.
  await Complaint.insertMany(complaints, { timestamps: false });
  for (const complaint of await Complaint.find({ status: { $ne: "Resolved" } }).lean()) {
    const similar = await findSimilar({ ...complaint, excludeId: complaint._id });
    await Complaint.updateOne({ _id: complaint._id }, { similar }, { timestamps: false });
  }
  return { complaints: complaints.length, users: users.length };
}

async function main() {
  if (config.isProduction && !process.argv.includes("--force")) {
    throw new Error("Sample data has a public password. Not adding it with NODE_ENV=production.");
  }
  await connectDB();
  const existing = (await Complaint.estimatedDocumentCount()) + (await User.estimatedDocumentCount());
  if (existing && !process.argv.includes("--reset")) {
    throw new Error(
      `${mongoose.connection.name} already has data. To delete all of it and start again: npm run seed -- --reset`
    );
  }
  if (existing) await mongoose.connection.dropDatabase();
  const result = await seed();
  console.log(`Added ${result.complaints} complaints and ${result.users} accounts. Password for all: ${DEMO_PASSWORD}`);
  for (const { email, role } of DEMO_ACCOUNTS) console.log(`  ${role.padEnd(7)} ${email}`);
}

module.exports = { seed, DEMO_ACCOUNTS, DEMO_PASSWORD };

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
