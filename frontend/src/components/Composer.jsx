import { useState } from "react";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, Lock, MessageSquareText, Send, Sparkles } from "lucide-react";
import { Button } from "./ui";
import { api } from "../lib/api";
import { useRefreshLists } from "../lib/changes";
import { TONES } from "../lib/constants";
import { fillReply } from "../lib/replies";
import { useSession } from "../lib/session";

const WAYS_TO_SEND = [
  { status: "", label: "Send" },
  { status: "Waiting on Customer", label: "Send and wait for the customer" },
  { status: "Resolved", label: "Send and resolve" },
];

const HINTS = {
  ai: "Drafted by AI. Read it before you send.",
  rules: "Drafted from a template. Adjust it before you send.",
};

export default function Composer({ complaint }) {
  const client = useQueryClient();
  const refreshLists = useRefreshLists();
  const { user } = useSession();
  const [mode, setMode] = useState("reply");
  const [text, setText] = useState({ reply: "", note: "" });
  const [draftSource, setDraftSource] = useState(null);
  const { data: saved } = useQuery({ queryKey: ["saved-replies"], queryFn: () => api.get("/saved-replies") });
  const isNote = mode === "note";
  const message = text[mode];
  const write = (value) => setText((current) => ({ ...current, [mode]: value }));

  const send = useMutation({
    mutationFn: ({ status }) =>
      isNote
        ? api.post(`/complaints/${complaint.id}/notes`, { message })
        : api.post(`/complaints/${complaint.id}/replies`, { message, ...(status && { status }) }),
    onSuccess: (data) => {
      client.setQueryData(["complaint", complaint.id], data);
      write("");
      setDraftSource(null);
      refreshLists();
      toast.success(isNote ? "Note added" : "Reply posted to the customer's tracking page");
    },
    onError: (error) => toast.error(error.message),
  });
  const draft = useMutation({
    mutationFn: (tone) => api.post(`/complaints/${complaint.id}/draft`, { tone }),
    onSuccess: ({ text: drafted, source }) => {
      setText((current) => ({ ...current, reply: drafted }));
      setDraftSource(source);
    },
    onError: (error) => toast.error(error.message),
  });
  const insertSaved = (reply) => {
    const body = fillReply(reply.body, { complaint, agent: user.name });
    write(message ? `${message.trimEnd()}\n\n${body}` : body);
  };
  // The ones for this category come first.
  const replies = [...(saved?.items || [])].sort(
    (a, b) => Number(b.category === complaint.category) - Number(a.category === complaint.category)
  );
  const canSend = message.trim() && !send.isPending;

  return (
    <form
      className={`panel composer ${isNote ? "composer-note" : ""}`}
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate({ status: "" });
      }}
    >
      <div className="composer-head">
        <div className="segmented" role="group" aria-label="Message type">
          <button type="button" aria-pressed={!isNote} onClick={() => setMode("reply")}>
            Reply
          </button>
          <button type="button" aria-pressed={isNote} onClick={() => setMode("note")}>
            <Lock size={13} aria-hidden /> Internal note
          </button>
        </div>
        {!isNote && (
          <div className="composer-tools">
            <ButtonMenu icon={Sparkles} label="Draft a reply" busy={draft.isPending}>
              <Menu.Label className="menu-label">{message ? "This replaces what you wrote" : "Choose a tone"}</Menu.Label>
              {TONES.map(({ value, label }) => (
                <Menu.Item key={value} className="menu-item" onSelect={() => draft.mutate(value)}>
                  {label}
                </Menu.Item>
              ))}
            </ButtonMenu>
            <ButtonMenu icon={MessageSquareText} label="Saved replies" disabled={!replies.length}>
              {replies.map((reply) => (
                <Menu.Item key={reply.id} className="menu-item" onSelect={() => insertSaved(reply)}>
                  {reply.title}
                </Menu.Item>
              ))}
            </ButtonMenu>
          </div>
        )}
      </div>
      <label className="sr-only" htmlFor="composer">
        {isNote ? "Internal note" : "Reply to the customer"}
      </label>
      <textarea
        id="composer"
        className="textarea"
        maxLength={5000}
        placeholder={isNote ? "Only your team sees this" : "Write to the customer"}
        value={message}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && canSend) send.mutate({ status: "" });
        }}
      />
      <div className="composer-foot">
        <p className="small muted">{!isNote && (HINTS[draftSource] || "The customer reads replies on the tracking page.")}</p>
        <div className="split">
          <Button type="submit" variant="primary" icon={isNote ? undefined : Send} busy={send.isPending} disabled={!canSend}>
            {isNote ? "Add note" : "Send reply"}
          </Button>
          {!isNote && (
            <Menu.Root>
              <Menu.Trigger asChild>
                <Button variant="primary" icon={ChevronDown} aria-label="More ways to send" disabled={!canSend} />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content className="menu" align="end" side="top" sideOffset={6}>
                  {WAYS_TO_SEND.map(({ status, label }) => (
                    <Menu.Item key={label} className="menu-item" onSelect={() => send.mutate({ status })}>
                      {label}
                    </Menu.Item>
                  ))}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          )}
        </div>
      </div>
    </form>
  );
}

function ButtonMenu({ icon, label, busy, disabled, children }) {
  return (
    <Menu.Root>
      <Menu.Trigger asChild>
        <Button size="small" icon={icon} busy={busy} disabled={disabled}>
          {label}
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="menu" align="end" sideOffset={6} collisionPadding={12}>
          {children}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
