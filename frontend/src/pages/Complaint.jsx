import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { ArrowLeft, Copy, Lock, Mail, Phone, RefreshCw, ShieldAlert, Sparkles, Star, Trash2, X } from "lucide-react";
import Composer from "../components/Composer";
import Fuse from "../components/Fuse";
import { Avatar, Button, ErrorPanel, Modal, Picker, SkeletonList } from "../components/ui";
import { api } from "../lib/api";
import { useComplaintChanges, useRefreshLists, useTeam } from "../lib/changes";
import { CATEGORIES, LEVELS, STATUSES } from "../lib/constants";
import { dateTime, timeAgo } from "../lib/format";
import { useSession } from "../lib/session";
import { useTitle } from "../lib/title";

export default function Complaint() {
  const { id } = useParams();
  const { data, error, refetch } = useQuery({
    queryKey: ["complaint", id],
    queryFn: () => api.get(`/complaints/${id}`),
  });
  if (error && (!data || error.status === 404)) {
    return (
      <>
        <BackLink />
        <ErrorPanel error={error} onRetry={error.status === 404 ? undefined : refetch} />
      </>
    );
  }
  if (!data) return <SkeletonList rows={4} height={120} />;
  // A new key per complaint, so a half-written reply never moves to another one.
  return <Detail key={id} complaint={data.complaint} />;
}

const BackLink = () => (
  <Link to="/app/queue" className="back">
    <ArrowLeft size={16} aria-hidden /> Queue
  </Link>
);

const copyReference = (reference) =>
  navigator.clipboard.writeText(reference).then(
    () => toast.success("Reference copied"),
    () => toast.error("The browser didn't allow copying")
  );

function Detail({ complaint }) {
  const { user, canEdit, isAdmin } = useSession();
  const { update } = useComplaintChanges();
  const [deleting, setDeleting] = useState(false);
  const set = (changes) => update.mutate({ id: complaint.id, changes });
  const resolved = complaint.status === "Resolved";
  useTitle(`${complaint.reference}: ${complaint.subject}`);

  return (
    <>
      <BackLink />
      <header className="page-head">
        <div>
          <h1>{complaint.subject}</h1>
          <p className="muted detail-meta">
            <button type="button" className="copy num" title="Copy the reference" onClick={() => copyReference(complaint.reference)}>
              {complaint.reference} <Copy size={13} aria-hidden />
            </button>
            <span>Received {dateTime(complaint.createdAt)}</span>
            <span>{complaint.channel === "agent" ? "Logged by staff" : "Sent from the portal"}</span>
            {complaint.regulatoryFlag && (
              <span className="badge badge-amber">
                <ShieldAlert size={13} aria-hidden /> Regulatory risk
              </span>
            )}
          </p>
        </div>
        {canEdit && (
          <div className="page-actions">
            {!resolved && complaint.assignee?.id !== user.id && (
              <Button onClick={() => set({ assignee: user.id })} disabled={update.isPending}>
                Assign to me
              </Button>
            )}
            <Button
              variant={resolved ? "" : "primary"}
              busy={update.isPending}
              onClick={() => set({ status: resolved ? "In Progress" : "Resolved" })}
            >
              {resolved ? "Reopen" : "Resolve"}
            </Button>
          </div>
        )}
      </header>

      <div className="detail">
        <div className="detail-main">
          <Conversation complaint={complaint} canEdit={canEdit} />
          {canEdit && <Composer complaint={complaint} />}
        </div>

        <aside className="detail-side" aria-label="Details">
          <section className="panel panel-pad">
            <Fuse complaint={complaint} large />
            {!resolved && (
              <p className="small muted sla-note">
                {complaint.slaPausedAt
                  ? "The clock is stopped until the customer answers."
                  : `Resolve by ${dateTime(complaint.slaDeadline)}`}
              </p>
            )}
          </section>
          <Triage complaint={complaint} disabled={!canEdit || update.isPending} canEdit={canEdit} onChange={set} />
          <Insight complaint={complaint} canEdit={canEdit} />
          {complaint.similar.length > 0 && (
            <section className="panel panel-pad">
              <h2>Similar complaints</h2>
              <ul className="similar">
                {complaint.similar.map((item) => (
                  <li key={item.id}>
                    <Link to={`/app/complaints/${item.id}`}>
                      <span className="truncate">{item.subject}</span>
                      <span className="small muted num">
                        {item.reference}, {Math.round(item.score * 100)}% match
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Customer complaint={complaint} />
          {isAdmin && (
            <Button variant="quiet" size="small" icon={Trash2} onClick={() => setDeleting(true)}>
              Delete complaint
            </Button>
          )}
        </aside>
      </div>
      <DeleteDialog complaint={complaint} open={deleting} onOpenChange={setDeleting} />
    </>
  );
}

function Triage({ complaint, disabled, canEdit, onChange }) {
  const people = useTeam().map(({ id, name }) => ({ value: id, label: name }));
  const { assignee } = complaint;
  if (assignee && !people.some(({ value }) => value === assignee.id)) {
    people.push({ value: assignee.id, label: assignee.name });
  }
  const row = (label, props) => (
    <div className="property">
      <span aria-hidden>{label}</span>
      <Picker small label={label} disabled={disabled} {...props} />
    </div>
  );
  return (
    <section className="panel panel-pad properties" aria-label="Triage">
      {row("Status", { options: STATUSES, value: complaint.status, onChange: (status) => onChange({ status }) })}
      {row("Assignee", {
        all: "Unassigned",
        options: people,
        value: assignee?.id,
        onChange: (id) => onChange({ assignee: id || null }),
      })}
      {row("Priority", { options: LEVELS, value: complaint.priority, onChange: (priority) => onChange({ priority }) })}
      {row("Severity", { options: LEVELS, value: complaint.severity, onChange: (severity) => onChange({ severity }) })}
      {row("Category", { options: CATEGORIES, value: complaint.category, onChange: (category) => onChange({ category }) })}
      <Tags tags={complaint.tags} canEdit={canEdit} onChange={(tags) => onChange({ tags })} />
    </section>
  );
}

function Tags({ tags, canEdit, onChange }) {
  const [text, setText] = useState("");
  return (
    <div className="property property-tags">
      <span>Tags</span>
      <div className="tags">
        {tags.map((tag) => (
          <span key={tag} className="badge">
            {tag}
            {canEdit && (
              <button type="button" aria-label={`Remove tag ${tag}`} onClick={() => onChange(tags.filter((other) => other !== tag))}>
                <X size={12} aria-hidden />
              </button>
            )}
          </span>
        ))}
        {canEdit && tags.length < 10 && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim()) onChange([...tags, text.trim()]);
              setText("");
            }}
          >
            <input
              className="tag-input"
              placeholder="Add a tag"
              aria-label="Add a tag"
              maxLength={30}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </form>
        )}
        {!canEdit && !tags.length && <span className="muted">None</span>}
      </div>
    </div>
  );
}

function Insight({ complaint, canEdit }) {
  const client = useQueryClient();
  const refreshLists = useRefreshLists();
  const analyze = useMutation({
    mutationFn: () => api.post(`/complaints/${complaint.id}/analyze`),
    onSuccess: (data) => {
      client.setQueryData(["complaint", complaint.id], data);
      refreshLists();
      toast.success("Analysis updated");
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <section className="panel panel-pad">
      <div className="panel-head">
        <div>
          <h2>Analysis</h2>
          <p className="small muted">
            {complaint.analysisSource === "ai" ? "Written by AI. Check it before you rely on it." : "Based on keyword rules."}
          </p>
        </div>
        {canEdit && complaint.status !== "Resolved" && (
          <Button
            size="small"
            variant="quiet"
            icon={RefreshCw}
            busy={analyze.isPending}
            aria-label="Run the analysis again. This resets category, severity and priority"
            title="Run again. This resets category, severity and priority."
            onClick={() => analyze.mutate()}
          />
        )}
      </div>
      <dl className="insight">
        <dt>Next step</dt>
        <dd>{complaint.nextBestAction || "–"}</dd>
        <dt>Likely cause</dt>
        <dd>{complaint.rootCause || "–"}</dd>
        <dt>Mood</dt>
        <dd>{complaint.sentiment}</dd>
        {complaint.product && (
          <>
            <dt>Product</dt>
            <dd>{complaint.product}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

function Customer({ complaint }) {
  const { customer, rating } = complaint;
  return (
    <section className="panel panel-pad">
      <h2>Customer</h2>
      <div className="contact">
        <p>{customer.name || "No name given"}</p>
        {customer.email && (
          <a href={`mailto:${customer.email}`}>
            <Mail size={15} aria-hidden /> {customer.email}
          </a>
        )}
        {customer.phone && (
          <a href={`tel:${customer.phone}`}>
            <Phone size={15} aria-hidden /> {customer.phone}
          </a>
        )}
      </div>
      {rating && (
        <p className="customer-rating">
          <Star size={16} aria-hidden /> Rated {rating.score} out of 5
          {rating.comment && <span className="muted"> “{rating.comment}”</span>}
        </p>
      )}
    </section>
  );
}

function Conversation({ complaint, canEdit }) {
  const summary = useMutation({
    mutationFn: () => api.post(`/complaints/${complaint.id}/summary`),
    onError: (error) => toast.error(error.message),
  });
  return (
    <section className="panel panel-pad" aria-label="Conversation">
      <div className="panel-head">
        <h2>Conversation</h2>
        {canEdit && complaint.history.length > 2 && (
          <Button size="small" icon={Sparkles} busy={summary.isPending} onClick={() => summary.mutate()}>
            Summarise
          </Button>
        )}
      </div>
      <AnimatePresence>
        {summary.data && (
          <motion.div
            className="summary"
            role="status"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
          >
            <p className="prewrap">{summary.data.text}</p>
            <Button size="small" variant="quiet" onClick={() => summary.reset()}>
              Hide summary
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
      <ol className="thread">
        <AnimatePresence initial={false}>
          {complaint.history.map((item) => (
            <motion.li
              key={item.id}
              className={`entry entry-${item.type}`}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              {item.type === "event" ? (
                <p className="small muted">
                  {item.authorName || "System"}: {item.message} ·{" "}
                  <time title={dateTime(item.timestamp)}>{timeAgo(item.timestamp)}</time>
                </p>
              ) : (
                <>
                  <Avatar name={item.authorName || (item.type === "customer" ? "Customer" : "Staff")} />
                  <div className="entry-body">
                    <p className="small entry-head">
                      <strong>{item.authorName || "Customer"}</strong>
                      {item.type === "note" && (
                        <span className="badge badge-amber">
                          <Lock size={11} aria-hidden /> Internal note
                        </span>
                      )}
                      <time className="muted" title={dateTime(item.timestamp)}>
                        {timeAgo(item.timestamp)}
                      </time>
                    </p>
                    <p className="prewrap">{item.message}</p>
                  </div>
                </>
              )}
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
    </section>
  );
}

function DeleteDialog({ complaint, open, onOpenChange }) {
  const client = useQueryClient();
  const refreshLists = useRefreshLists();
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: () => api.delete(`/complaints/${complaint.id}`),
    onSuccess: () => {
      navigate("/app/queue");
      client.removeQueries({ queryKey: ["complaint", complaint.id] });
      refreshLists();
      toast.success(`${complaint.reference} deleted`);
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Delete this complaint?"
      description={`${complaint.reference}, its messages and the customer's details are removed for good. You can't undo this.`}
    >
      <div className="form-actions">
        <Button onClick={() => onOpenChange(false)}>Keep it</Button>
        <Button variant="danger" busy={remove.isPending} onClick={() => remove.mutate()}>
          Delete complaint
        </Button>
      </div>
    </Modal>
  );
}
