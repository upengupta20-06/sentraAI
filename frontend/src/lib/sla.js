import { duration } from "./format";

// Where a complaint stands against its deadline, right now.
export function slaState(complaint, now = Date.now()) {
  const start = new Date(complaint.slaStartedAt).getTime();
  const deadline = new Date(complaint.slaDeadline).getTime();

  if (complaint.status === "Resolved") {
    return complaint.slaMet === false
      ? { state: "missed", label: "Resolved late", share: 0 }
      : { state: "met", label: "Resolved in time", share: 1 };
  }

  const at = complaint.slaPausedAt ? new Date(complaint.slaPausedAt).getTime() : now;
  const left = deadline - at;
  const share = Math.min(1, Math.max(0, left / Math.max(1, deadline - start)));

  if (complaint.slaPausedAt) {
    return { state: "paused", label: left > 0 ? `Paused, ${duration(left)} left` : "Paused", share };
  }
  if (left <= 0) return { state: "overdue", label: `${duration(-left)} overdue`, share: 0 };
  const state = now >= new Date(complaint.slaWarnAt).getTime() ? "risk" : "ok";
  return { state, label: `${duration(left)} left`, share };
}
