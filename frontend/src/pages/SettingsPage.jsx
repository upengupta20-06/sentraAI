import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button, ErrorPanel, Field, PageHead, SkeletonList } from "../components/ui";
import { api } from "../lib/api";
import { CATEGORIES, LEVELS } from "../lib/constants";

export default function SettingsPage() {
  const { data, error, refetch } = useQuery({ queryKey: ["settings"], queryFn: () => api.get("/settings") });
  return (
    <>
      <PageHead title="Rules and settings">These apply to the whole team.</PageHead>
      {error && !data && <ErrorPanel error={error} onRetry={refetch} />}
      {!data && !error && <SkeletonList rows={3} height={180} />}
      {data && <SettingsForm initial={data.settings} aiEnabled={data.aiEnabled} />}
    </>
  );
}

function SettingsForm({ initial, aiEnabled }) {
  const client = useQueryClient();
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const save = useMutation({
    mutationFn: () => api.put("/settings", form),
    onSuccess: (data) => {
      client.setQueryData(["settings"], data);
      client.invalidateQueries({ queryKey: ["portal-config"] });
      setForm(data.settings);
      setSaved(data.settings);
      toast.success("Settings saved. Open deadlines are being updated.");
    },
  });
  const errors = save.error?.fields || {};
  const changed = JSON.stringify(form) !== JSON.stringify(saved);

  const hours = (group, name) => (
    <Field key={name} label={name} error={errors[`${group}.${name}`]}>
      {(props) => (
        <span className="with-unit">
          <input
            className="input num"
            type="number"
            min="0.5"
            max="720"
            step="0.5"
            {...props}
            value={form[group][name]}
            onChange={(event) => setForm({ ...form, [group]: { ...form[group], [name]: event.target.value } })}
          />
          <span className="muted">hours</span>
        </span>
      )}
    </Field>
  );

  return (
    <form
      className="settings"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <section className="panel panel-pad">
        <h2>Company</h2>
        <Field label="Company name" hint="Customers see it on the portal and in drafted replies." error={errors.companyName}>
          {(props) => (
            <input className="input" maxLength={60} {...props} value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} />
          )}
        </Field>
      </section>

      <section className="panel panel-pad">
        <h2>Time to resolve, by category</h2>
        <p className="muted">The clock starts when a complaint arrives and stops while you wait for the customer.</p>
        <div className="hours-grid">{CATEGORIES.map((name) => hours("slaHours", name))}</div>
      </section>

      <section className="panel panel-pad">
        <h2>Longest time allowed, by priority</h2>
        <p className="muted">If this is shorter than the category time, it applies instead.</p>
        <div className="hours-grid">{[...LEVELS].reverse().map((name) => hours("priorityCaps", name))}</div>
      </section>

      <section className="panel panel-pad">
        <h2>Warnings and escalation</h2>
        <Field label={`Warn when ${form.warnPercent}% of the time is left`} error={errors.warnPercent}>
          {(props) => (
            <input
              className="range"
              type="range"
              min="5"
              max="75"
              step="5"
              {...props}
              value={form.warnPercent}
              onChange={(event) => setForm({ ...form, warnPercent: Number(event.target.value) })}
            />
          )}
        </Field>
        <label className="toggle">
          <input type="checkbox" checked={form.autoEscalate} onChange={(event) => setForm({ ...form, autoEscalate: event.target.checked })} />
          <span className="toggle-track" aria-hidden />
          <span>
            <strong>Escalate automatically</strong>
            <span className="small muted">When a deadline passes, raise the priority to Critical and alert the assignee and admins.</span>
          </span>
        </label>
      </section>

      <section className="panel panel-pad">
        <h2>AI</h2>
        <p className="muted">
          {aiEnabled
            ? "Connected. New complaints are analysed by AI, and drafts and summaries use it too."
            : "Not connected. Analysis and drafts use built-in rules. To connect AI, set OPENAI_API_KEY on the server and restart it."}
        </p>
      </section>

      <div className="settings-save">
        {save.error && (
          <p className="field-error" role="alert">
            {Object.keys(errors).length ? "Some values need another look." : save.error.message}
          </p>
        )}
        {changed && !save.error && <span className="small muted">You have unsaved changes.</span>}
        <Button type="submit" variant="primary" disabled={!changed} busy={save.isPending}>
          Save settings
        </Button>
      </div>
    </form>
  );
}
