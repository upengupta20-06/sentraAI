import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { useNavigate } from "react-router";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Bars, ChartCard, HourGrid, VOLUME_LEGEND, VolumeChart, WEEKDAYS } from "../components/Charts";
import CountUp from "../components/CountUp";
import { Avatar, ErrorPanel, PageHead, SkeletonList } from "../components/ui";
import { api, toQuery } from "../lib/api";
import { hoursText, number, shortDate } from "../lib/format";

const RANGES = [7, 30, 90];
const ORDERED = ["var(--step-1)", "var(--step-2)", "var(--step-3)", "var(--step-4)"];
const percent = (value) => `${value}%`;

// `better` says which direction is good news. Received volume is neither.
const FIGURES = [
  { key: "received", label: "Received", better: null, format: number },
  { key: "resolved", label: "Resolved", better: "up", format: number },
  { key: "slaMetPercent", label: "Resolved in time", better: "up", format: percent, points: true },
  { key: "resolutionHours", label: "Typical time to resolve", better: "down", format: hoursText },
  { key: "firstResponseHours", label: "Typical first reply", better: "down", format: hoursText },
  { key: "rating", label: "Customer rating", better: "up", format: (value) => `${value} / 5`, points: true },
];

function Change({ now, before, better, points, days }) {
  if (now === null || before === null || (!points && before === 0)) {
    return <span className="small muted">Nothing to compare yet</span>;
  }
  const difference = points ? Math.round((now - before) * 10) / 10 : Math.round(((now - before) / before) * 100);
  const Icon = difference === 0 ? Minus : difference > 0 ? ArrowUp : ArrowDown;
  const good = better && difference !== 0 && (difference > 0) === (better === "up");
  const tone = !better || difference === 0 ? "" : good ? "change-good" : "change-bad";
  return (
    <span className={`small change ${tone}`}>
      <Icon size={13} strokeWidth={2.5} aria-hidden />
      {Math.abs(difference)}
      {points ? ` point${Math.abs(difference) === 1 ? "" : "s"}` : "%"} <span className="muted">vs the {days} days before</span>
    </span>
  );
}

const countTable = (name, data) => {
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return {
    head: [name, "Complaints", "Share"],
    rows: data.map((item) => [item.name, item.count, total ? `${Math.round((item.count / total) * 100)}%` : "–"]),
  };
};

export default function Analytics() {
  const [days, setDays] = useState(30);
  const navigate = useNavigate();
  const { data, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ["analytics", days],
    queryFn: () =>
      api.get(`/analytics${toQuery({ days, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })}`),
    placeholderData: keepPreviousData,
  });

  const head = (
    <PageHead
      title="Analytics"
      actions={
        <div className="segmented" role="group" aria-label="Period">
          {RANGES.map((range) => (
            <button key={range} type="button" aria-pressed={range === days} onClick={() => setDays(range)}>
              {range} days
            </button>
          ))}
        </div>
      }
    />
  );
  if (error && !data) {
    return (
      <>
        {head}
        <ErrorPanel error={error} onRetry={refetch} />
      </>
    );
  }
  if (!data) {
    return (
      <>
        {head}
        <SkeletonList rows={4} height={150} />
      </>
    );
  }

  return (
    <>
      {head}
      <div className={isPlaceholderData ? "stale" : ""}>
        <ul className="figures panel">
          {FIGURES.map(({ key, label, format, better, points }) => (
            <li key={key}>
              <span className="small">{label}</span>
              <strong className="figure-value">
                {data.current[key] === null ? "–" : <CountUp value={data.current[key]} format={format} />}
              </strong>
              <Change now={data.current[key]} before={data.previous[key]} better={better} points={points} days={data.days} />
            </li>
          ))}
        </ul>

        <div className="charts">
          <ChartCard
            className="chart-wide"
            title="Received and resolved per day"
            legend={VOLUME_LEGEND}
            table={{
              head: ["Day", "Received", "Resolved"],
              rows: data.daily.map((item) => [shortDate(`${item.day}T12:00:00`), item.received, item.resolved]),
            }}
          >
            <VolumeChart data={data.daily} />
          </ChartCard>
          <ChartCard title="By category" note="Received in this period" table={countTable("Category", data.categories)}>
            <Bars
              data={data.categories}
              onSelect={(category) => navigate(`/app/queue${toQuery({ view: "all", category })}`)}
            />
          </ChartCard>
          <ChartCard title="By severity" note="Received in this period" table={countTable("Severity", data.severities)}>
            <Bars data={data.severities} colors={ORDERED} />
          </ChartCard>
          <ChartCard title="By mood" note="How customers sounded when they wrote" table={countTable("Mood", data.sentiments)}>
            <Bars data={data.sentiments} />
          </ChartCard>
          <ChartCard title="Open right now, by status" table={countTable("Status", data.openByStatus)}>
            <Bars data={data.openByStatus} />
          </ChartCard>
          <ChartCard
            className="chart-wide"
            title="When complaints arrive"
            note="In your time zone"
            table={{
              head: ["Hour", ...WEEKDAYS],
              rows: Array.from({ length: 24 }, (_, hour) => [
                `${String(hour).padStart(2, "0")}:00`,
                ...data.hours.map((row) => row[hour]),
              ]),
            }}
          >
            <HourGrid hours={data.hours} />
          </ChartCard>
          <section className="panel panel-pad chart-card chart-wide">
            <div className="panel-head">
              <h2>Workload</h2>
            </div>
            <Workload agents={data.agents} />
          </section>
        </div>
      </div>
    </>
  );
}

function Workload({ agents }) {
  const max = Math.max(1, ...agents.map((agent) => agent.open));
  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Person</th>
            <th scope="col">Open now</th>
            <th scope="col" className="cell-number">
              Resolved
            </th>
            <th scope="col" className="cell-number">
              Rating
            </th>
          </tr>
        </thead>
        <tbody>
          {agents.map((agent) => (
            <tr key={agent.id}>
              <td>
                <span className="person">
                  <Avatar name={agent.name} />
                  <span>{agent.name}</span>
                </span>
              </td>
              <td>
                <span className="load">
                  <span className="bar-track">
                    <motion.span
                      className="bar-fill"
                      style={{ background: "var(--series-1)" }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(agent.open / max) * 100}%` }}
                      transition={{ duration: 0.6, ease: [0.22, 0.8, 0.3, 1] }}
                    />
                  </span>
                  <span className="num">{agent.open}</span>
                </span>
              </td>
              <td className="cell-number num">{agent.resolved}</td>
              <td className="cell-number num">{agent.rating ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
