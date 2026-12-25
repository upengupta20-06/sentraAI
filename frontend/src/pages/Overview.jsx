import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router";
import { ArrowRight, CircleCheck, Lock, MessageSquare, Pencil, Reply, TrendingUp } from "lucide-react";
import CountUp from "../components/CountUp";
import Fuse from "../components/Fuse";
import { Avatar, Empty, ErrorPanel, PageHead, PriorityBadge, SkeletonList } from "../components/ui";
import { api } from "../lib/api";
import { plural, timeAgo } from "../lib/format";
import { useSession } from "../lib/session";

const TILES = [
  { key: "breached", label: "Overdue", to: "/app/queue?view=overdue", tone: "red" },
  { key: "atRisk", label: "Due soon", to: "/app/queue?view=at-risk", tone: "amber" },
  { key: "unassigned", label: "Unassigned", to: "/app/queue?view=unassigned" },
  { key: "mine", label: "Assigned to you", to: "/app/queue?view=mine" },
  { key: "open", label: "All open", to: "/app/queue" },
];

const FEED = {
  customer: { icon: MessageSquare, verb: "wrote" },
  reply: { icon: Reply, verb: "replied" },
  note: { icon: Lock, verb: "added a note" },
  event: { icon: Pencil, verb: null },
};

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  return hour < 18 ? "Good afternoon" : "Good evening";
};

export default function Overview() {
  const { user } = useSession();
  const { data, error, refetch } = useQuery({
    queryKey: ["overview"],
    queryFn: () => api.get("/overview"),
    refetchInterval: 60 * 1000,
  });
  if (error && !data) return <ErrorPanel error={error} onRetry={refetch} />;
  if (!data) return <SkeletonList rows={5} height={90} />;
  const { counts, attention, recent, spikes } = data;

  return (
    <>
      <PageHead title={`${greeting()}, ${user.name.split(" ")[0]}`}>
        {plural(counts.receivedToday, "new complaint")} and {counts.resolvedToday} resolved in the last 24 hours.
      </PageHead>

      {spikes.length > 0 && <Spikes spikes={spikes} />}

      <ul className="tiles">
        {TILES.map(({ key, label, to, tone }, index) => (
          <motion.li
            key={key}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05, duration: 0.35 }}
          >
            <Link to={to} className={`tile panel ${tone && counts[key] ? `tile-${tone}` : ""}`}>
              <span className="tile-value">
                <CountUp value={counts[key]} />
              </span>
              <span className="tile-label">{label}</span>
              <ArrowRight size={16} aria-hidden />
            </Link>
          </motion.li>
        ))}
      </ul>

      <div className="overview-grid">
        <section className="panel panel-pad">
          <div className="panel-head">
            <h2>Next deadlines</h2>
            <Link to="/app/queue" className="small">
              Open the queue
            </Link>
          </div>
          {attention.length ? (
            <ul className="deadline-list">
              <AnimatePresence initial={false}>
                {attention.map((item) => (
                  <motion.li key={item.id} layout exit={{ opacity: 0, x: 40 }} transition={{ duration: 0.3 }}>
                    <Link to={`/app/complaints/${item.id}`} className="deadline-row">
                      <Avatar name={item.assignee?.name} />
                      <span className="deadline-main">
                        <strong className="truncate">{item.subject}</strong>
                        <span className="small muted truncate">
                          {item.category} · {item.assignee?.name || "Unassigned"}
                        </span>
                      </span>
                      <PriorityBadge value={item.priority} />
                      <Fuse complaint={item} />
                    </Link>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          ) : (
            <Empty icon={CircleCheck} title="Nothing is waiting">
              New complaints show up here, soonest deadline first.
            </Empty>
          )}
        </section>

        <section className="panel panel-pad">
          <div className="panel-head">
            <h2>Latest activity</h2>
          </div>
          <ul className="feed">
            <AnimatePresence initial={false}>
              {recent.map((item) => {
                const { icon: Icon, verb } = FEED[item.type];
                return (
                  <motion.li
                    key={`${item.id}-${item.timestamp}`}
                    layout
                    initial={{ opacity: 0, y: -12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                  >
                    <Icon size={15} aria-hidden />
                    <div>
                      <p>
                        <strong>{item.authorName || "Customer"}</strong>
                        {verb ? ` ${verb}` : `: ${item.message}`}
                      </p>
                      <p className="small">
                        <Link to={`/app/complaints/${item.id}`}>{item.subject}</Link>
                        <span className="muted"> · {timeAgo(item.timestamp)}</span>
                      </p>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {!recent.length && <p className="muted">Replies, notes and changes show up here.</p>}
        </section>
      </div>
    </>
  );
}

// One notice, however many categories are up.
function Spikes({ spikes: [top, ...others] }) {
  return (
    <motion.div className="spike" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }}>
      <TrendingUp size={19} aria-hidden />
      <p>
        <strong>{top.category} complaints are up.</strong> {top.count} in the last 24 hours, against a usual {top.usual} a
        day. They may share one cause.
        {others.length > 0 && ` Also up: ${others.map(({ category }) => category).join(", ")}.`}
      </p>
      <Link to={`/app/queue?category=${encodeURIComponent(top.category)}&sort=newest`}>See them</Link>
    </motion.div>
  );
}
