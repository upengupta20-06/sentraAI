import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import {
  ArrowRight,
  Check,
  Copy,
  CreditCard,
  KeyRound,
  MessageCircleQuestion,
  Package,
  PackageX,
  Smartphone,
} from "lucide-react";
import PortalFrame, { usePortalConfig } from "../components/PortalFrame";
import { Button, Field } from "../components/ui";
import { api } from "../lib/api";
import { rememberTracking } from "../lib/tracking";

const TOPICS = {
  "Payment Issue": { label: "Payment", icon: CreditCard },
  "Delivery Issue": { label: "Delivery", icon: Package },
  "Account Access": { label: "Account access", icon: KeyRound },
  Technical: { label: "App or website", icon: Smartphone },
  "Product Quality": { label: "Faulty product", icon: PackageX },
  General: { label: "Something else", icon: MessageCircleQuestion },
};
const EMPTY = { category: "", text: "", name: "", email: "", website: "" };
const EASE = [0.22, 0.8, 0.3, 1];

export default function Portal() {
  const [form, setForm] = useState(EMPTY);
  const { categories } = usePortalConfig();
  const submit = useMutation({
    mutationFn: ({ category, name, email, text, website }) =>
      api.post("/public/complaints", { text, website, customer: { name, email }, ...(category && { category }) }),
    onSuccess: ({ token }) => {
      rememberTracking(token);
      window.scrollTo({ top: 0 });
    },
  });
  const errors = submit.error?.fields || {};
  const bind = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });

  return (
    <PortalFrame title="Report a problem">
      <main className="portal-main">
        <AnimatePresence mode="wait" initial={false}>
          {submit.data ? (
            <Ticket
              key="ticket"
              complaint={submit.data.complaint}
              email={form.email}
              onAnother={() => {
                setForm(EMPTY);
                submit.reset();
              }}
            />
          ) : (
            <motion.div key="form" className="portal-split" exit={{ opacity: 0, y: -16 }} transition={{ duration: 0.2 }}>
              <div className="portal-intro">
                <h1>Tell us what went wrong.</h1>
                <p>You get a reference straight away. Use it to follow progress and talk to the person handling it.</p>
              </div>
              <form
                className="panel portal-form form"
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  submit.mutate(form);
                }}
              >
                <fieldset className="topics">
                  <legend className="field-label">
                    What is it about? <span className="muted">(optional)</span>
                  </legend>
                  {categories.map((category) => {
                    const { label, icon: Icon } = TOPICS[category] || { label: category, icon: MessageCircleQuestion };
                    const selected = form.category === category;
                    return (
                      <button
                        key={category}
                        type="button"
                        className="topic"
                        aria-pressed={selected}
                        onClick={() => setForm({ ...form, category: selected ? "" : category })}
                      >
                        <Icon size={18} aria-hidden />
                        {label}
                      </button>
                    );
                  })}
                </fieldset>
                <Field
                  label="What happened?"
                  hint="Include dates and order numbers if you have them. Leave out passwords and card numbers."
                  error={errors.text}
                >
                  {(props) => <textarea className="textarea portal-text" maxLength={5000} {...props} {...bind("text")} />}
                </Field>
                <div className="form-row">
                  <Field label="Your name" error={errors["customer.name"]}>
                    {(props) => <input className="input" autoComplete="name" {...props} {...bind("name")} />}
                  </Field>
                  <Field label="Email" hint="You need it to track your complaint." error={errors["customer.email"]}>
                    {(props) => <input className="input" type="email" autoComplete="email" {...props} {...bind("email")} />}
                  </Field>
                </div>
                <div className="trap" aria-hidden>
                  <label>
                    Website
                    <input tabIndex={-1} autoComplete="off" {...bind("website")} />
                  </label>
                </div>
                {submit.error && !Object.keys(errors).length && (
                  <p className="field-error" role="alert">
                    {submit.error.message}
                  </p>
                )}
                <Button type="submit" variant="primary" size="large" busy={submit.isPending}>
                  Send complaint
                </Button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </PortalFrame>
  );
}

function Ticket({ complaint, email, onAnother }) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(complaint.reference);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be refused. The reference stays selectable.
    }
  };

  return (
    <motion.div
      className="ticket"
      initial={{ opacity: 0, y: 60, rotate: -2 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: 0.6, ease: EASE }}
    >
      <div className="ticket-top" role="status">
        <motion.span
          className="ticket-check"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ delay: 0.35, type: "spring", stiffness: 380, damping: 16 }}
        >
          <Check size={26} strokeWidth={3} aria-hidden />
        </motion.span>
        <h1>We have your complaint</h1>
        <p>Save this reference. You need it with {email} to check progress later.</p>
      </div>
      <div className="ticket-stub">
        <div>
          <span className="small muted">Your reference</span>
          <p className="ticket-reference num">{complaint.reference}</p>
        </div>
        <Button icon={copied ? Check : Copy} onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <div className="ticket-actions">
        <Button variant="primary" size="large" onClick={() => navigate("/track")}>
          Follow progress <ArrowRight size={17} aria-hidden />
        </Button>
        <Button variant="quiet" onClick={onAnother}>
          Report something else
        </Button>
      </div>
    </motion.div>
  );
}
