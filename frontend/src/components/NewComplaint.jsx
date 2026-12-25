import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { api } from "../lib/api";
import { CATEGORIES } from "../lib/constants";
import { Button, Field, Modal } from "./ui";

const EMPTY = { name: "", email: "", phone: "", subject: "", category: "", text: "" };

export default function NewComplaint({ open, onOpenChange }) {
  const [form, setForm] = useState(EMPTY);
  const client = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: ({ name, email, phone, category, ...rest }) =>
      api.post("/complaints", { ...rest, ...(category && { category }), customer: { name, email, phone } }),
    onSuccess: ({ complaint }) => {
      client.invalidateQueries({ queryKey: ["complaints"] });
      setForm(EMPTY);
      onOpenChange(false);
      toast.success(`Complaint ${complaint.reference} logged`);
      navigate(`/app/complaints/${complaint.id}`);
    },
  });
  const errors = create.error?.fields || {};
  const bind = (key) => ({ value: form[key], onChange: (event) => setForm({ ...form, [key]: event.target.value }) });

  return (
    <Modal
      open={open}
      onOpenChange={(next) => {
        if (!next) create.reset();
        onOpenChange(next);
      }}
      title="Log a complaint"
      description="For complaints that reach you by phone, email or in person."
    >
      <form
        className="form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(form);
        }}
      >
        <div className="form-row">
          <Field label="Customer name" error={errors["customer.name"]}>
            {(props) => <input className="input" autoComplete="off" {...props} {...bind("name")} />}
          </Field>
          <Field label="Customer email" error={errors["customer.email"]}>
            {(props) => <input className="input" type="email" autoComplete="off" {...props} {...bind("email")} />}
          </Field>
        </div>
        <Field label="What happened?" error={errors.text}>
          {(props) => <textarea className="textarea" maxLength={5000} {...props} {...bind("text")} />}
        </Field>
        <div className="form-row">
          <Field label="Subject" optional error={errors.subject}>
            {(props) => <input className="input" maxLength={160} {...props} {...bind("subject")} />}
          </Field>
          <Field label="Category">
            {(props) => (
              <select className="select" {...props} {...bind("category")}>
                <option value="">Detect automatically</option>
                {CATEGORIES.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <Field label="Phone" optional error={errors["customer.phone"]}>
          {(props) => <input className="input" type="tel" autoComplete="off" {...props} {...bind("phone")} />}
        </Field>
        {create.error && !Object.keys(errors).length && (
          <p className="field-error" role="alert">
            {create.error.message}
          </p>
        )}
        <div className="form-actions">
          <Button onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" variant="primary" busy={create.isPending}>
            Log complaint
          </Button>
        </div>
      </form>
    </Modal>
  );
}
