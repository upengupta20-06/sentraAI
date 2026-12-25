import { useEffect, useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Table2, ChartColumn } from "lucide-react";
import { Button } from "./ui";
import { number } from "../lib/format";

const EASE = [0.22, 0.8, 0.3, 1];

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

// Every chart has a table with the same numbers behind it.
export function ChartCard({ title, note, table, legend, className = "", children }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <section className={`panel panel-pad chart-card ${className}`}>
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          {note && <p className="small muted">{note}</p>}
        </div>
        <Button
          size="small"
          variant="quiet"
          icon={asTable ? ChartColumn : Table2}
          aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
          title={asTable ? "Show the chart" : "Show the numbers"}
          onClick={() => setAsTable(!asTable)}
        />
      </div>
      {asTable ? (
        <div className="chart-table">
          <table className="table">
            <thead>
              <tr>
                {table.head.map((cell) => (
                  <th key={cell} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, index) => (
                    <td key={index} className={index ? "num" : ""}>
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend && (
            <ul className="legend">
              {legend.map(({ label, color }) => (
                <li key={label}>
                  <span className="legend-line" style={{ background: color }} />
                  {label}
                </li>
              ))}
            </ul>
          )}
          {children}
        </>
      )}
    </section>
  );
}

const SERIES = [
  { key: "received", label: "Received", color: "var(--series-1)" },
  { key: "resolved", label: "Resolved", color: "var(--series-2)" },
];
export const VOLUME_LEGEND = SERIES;

function niceTop(max) {
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000].find((size) => size * 4 >= max) || Math.ceil(max / 4);
  return { top: step * 4, step };
}

const dayLabel = (day, options = { day: "numeric", month: "short" }) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en", { ...options, timeZone: "UTC" });

export function VolumeChart({ data }) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState(null);
  const still = useReducedMotion();
  const clip = useId();
  const height = 260;
  const box = { left: 34, right: 14, top: 12, bottom: 28 };
  const inner = { width: Math.max(0, width - box.left - box.right), height: height - box.top - box.bottom };
  const { top, step } = niceTop(Math.max(4, ...data.flatMap((item) => [item.received, item.resolved])));
  const x = (index) => box.left + (data.length > 1 ? (index / (data.length - 1)) * inner.width : inner.width / 2);
  const y = (value) => box.top + inner.height * (1 - value / top);
  const line = (key) => data.map((item, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(item[key]).toFixed(1)}`).join("");
  const every = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(inner.width / 78))));

  const move = (event) => {
    const { left } = event.currentTarget.getBoundingClientRect();
    const position = (event.clientX - left - box.left) / Math.max(1, inner.width);
    setActive(Math.min(data.length - 1, Math.max(0, Math.round(position * (data.length - 1)))));
  };
  const onKeyDown = (event) => {
    const change = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!change) return;
    event.preventDefault();
    setActive((index) => Math.min(data.length - 1, Math.max(0, (index ?? data.length - 1) + change)));
  };
  const point = active === null ? null : data[active];

  return (
    <div ref={ref} className="chart" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          tabIndex={0}
          aria-label="Complaints received and resolved per day. Use the arrow keys to read each day."
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKeyDown}
          onFocus={() => setActive((index) => index ?? data.length - 1)}
          onBlur={() => setActive(null)}
        >
          <defs>
            <clipPath id={clip}>
              <motion.rect
                x={0}
                y={0}
                height={height}
                initial={{ width: still ? width : 0 }}
                animate={{ width }}
                transition={{ duration: still ? 0 : 0.9, ease: EASE }}
              />
            </clipPath>
          </defs>
          {Array.from({ length: 5 }, (_, index) => index * step).map((value) => (
            <g key={value}>
              <line x1={box.left} x2={width - box.right} y1={y(value)} y2={y(value)} className={value ? "grid" : "axis"} />
              <text x={box.left - 8} y={y(value) + 4} textAnchor="end" className="tick">
                {number(value)}
              </text>
            </g>
          ))}
          {data.map(
            (item, index) =>
              (data.length - 1 - index) % every === 0 && (
                <text
                  key={item.day}
                  x={x(index)}
                  y={height - 8}
                  textAnchor={index === data.length - 1 ? "end" : x(index) < box.left + 20 ? "start" : "middle"}
                  className="tick"
                >
                  {dayLabel(item.day)}
                </text>
              )
          )}
          <g clipPath={`url(#${clip})`}>
            <path
              d={`${line("received")}L${x(data.length - 1)},${y(0)}L${x(0)},${y(0)}Z`}
              fill="var(--series-1)"
              opacity={0.1}
            />
            {SERIES.map(({ key, color }) => (
              <path key={key} d={line(key)} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ))}
          </g>
          {point && (
            <g>
              <line x1={x(active)} x2={x(active)} y1={box.top} y2={y(0)} className="crosshair" />
              {SERIES.map(({ key, color }) => (
                <circle key={key} cx={x(active)} cy={y(point[key])} r={5} fill={color} stroke="var(--surface)" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
      )}
      {point && (
        <div
          className="tooltip"
          role="status"
          style={{ left: Math.min(Math.max(x(active), 78), width - 78), top: box.top }}
        >
          <span className="muted">{dayLabel(point.day, { weekday: "short", day: "numeric", month: "short" })}</span>
          {SERIES.map(({ key, label, color }) => (
            <span key={key} className="tooltip-row">
              <span className="legend-line" style={{ background: color }} />
              <strong className="num">{point[key]}</strong> {label.toLowerCase()}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// `colors` is for ordered groups only. Unordered ones share one colour.
export function Bars({ data, colors, onSelect }) {
  const max = Math.max(1, ...data.map((item) => item.count));
  const total = data.reduce((sum, item) => sum + item.count, 0);
  return (
    <ul className="bars">
      {data.map((item, index) => {
        const share = total ? Math.round((item.count / total) * 100) : 0;
        const Row = onSelect ? "button" : "div";
        return (
          <li key={item.name}>
            <Row
              className="bar-row"
              title={`${item.name}: ${number(item.count)} (${share}%)`}
              {...(onSelect && { type: "button", onClick: () => onSelect(item.name) })}
            >
              <span className="bar-name">{item.name}</span>
              <span className="bar-track">
                <motion.span
                  className="bar-fill"
                  style={{ background: colors?.[index] || "var(--series-1)" }}
                  initial={{ width: 0 }}
                  animate={{ width: `${(item.count / max) * 100}%` }}
                  transition={{ duration: 0.6, delay: index * 0.04, ease: EASE }}
                />
              </span>
              <span className="bar-value num">{number(item.count)}</span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const hourLabel = (hour) => `${String(hour).padStart(2, "0")}:00`;

export function HourGrid({ hours }) {
  const [active, setActive] = useState(null);
  const max = Math.max(1, ...hours.flat());
  return (
    <div className="hour-grid-wrap">
      <div className="hour-grid" role="img" aria-label="Complaints received by weekday and hour. Use the table view to read the numbers." onPointerLeave={() => setActive(null)}>
        {hours.map((row, day) => (
          <div key={WEEKDAYS[day]} className="hour-row">
            <span className="tick">{WEEKDAYS[day]}</span>
            {row.map((count, hour) => (
              <span
                key={hour}
                className="hour-cell"
                onPointerEnter={() => setActive({ day, hour, count })}
                style={{ background: count ? `rgb(var(--heat) / ${0.18 + (count / max) * 0.82})` : undefined }}
              />
            ))}
          </div>
        ))}
        <div className="hour-row" aria-hidden>
          <span />
          {Array.from({ length: 24 }, (_, hour) => (
            <span key={hour} className="tick hour-tick">
              {hour % 6 === 0 ? hourLabel(hour) : ""}
            </span>
          ))}
        </div>
      </div>
      <p className="small muted hour-readout">
        {active ? (
          <>
            <strong className="num">{active.count}</strong> on {WEEKDAYS[active.day]} from {hourLabel(active.hour)}
          </>
        ) : (
          <span className="heat-key">
            None <i /> <i /> <i /> <i /> {number(max)} in one hour
          </span>
        )}
      </p>
    </div>
  );
}
