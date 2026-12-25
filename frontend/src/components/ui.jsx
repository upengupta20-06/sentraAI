import { useId } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronUp, ChevronsUp, Equal, ChevronDown, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { initials } from "../lib/format";
import { useTitle } from "../lib/title";

export function Button({ variant = "", size = "", icon: Icon, busy = false, children, className = "", ...props }) {
  const classes = ["btn", variant && `btn-${variant}`, size && `btn-${size}`, !children && "btn-icon", className];
  const iconSize = size === "small" ? 15 : 17;
  return (
    <button type="button" className={classes.filter(Boolean).join(" ")} {...props} disabled={busy || props.disabled}>
      {busy ? <LoaderCircle size={iconSize} className="spin" aria-hidden /> : Icon && <Icon size={iconSize} aria-hidden />}
      {children}
    </button>
  );
}

// Wires a label, a hint and an error to one form control.
export function Field({ label, hint, error, optional = false, children }) {
  const id = useId();
  const messageId = error || hint ? `${id}-message` : undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label} {optional && <span className="muted">(optional)</span>}
      </label>
      {children({ id, "aria-describedby": messageId, "aria-invalid": Boolean(error) })}
      {messageId && (
        <span id={messageId} className={error ? "field-error" : "field-hint"}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

// A native select. Options are strings, or { value, label } pairs. `all` adds an
// empty choice. `prompt` turns it into an action that never keeps its value.
export function Picker({ label, options, value, onChange, all, prompt, small = false, ...props }) {
  return (
    <select
      className={`select ${small ? "select-small" : ""}`}
      aria-label={label}
      value={value || ""}
      onChange={(event) => onChange(event.target.value)}
      {...props}
    >
      {prompt && (
        <option value="" disabled>
          {prompt}
        </option>
      )}
      {all && <option value="">{all}</option>}
      {options.map((option) => {
        const { value: optionValue, label: text } = typeof option === "string" ? { value: option, label: option } : option;
        return (
          <option key={optionValue} value={optionValue}>
            {text}
          </option>
        );
      })}
    </select>
  );
}

const PRIORITY = {
  Critical: { tone: "red", icon: ChevronsUp },
  High: { tone: "amber", icon: ChevronUp },
  Medium: { tone: "", icon: Equal },
  Low: { tone: "", icon: ChevronDown },
};

export function PriorityBadge({ value }) {
  const { tone, icon: Icon } = PRIORITY[value] || PRIORITY.Medium;
  return (
    <span className={`badge ${tone && `badge-${tone}`}`}>
      <Icon size={13} strokeWidth={2.5} aria-hidden />
      {value}
    </span>
  );
}

const STATUS_TONE = {
  "In Progress": "accent",
  Resolved: "accent",
  "Waiting on Customer": "",
  Escalated: "red",
  "Regulatory Review": "amber",
};

export function StatusBadge({ value }) {
  const tone = STATUS_TONE[value];
  return <span className={`badge ${tone ? `badge-${tone}` : ""}`}>{value}</span>;
}

export function Avatar({ name }) {
  return name ? (
    <span className="avatar" aria-hidden>
      {initials(name)}
    </span>
  ) : (
    <span className="avatar avatar-none" aria-hidden>
      –
    </span>
  );
}

export function Empty({ icon: Icon, title, children, action }) {
  return (
    <div className="empty">
      {Icon && <Icon size={30} strokeWidth={1.5} aria-hidden />}
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorPanel({ error, onRetry }) {
  return (
    <div className="panel" role="alert">
      <Empty
        icon={TriangleAlert}
        title="This didn't load"
        action={onRetry && <Button onClick={() => onRetry()}>Try again</Button>}
      >
        {error.message}
      </Empty>
    </div>
  );
}

export const Skeleton = ({ height = 16, width = "100%" }) => (
  <div className="skeleton" style={{ height, width }} aria-hidden />
);

export function SkeletonList({ rows = 6, height = 60 }) {
  return (
    <div style={{ display: "grid", gap: 10 }} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} height={height} />
      ))}
    </div>
  );
}

export function Modal({ open, onOpenChange, title, description, children }) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog" {...(!description && { "aria-describedby": undefined })}>
          <div className="dialog-head">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              {description && <Dialog.Description className="muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <Button variant="quiet" size="small" icon={X} aria-label="Close" />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function PageHead({ title, children, actions }) {
  useTitle(title);
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {children && <p className="muted">{children}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Pager({ page, pages, onChange }) {
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pages">
      <Button size="small" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="small muted num">
        Page {page} of {pages}
      </span>
      <Button size="small" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

export function Logo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo">
      <rect width="32" height="32" rx="8" fill="#14403b" />
      <path d="M7 11h18M7 16h12M7 21h6" stroke="#4cc0b5" strokeWidth="3" strokeLinecap="round" />
      <circle cx="19" cy="16" r="3" fill="#ffb648" />
    </svg>
  );
}
