# Changelog

## 2.0.0 (25-12-2026)

A full rebuild of SentraAI, from a prototype into an app a support team can deploy and use.

### Added

- **Accounts and roles:** secure sign-in for admins, agents and viewers.
- **Customer portal:** a public form, a reference for each complaint, live progress, replies and a rating at the end.
- **Team workspace:** a queue with search, filters and bulk changes, a drag-and-drop board, assignment, internal notes, tags and a full history.
- **Deadlines:** live countdowns, warnings, automatic escalation and rules that admins can edit. The clock stops while you wait for the customer.
- **AI help:** drafted replies in three tones and case summaries. Built-in rules take over when there is no OpenAI key.
- **Analytics:** volume, speed, deadline performance, ratings, workload, busy hours and alerts when a category suddenly rises. Complaints can be exported as CSV.
- **Admin tools:** team management, saved replies, settings and an audit log.
- **Design:** a new animated interface with light and dark themes, mobile layouts and a Ctrl+K command menu. It respects the reduced-motion setting.
- **Deployment:** a Docker setup, a demo that needs no database, sample data, 55 automated tests and a deployment guide.

### Fixed

- Complaints were never saved, because the AI reply didn't fit the database structure.
- The server crashed on startup without an OpenAI key.
- Live updates never connected.
- Complaints couldn't be marked as resolved.
- Missed deadlines were never escalated.
- The sentiment chart always showed zero.

### Changed

- Create React App is replaced by Vite. The 63 known vulnerabilities in the frontend packages are gone.
- Three AI requests per complaint are now one, and it runs in the background so customers don't wait.
- Staff API endpoints need a signed-in account. Customers submit to `POST /api/public/complaints`.
- Complaints saved by version 1 are upgraded automatically at the first start. Back up the database first.

### Not included yet

- Email, WhatsApp and Slack messages. Customers read replies on the tracking page.
- Billing, and separate workspaces for several companies.

## 1.0.0

The first version: a complaint form, a dashboard and AI categorisation.
