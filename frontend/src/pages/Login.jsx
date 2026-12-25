import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { Button, Field, Logo } from "../components/ui";
import { api } from "../lib/api";
import { useSession, useSignOut } from "../lib/session";
import { useTitle } from "../lib/title";

// Only paths inside the workspace, so a crafted link can't send people elsewhere.
export const safeNext = (value) => (value && /^\/app(?:[/?]|$)/.test(value) ? value : "/app");

function Frame({ title, note, children }) {
  useTitle(title);
  return (
    <main className="signin">
      <div className="signin-fuses" aria-hidden>
        {[0, 1, 2, 3, 4, 5, 6].map((row) => (
          <span key={row} style={{ "--row": row }} />
        ))}
      </div>
      <motion.div
        className="panel signin-card"
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 0.8, 0.3, 1] }}
      >
        <Logo size={40} />
        <div>
          <h1>{title}</h1>
          <p className="muted">{note}</p>
        </div>
        {children}
      </motion.div>
    </main>
  );
}

export function Login() {
  const [params] = useSearchParams();
  const { user } = useSession();
  const client = useQueryClient();
  const [form, setForm] = useState({ email: "", password: "" });
  const signIn = useMutation({
    mutationFn: () => api.post("/auth/login", form),
    onSuccess: ({ user: signedIn }) => client.setQueryData(["me"], signedIn),
  });
  if (user) return <Navigate to={user.mustChangePassword ? "/new-password" : safeNext(params.get("next"))} replace />;
  const errors = signIn.error?.fields || {};

  return (
    <Frame title="Sign in" note="For support staff.">
      <form
        className="form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          signIn.mutate();
        }}
      >
        <Field label="Email" error={errors.email}>
          {(props) => (
            <input
              className="input"
              type="email"
              autoComplete="username"
              autoFocus
              {...props}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password}>
          {(props) => (
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              {...props}
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
            />
          )}
        </Field>
        {signIn.error && !Object.keys(errors).length && (
          <p className="field-error" role="alert">
            {signIn.error.message}
          </p>
        )}
        <Button type="submit" variant="primary" size="large" busy={signIn.isPending}>
          Sign in
        </Button>
      </form>
      <p className="small muted">
        Forgot your password? Ask an admin on your team to reset it. Customers can <Link to="/track">track a complaint</Link>{" "}
        without an account.
      </p>
    </Frame>
  );
}

export function PasswordForm({ currentLabel, submitLabel, onDone }) {
  const client = useQueryClient();
  const [form, setForm] = useState({ current: "", next: "" });
  const change = useMutation({
    mutationFn: () => api.post("/auth/password", form),
    onSuccess: ({ user }) => {
      client.setQueryData(["me"], user);
      setForm({ current: "", next: "" });
      onDone();
    },
  });
  const errors = change.error?.fields || {};
  return (
    <form
      className="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        change.mutate();
      }}
    >
      <Field label={currentLabel} error={errors.current}>
        {(props) => (
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            {...props}
            value={form.current}
            onChange={(event) => setForm({ ...form, current: event.target.value })}
          />
        )}
      </Field>
      <Field label="New password" hint="At least 10 characters." error={errors.next}>
        {(props) => (
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            {...props}
            value={form.next}
            onChange={(event) => setForm({ ...form, next: event.target.value })}
          />
        )}
      </Field>
      {change.error && !Object.keys(errors).length && (
        <p className="field-error" role="alert">
          {change.error.message}
        </p>
      )}
      <Button type="submit" variant="primary" busy={change.isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}

export function NewPassword() {
  const { user, loading } = useSession();
  const signOut = useSignOut();
  const navigate = useNavigate();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return (
    <Frame title="Choose your password" note="Replace the temporary one before you start.">
      <PasswordForm currentLabel="Temporary password" submitLabel="Save and continue" onDone={() => navigate("/app")} />
      <Button variant="quiet" size="small" onClick={signOut}>
        Sign out
      </Button>
    </Frame>
  );
}
