import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, KeyRound, UserPlus } from "lucide-react";
import { Avatar, Button, ErrorPanel, Field, Modal, PageHead, Picker, SkeletonList } from "../components/ui";
import { api } from "../lib/api";
import { ROLES } from "../lib/constants";
import { timeAgo } from "../lib/format";
import { useSession } from "../lib/session";

export default function Team() {
  const { user: me } = useSession();
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [confirming, setConfirming] = useState(null);
  const [issued, setIssued] = useState(null);
  const { data, error, refetch } = useQuery({ queryKey: ["users"], queryFn: () => api.get("/users") });
  const refresh = () => [["users"], ["team"], ["complaints"]].forEach((queryKey) => client.invalidateQueries({ queryKey }));

  const update = useMutation({
    mutationFn: ({ id, changes }) => api.patch(`/users/${id}`, changes),
    onSuccess: ({ user }) => {
      refresh();
      if (user.id === me.id) client.invalidateQueries({ queryKey: ["me"] });
      toast.success(`${user.name} updated`);
      setConfirming(null);
    },
    onError: (reason) => toast.error(reason.message),
  });
  const reset = useMutation({
    mutationFn: ({ id }) => api.post(`/users/${id}/reset-password`),
    onSuccess: ({ temporaryPassword }, person) => {
      setConfirming(null);
      setIssued({ ...person, password: temporaryPassword });
    },
    onError: (reason) => toast.error(reason.message),
  });

  return (
    <>
      <PageHead
        title="Team"
        actions={
          <Button variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>
            Add person
          </Button>
        }
      >
        Who can sign in, and what they can do.
      </PageHead>
      {error && !data && <ErrorPanel error={error} onRetry={refetch} />}
      {!data && !error && <SkeletonList rows={4} height={64} />}
      {data && (
        <div className="panel table-scroll">
          <table className="table team-table">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Role</th>
                <th scope="col">Last sign-in</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((person) => (
                <tr key={person.id} className={person.active ? "" : "inactive"}>
                  <td>
                    <span className="person">
                      <Avatar name={person.name} />
                      <span>
                        <strong>{person.name}</strong> {person.id === me.id && <span className="badge">You</span>}{" "}
                        {!person.active && <span className="badge">Deactivated</span>}
                        <br />
                        <span className="small muted">{person.email}</span>
                      </span>
                    </span>
                  </td>
                  <td>
                    <Picker
                      small
                      label={`Role of ${person.name}`}
                      options={ROLES}
                      value={person.role}
                      disabled={!person.active || person.id === me.id || update.isPending}
                      onChange={(role) => update.mutate({ id: person.id, changes: { role } })}
                    />
                  </td>
                  <td className="small">{person.lastLoginAt ? timeAgo(person.lastLoginAt) : "Never"}</td>
                  <td>
                    {person.id !== me.id && (
                      <div className="row-actions">
                        {person.active && (
                          <Button size="small" variant="quiet" icon={KeyRound} onClick={() => setConfirming({ person, action: "reset" })}>
                            Reset password
                          </Button>
                        )}
                        <Button
                          size="small"
                          variant="quiet"
                          onClick={() =>
                            person.active
                              ? setConfirming({ person, action: "deactivate" })
                              : update.mutate({ id: person.id, changes: { active: true } })
                          }
                        >
                          {person.active ? "Deactivate" : "Reactivate"}
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AddPerson
        open={adding}
        onOpenChange={setAdding}
        onAdded={({ user, temporaryPassword }) => {
          refresh();
          setAdding(false);
          setIssued({ ...user, password: temporaryPassword });
        }}
      />

      <Modal
        open={Boolean(confirming)}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={confirming?.action === "reset" ? `Reset ${confirming.person.name}'s password?` : `Deactivate ${confirming?.person.name}?`}
        description={
          confirming?.action === "reset"
            ? "They are signed out everywhere, and you get a temporary password to pass on."
            : "They are signed out at once, and their open complaints become unassigned. You can reactivate them later."
        }
      >
        <div className="form-actions">
          <Button onClick={() => setConfirming(null)}>Cancel</Button>
          {confirming?.action === "reset" ? (
            <Button variant="primary" busy={reset.isPending} onClick={() => reset.mutate(confirming.person)}>
              Reset password
            </Button>
          ) : (
            <Button
              variant="danger"
              busy={update.isPending}
              onClick={() => update.mutate({ id: confirming.person.id, changes: { active: false } })}
            >
              Deactivate
            </Button>
          )}
        </div>
      </Modal>

      <Modal
        open={Boolean(issued)}
        onOpenChange={(open) => !open && setIssued(null)}
        title={`Temporary password for ${issued?.name}`}
        description="Pass this on privately. It isn't shown again, and they choose their own when they sign in."
      >
        <div className="secret">
          <code>{issued?.password}</code>
          <Button
            size="small"
            icon={Copy}
            onClick={() =>
              navigator.clipboard.writeText(issued.password).then(
                () => toast.success("Password copied"),
                () => toast.error("The browser didn't allow copying")
              )
            }
          >
            Copy
          </Button>
        </div>
        <p className="small muted">They sign in with {issued?.email}.</p>
        <div className="form-actions">
          <Button variant="primary" onClick={() => setIssued(null)}>
            Done
          </Button>
        </div>
      </Modal>
    </>
  );
}

const EMPTY = { name: "", email: "", role: "agent" };

function AddPerson({ open, onOpenChange, onAdded }) {
  const [form, setForm] = useState(EMPTY);
  const add = useMutation({
    mutationFn: () => api.post("/users", form),
    onSuccess: (data) => {
      setForm(EMPTY);
      onAdded(data);
    },
  });
  const errors = add.error?.fields || {};
  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) add.reset();
        onOpenChange(next);
      }}
      title="Add a person"
    >
      <form
        className="form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate();
        }}
      >
        <Field label="Name" error={errors.name}>
          {(props) => (
            <input className="input" autoComplete="off" {...props} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
          )}
        </Field>
        <Field label="Work email" error={errors.email}>
          {(props) => (
            <input className="input" type="email" autoComplete="off" {...props} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          )}
        </Field>
        <fieldset className="role-options">
          <legend className="field-label">Role</legend>
          {ROLES.map(({ value, label, hint }) => (
            <label key={value}>
              <input type="radio" name="role" checked={form.role === value} onChange={() => setForm({ ...form, role: value })} />
              <span>
                <strong>{label}</strong>
                <span className="small muted">{hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {add.error && !Object.keys(errors).length && (
          <p className="field-error" role="alert">
            {add.error.message}
          </p>
        )}
        <div className="form-actions">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" busy={add.isPending}>
            Add person
          </Button>
        </div>
      </form>
    </Modal>
  );
}
