import { useEffect, useState } from "react";
import { Command } from "cmdk";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { FileText, LogOut, Moon, Plus, Search, Sun } from "lucide-react";
import { api, toQuery } from "../lib/api";
import { toggleTheme, useTheme } from "../lib/theme";
import { StatusBadge } from "./ui";

function useDebounced(value, delay = 200) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export default function CommandMenu({ open, onOpenChange, links, canEdit, onNew, onSignOut }) {
  const [text, setText] = useState("");
  const query = useDebounced(text.trim());
  const navigate = useNavigate();
  const theme = useTheme();
  const { data, isFetching } = useQuery({
    queryKey: ["complaints", "command", query],
    queryFn: () => api.get(`/complaints${toQuery({ q: query, limit: 6, sort: "updated" })}`),
    enabled: open && query.length >= 2,
  });

  const run = (action) => () => {
    onOpenChange(false);
    setText("");
    action();
  };
  const matches = (label) => label.toLowerCase().includes(text.trim().toLowerCase());
  const actions = [
    ...(canEdit ? [{ label: "Log a complaint", icon: Plus, action: onNew }] : []),
    { label: theme === "dark" ? "Use the light theme" : "Use the dark theme", icon: theme === "dark" ? Sun : Moon, action: toggleTheme },
    { label: "Sign out", icon: LogOut, action: onSignOut },
  ].filter((item) => matches(item.label));
  const pages = links.filter((link) => matches(link.label));
  const found = query.length >= 2 ? data?.items || [] : [];

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Search and commands"
      shouldFilter={false}
      overlayClassName="overlay"
      contentClassName="command"
    >
      <div className="command-input">
        <Search size={18} aria-hidden />
        <Command.Input value={text} onValueChange={setText} placeholder="Search complaints or jump to a page" />
        <kbd>Esc</kbd>
      </div>
      <Command.List>
        <Command.Empty>{isFetching ? "Searching…" : "Nothing matches that."}</Command.Empty>
        {found.length > 0 && (
          <Command.Group heading="Complaints">
            {found.map((item) => (
              <Command.Item
                key={item.id}
                value={item.id}
                className="menu-item"
                onSelect={run(() => navigate(`/app/complaints/${item.id}`))}
              >
                <FileText size={16} aria-hidden />
                <span className="command-text">
                  <span className="truncate">{item.subject}</span>
                  <span className="small muted truncate">
                    {item.reference} · {item.customer.name || "No name"}
                  </span>
                </span>
                <StatusBadge value={item.status} />
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {pages.length > 0 && (
          <Command.Group heading="Go to">
            {pages.map(({ to, label, icon: Icon }) => (
              <Command.Item key={to} value={to} className="menu-item" onSelect={run(() => navigate(to))}>
                <Icon size={16} aria-hidden />
                {label}
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {actions.length > 0 && (
          <Command.Group heading="Actions">
            {actions.map(({ label, icon: Icon, action }) => (
              <Command.Item key={label} value={label} className="menu-item" onSelect={run(action)}>
                <Icon size={16} aria-hidden />
                {label}
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command.Dialog>
  );
}
