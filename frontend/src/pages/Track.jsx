import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Check, Send, Star } from "lucide-react";
import PortalFrame, { usePortalConfig } from "../components/PortalFrame";
import { Button, Field, SkeletonList } from "../components/ui";
import { api } from "../lib/api";
import { dateTime } from "../lib/format";
import { useTrackUpdates } from "../lib/live";
import { rememberTracking, savedTracking } from "../lib/tracking";

export default function Track() {
  const [token, setToken] = useState(savedTracking);
  const change = (next) => {
    rememberTracking(next);
    setToken(next);
  };
  return (
    <PortalFrame title="Track progress">
      <main className="portal-main">
        {token ? <Progress token={token} onLeave={() => change(null)} /> : <Lookup onFound={change} />}
      </main>
    </PortalFrame>
  );
}

function Lookup({ onFound }) {
  const [form, setForm] = useState({ reference: "", email: "" });
  const client = useQueryClient();
  const lookup = useMutation({
    mutationFn: () => api.post("/public/track", form),
    onSuccess: ({ token, complaint }) => {
      client.setQueryData(["track", token], { complaint });
      onFound(token);
    },
  });
  const errors = lookup.error?.fields || {};
  return (
    <div className="portal-split">
      <div className="portal-intro">
        <h1>See where your complaint stands.</h1>
        <p>Use the reference you got when you sent it, and the same email address.</p>
      </div>
      <form
        className="panel portal-form form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          lookup.mutate();
        }}
      >
        <Field label="Reference" error={errors.reference}>
          {(props) => (
            <input
              className="input reference-input"
              placeholder="SNT-XXXXXXXX"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              {...props}
              value={form.reference}
              onChange={(event) => setForm({ ...form, reference: event.target.value })}
            />
          )}
        </Field>
        <Field label="Email" error={errors.email}>
          {(props) => (
            <input
              className="input"
              type="email"
              autoComplete="email"
              {...props}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          )}
        </Field>
        {lookup.error && !Object.keys(errors).length && (
          <p className="field-error" role="alert">
            {lookup.error.message}
          </p>
        )}
        <Button type="submit" variant="primary" size="large" busy={lookup.isPending}>
          Show progress
        </Button>
      </form>
    </div>
  );
}

const STEPS = ["Received", "In progress", "Resolved"];
const STEP_OF = { Received: 0, "In progress": 1, "Waiting for you": 1, Resolved: 2 };

function Steps({ status }) {
  const current = STEP_OF[status];
  return (
    <div className="steps">
      <div className="steps-line" aria-hidden>
        <motion.span
          initial={{ width: 0 }}
          animate={{ width: `${(current / 2) * 100}%` }}
          transition={{ duration: 0.8, delay: 0.15, ease: [0.22, 0.8, 0.3, 1] }}
        />
      </div>
      <ol aria-label={`Status: ${status}`}>
        {STEPS.map((step, index) => {
          const done = index < current || status === "Resolved";
          const active = index === current && !done;
          return (
            <li key={step} className={done ? "done" : active ? "active" : ""} aria-current={active ? "step" : undefined}>
              <span className="step-dot">{done && <Check size={14} strokeWidth={3} aria-hidden />}</span>
              {active && status === "Waiting for you" ? "Waiting for you" : step}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function statusNote({ status, resolvedAt, targetAt }) {
  if (status === "Resolved") {
    return `Resolved on ${dateTime(resolvedAt)}. If the problem comes back, reply below and we reopen it.`;
  }
  if (status === "Waiting for you") return "We need something from you before we can continue. Reply below.";
  if (targetAt && new Date(targetAt) > new Date()) return `We aim to resolve this by ${dateTime(targetAt)}.`;
  return "This is taking longer than we planned. Reply below if anything has changed on your side.";
}

function Progress({ token, onLeave }) {
  const client = useQueryClient();
  const { companyName } = usePortalConfig();
  const queryKey = ["track", token];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: () => api.get("/public/track", { token }),
    // Covers networks where the live connection can't be opened.
    refetchInterval: 60 * 1000,
  });
  useTrackUpdates(token, refetch);
  const [message, setMessage] = useState("");
  const send = useMutation({
    mutationFn: () => api.post("/public/track/messages", { message }, { token }),
    onSuccess: (result) => {
      client.setQueryData(queryKey, result);
      setMessage("");
    },
  });

  if (error && !data) {
    return (
      <div className="panel track-gone">
        <h1>Look up your complaint again</h1>
        <p className="muted">{error.message}</p>
        <Button variant="primary" onClick={onLeave}>
          Enter reference
        </Button>
      </div>
    );
  }
  if (!data) return <SkeletonList rows={4} height={90} />;
  const { complaint } = data;
  const resolved = complaint.status === "Resolved";

  return (
    <div className="track">
      <header className="track-head">
        <div>
          <p className="small muted num">{complaint.reference}</p>
          <h1>{complaint.subject}</h1>
        </div>
        <Button size="small" onClick={onLeave}>
          Track another
        </Button>
      </header>
      <section className="panel panel-pad">
        <Steps status={complaint.status} />
        <p className="track-note" role="status">
          {statusNote(complaint)}
        </p>
      </section>

      {resolved && <Rating complaint={complaint} token={token} queryKey={queryKey} />}

      <section aria-label="Conversation">
        <ul className="chat">
          <AnimatePresence initial={false}>
            {complaint.messages.map((item) => (
              <motion.li
                key={item.id}
                layout="position"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className={`bubble ${item.from === "customer" ? "bubble-mine" : ""}`}
              >
                <p className="small muted">
                  {item.from === "customer" ? "You" : `${item.authorName}, ${companyName} support`} · {dateTime(item.timestamp)}
                </p>
                <p className="prewrap">{item.message}</p>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <form
          className="panel track-reply"
          onSubmit={(event) => {
            event.preventDefault();
            send.mutate();
          }}
        >
          <label className="sr-only" htmlFor="track-message">
            Your message
          </label>
          <textarea
            id="track-message"
            className="textarea"
            placeholder={resolved ? "Not solved? Tell us what is still wrong." : "Add a message or more details"}
            maxLength={5000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          {send.error && (
            <p className="field-error" role="alert">
              {send.error.message}
            </p>
          )}
          <Button type="submit" variant="primary" icon={Send} busy={send.isPending} disabled={!message.trim()}>
            {resolved ? "Send and reopen" : "Send message"}
          </Button>
        </form>
      </section>
    </div>
  );
}

const SCORE_LABELS = ["Very poor", "Poor", "Okay", "Good", "Very good"];

function Rating({ complaint, token, queryKey }) {
  const client = useQueryClient();
  const [score, setScore] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const rate = useMutation({
    mutationFn: () => api.post("/public/track/rating", { score, comment }, { token }),
    onSuccess: (result) => client.setQueryData(queryKey, result),
  });
  if (complaint.rating) {
    return (
      <p className="panel panel-pad" role="status">
        You rated this {complaint.rating.score} out of 5. Thank you for telling us.
      </p>
    );
  }
  const shown = hover || score;
  return (
    <form
      className="panel panel-pad rating"
      onSubmit={(event) => {
        event.preventDefault();
        rate.mutate();
      }}
    >
      <h2>How did we do?</h2>
      <div className="stars" onPointerLeave={() => setHover(0)}>
        {SCORE_LABELS.map((label, index) => (
          <motion.button
            key={label}
            type="button"
            className={index < shown ? "star on" : "star"}
            aria-label={`${index + 1} out of 5, ${label.toLowerCase()}`}
            aria-pressed={score === index + 1}
            whileTap={{ scale: 0.8 }}
            onPointerEnter={() => setHover(index + 1)}
            onClick={() => setScore(index + 1)}
          >
            <Star size={30} aria-hidden />
          </motion.button>
        ))}
        <span className="muted">{shown ? SCORE_LABELS[shown - 1] : ""}</span>
      </div>
      {score > 0 && (
        <motion.div className="form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
          <Field label="Anything to add?" optional>
            {(props) => (
              <input
                className="input"
                maxLength={1000}
                {...props}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
              />
            )}
          </Field>
          {rate.error && <p className="field-error">{rate.error.message}</p>}
          <div>
            <Button type="submit" variant="primary" busy={rate.isPending}>
              Send rating
            </Button>
          </div>
        </motion.div>
      )}
    </form>
  );
}
