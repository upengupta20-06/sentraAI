# SentraAI

SentraAI is a customer complaint desk. Customers report a problem and follow its progress on a public portal. Your team works through complaints in a shared workspace that sorts them, tracks their deadlines and updates live.

![The team overview, with open complaints sorted by deadline](docs/images/overview.png)

**Recent update, 25-12-2026:** version 2.0 is a full rebuild with accounts and roles, a customer portal, live deadlines, analytics and a new design. See [what changed](CHANGELOG.md).

## Why it exists

Complaints that arrive in inboxes and spreadsheets get lost, answered twice or answered late. SentraAI gives each one an owner, a priority and a deadline from the moment it arrives, and lets the customer see where it stands without having to ask.

## What it does

**For customers**

- Report a problem without an account and get a reference straight away.
- Follow progress, reply to support and rate the outcome.

**For your team**

- Work from a queue with search, filters, bulk changes and CSV export, or from a drag-and-drop board.
- See live countdowns to each deadline. The clock stops while you wait for the customer.
- Get warned before a deadline. Missed ones escalate automatically.
- Reply, leave internal notes, insert saved replies and draft answers in three tones.
- Spot similar complaints and sudden rises in a category.
- Read analytics on volume, speed, deadlines, ratings and workload.
- Press Ctrl+K (⌘K on a Mac) to search or jump anywhere.

**For admins**

- Manage people and roles, deadline rules, saved replies and the audit log.

**AI is optional.** With an OpenAI key, new complaints are analysed by AI, and drafts and summaries use it too. Without one, or if OpenAI is down, built-in keyword rules do the same jobs. Nothing is ever sent to a customer automatically.

## How a complaint moves

1. **It arrives.** A customer fills in the portal form, or an agent logs it after a call or email. It gets a reference such as `SNT-8FH88U5H`.
2. **It is sorted.** The category, severity, mood and legal risk are worked out, and similar complaints are linked. Fraud, safety and legal cases alert the admins at once.
3. **The clock starts.** The deadline comes from the category and priority, using rules an admin can change.
4. **The team works on it.** Agents assign it, reply and leave notes. The customer sees replies live on the tracking page.
5. **It is resolved or escalated.** A missed deadline raises it to Critical and alerts the assignee and admins. Once it is resolved, the customer can rate the outcome, or reply to reopen it.

## Screenshots

| Customer portal | Board, dark theme |
| --- | --- |
| ![The form customers use to report a problem](docs/images/customer-portal.png) | ![Complaints as cards in columns by status](docs/images/board-dark.png) |

![Analytics with volume, speed, deadlines and ratings](docs/images/analytics.png)

## Who can do what

| | Viewer | Agent | Admin |
| --- | :---: | :---: | :---: |
| Read complaints and analytics | ✓ | ✓ | ✓ |
| Reply, assign, change and export complaints | | ✓ | ✓ |
| Manage people, rules and saved replies | | | ✓ |
| Read the audit log and delete complaints | | | ✓ |

## Try it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm run setup
```

```bash
npm run demo
```

Open <http://localhost:5000> for the customer portal and <http://localhost:5000/app> for the workspace. The demo uses sample data and a temporary database, so nothing is kept. The first run downloads MongoDB.

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@example.com` | `sentra-demo-pass` |
| Agent | `arjun@example.com` | `sentra-demo-pass` |
| Viewer | `viewer@example.com` | `sentra-demo-pass` |

## Work on it

1. Run `npm run setup`. On Windows you can double-click `setup.bat` instead.
2. Copy `backend/.env.example` to `backend/.env` and set `MONGO_URI`. `setup.bat` makes the copy for you.
3. Run `npm run seed` for sample data, or `npm run create-admin you@company.com "Your Name"` for an empty start.
4. Run `npm run dev`, or `start.bat` on Windows, and open <http://localhost:3000>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the API and the web app, and reloads on changes |
| `npm run build` | Builds the web app into `frontend/dist` |
| `npm start` | Runs the API, which also serves the built web app |
| `npm test` | Runs all tests |
| `npm run seed -- --reset` | **Deletes the whole database** and adds sample data |

The backend tests download a temporary MongoDB. To use your own server instead, set `TEST_MONGO_URI`, for example `mongodb://127.0.0.1:27017`. The tests create and delete databases whose names start with `sentra_test_`.

## Put it online

See [DEPLOYMENT.md](DEPLOYMENT.md). With Docker, it is one command once the settings are filled in.

## Coming from version 1

- **Your data:** old complaints are upgraded the first time version 2 connects to the database. Back it up first. Version 1 didn't record who sent a complaint, so customers can't track those.
- **Your settings:** the same `backend/.env` works for local use. Production also needs `JWT_SECRET`. See `backend/.env.example`.
- **The API:** staff endpoints now need a signed-in account. Customers submit to `POST /api/public/complaints`, and `PUT /api/complaints/:id` is now `PATCH`.

## Security

- Passwords are stored as salted scrypt hashes, and sessions use cookies that scripts can't read.
- Every staff request is checked against the person's current role. Deactivating someone signs them out at once.
- Customers need both the reference and the matching email address. Notes and triage are never sent to them.
- Sign-ins, submissions and lookups are rate limited, and requests from other websites are refused.
- Sign-ins, exports, deletions and changes to complaints, people and settings are recorded in the audit log.

## How it is built

| Part | Tools |
| --- | --- |
| Web app | React 19, Vite, TanStack Query, Motion, dnd-kit |
| API | Node.js, Express 5, Socket.IO, Zod |
| Database | MongoDB with Mongoose |
| AI | OpenAI API (optional) |

```text
backend/
  ai/          Keyword rules, OpenAI analysis, drafts and duplicate detection
  config/      Settings, logging and shared constants
  middleware/  Sign-in checks, request limits and errors
  models/      Database structure
  routes/      API endpoints and input checks
  scripts/     Demo, sample data and admin tools
  services/    Complaint workflow, deadlines, live updates and analytics
frontend/src/
  components/  Shared interface parts and charts
  lib/         API client, live updates and helpers
  pages/       One file per screen
  styles/      Colours, type and layout
```
