import { Check, CirclePause, Clock, Flame, TriangleAlert } from "lucide-react";
import { useNow } from "../lib/clock";
import { slaState } from "../lib/sla";

const ICONS = { ok: Clock, risk: Flame, overdue: TriangleAlert, paused: CirclePause, met: Check, missed: TriangleAlert };

// A bar that burns down as the deadline gets closer.
export default function Fuse({ complaint, large = false }) {
  const now = useNow();
  const { state, label, share } = slaState(complaint, now);
  const Icon = ICONS[state];
  const burning = state === "ok" || state === "risk";
  const done = state === "met" || state === "missed";
  return (
    <div className={`fuse fuse-${state} ${large ? "fuse-large" : ""}`}>
      <span className="fuse-label">
        <Icon size={large ? 20 : 13} strokeWidth={2.4} aria-hidden />
        {label}
      </span>
      {!done && (
        <span className="fuse-track" aria-hidden>
          <span className="fuse-fill" style={{ width: `${share * 100}%` }}>
            {burning && <span className="fuse-tip" />}
          </span>
        </span>
      )}
    </div>
  );
}
