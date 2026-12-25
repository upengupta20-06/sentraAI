import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageSquareText, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Empty, ErrorPanel, Field, Modal, PageHead, Picker, SkeletonList } from "../components/ui";
import { api } from "../lib/api";
import { CATEGORIES } from "../lib/constants";
import { PLACEHOLDERS } from "../lib/replies";
import { useSession } from "../lib/session";

export default function SavedReplies() {
  const { isAdmin } = useSession();
  const client = useQueryClient();
  const [editing, setEditing] = useState(null);
  const { data, error, refetch } = useQuery({ queryKey: ["saved-replies"], queryFn: () => api.get("/saved-replies") });
  const remove = useMutation({
    mutationFn: (item) => api.delete(`/saved-replies/${item.id}`),
    onSuccess: (_, item) => {
      client.invalidateQueries({ queryKey: ["saved-replies"] });
      toast.success("Saved reply deleted", {
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              await api.post("/saved-replies", { title: item.title, body: item.body, category: item.category });
              client.invalidateQueries({ queryKey: ["saved-replies"] });
            } catch (reason) {
              toast.error(reason.message);
            }
          },
        },
      });
    },
    onError: (reason) => toast.error(reason.message),
  });

  const add = isAdmin && (
    <Button variant="primary" icon={Plus} onClick={() => setEditing({ title: "", body: "", category: null })}>
      New saved reply
    </Button>
  );

  return (
    <>
      <PageHead title="Saved replies" actions={data?.items.length > 0 && add}>
        Answers your team can insert while replying to a customer.
      </PageHead>
      {error && !data && <ErrorPanel error={error} onRetry={refetch} />}
      {!data && !error && <SkeletonList rows={3} height={130} />}
      {data && !data.items.length && (
        <div className="panel">
          <Empty icon={MessageSquareText} title="No saved replies yet" action={add}>
            {isAdmin ? "Start with the answer your team types most often." : "An admin can add them."}
          </Empty>
        </div>
      )}
      <ul className="reply-list">
        {data?.items.map((item) => (
          <li key={item.id} className="panel panel-pad">
            <div className="panel-head">
              <div>
                <h2>{item.title}</h2>
                <p className="small muted">{item.category || "Any category"}</p>
              </div>
              {isAdmin && (
                <div className="row-actions">
                  <Button size="small" variant="quiet" icon={Pencil} aria-label={`Edit ${item.title}`} onClick={() => setEditing(item)} />
                  <Button size="small" variant="quiet" icon={Trash2} aria-label={`Delete ${item.title}`} onClick={() => remove.mutate(item)} />
                </div>
              )}
            </div>
            <p className="prewrap reply-body">{item.body}</p>
          </li>
        ))}
      </ul>
      {editing && <Editor key={editing.id || "new"} item={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function Editor({ item, onClose }) {
  const client = useQueryClient();
  const [form, setForm] = useState({ title: item.title, body: item.body, category: item.category || "" });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, category: form.category || null };
      return item.id ? api.put(`/saved-replies/${item.id}`, body) : api.post("/saved-replies", body);
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["saved-replies"] });
      toast.success("Saved reply stored");
      onClose();
    },
  });
  const errors = save.error?.fields || {};
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={item.id ? "Edit saved reply" : "New saved reply"}>
      <form
        className="form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <Field label="Title" hint="Only your team sees this." error={errors.title}>
          {(props) => (
            <input className="input" maxLength={80} {...props} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
          )}
        </Field>
        <Field label="Reply" hint={`Filled in when used: ${PLACEHOLDERS.join(", ")}`} error={errors.body}>
          {(props) => (
            <textarea className="textarea" rows={8} maxLength={4000} {...props} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} />
          )}
        </Field>
        <Field label="Show first for">
          {(props) => (
            <Picker {...props} label="Show first for" all="Any category" options={CATEGORIES} value={form.category} onChange={(category) => setForm({ ...form, category })} />
          )}
        </Field>
        {save.error && !Object.keys(errors).length && (
          <p className="field-error" role="alert">
            {save.error.message}
          </p>
        )}
        <div className="form-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={save.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}
