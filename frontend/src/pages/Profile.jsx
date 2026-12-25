import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button, Field, PageHead } from "../components/ui";
import { api } from "../lib/api";
import { ROLES } from "../lib/constants";
import { useSession } from "../lib/session";
import { PasswordForm } from "./Login";

export default function Profile() {
  const { user } = useSession();
  const client = useQueryClient();
  const [name, setName] = useState(user.name);
  const save = useMutation({
    mutationFn: () => api.patch("/auth/me", { name }),
    onSuccess: ({ user: updated }) => {
      client.setQueryData(["me"], updated);
      client.invalidateQueries({ queryKey: ["team"] });
      toast.success("Name saved");
    },
  });
  return (
    <>
      <PageHead title="Your profile">
        {user.email} · {ROLES.find(({ value }) => value === user.role)?.label}
      </PageHead>
      <div className="settings">
        <section className="panel panel-pad">
          <h2>Name</h2>
          <form
            className="form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            <Field label="Your name" hint="Customers see your first name when you reply." error={save.error?.message}>
              {(props) => <input className="input" autoComplete="name" maxLength={80} {...props} value={name} onChange={(event) => setName(event.target.value)} />}
            </Field>
            <Button type="submit" variant="primary" busy={save.isPending} disabled={name.trim() === user.name}>
              Save name
            </Button>
          </form>
        </section>
        <section className="panel panel-pad">
          <h2>Password</h2>
          <p className="muted">Changing it signs you out on every other device.</p>
          <PasswordForm
            currentLabel="Current password"
            submitLabel="Change password"
            onDone={() => toast.success("Password changed")}
          />
        </section>
      </div>
    </>
  );
}
