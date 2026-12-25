import * as Menu from "@radix-ui/react-dropdown-menu";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate } from "react-router";
import { Bell, Flame, MessageSquare, ShieldAlert, TriangleAlert, UserRound } from "lucide-react";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";
import { Button } from "./ui";

const ICONS = {
  assigned: UserRound,
  "customer-reply": MessageSquare,
  "at-risk": Flame,
  escalated: TriangleAlert,
  critical: ShieldAlert,
};

export default function Notifications() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ["notifications"], queryFn: () => api.get("/notifications") });
  const markRead = useMutation({
    mutationFn: () => api.post("/notifications/read"),
    onSuccess: () => client.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const unread = data?.unread || 0;

  return (
    <Menu.Root onOpenChange={(open) => !open && unread > 0 && markRead.mutate()}>
      <Menu.Trigger asChild>
        <Button variant="quiet" className="bell" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell size={18} aria-hidden />
          <AnimatePresence>
            {unread > 0 && (
              <motion.span
                key={unread}
                className="bell-count num"
                initial={{ scale: 0.4 }}
                animate={{ scale: 1 }}
                exit={{ scale: 0 }}
                transition={{ type: "spring", stiffness: 520, damping: 18 }}
              >
                {unread > 9 ? "9+" : unread}
              </motion.span>
            )}
          </AnimatePresence>
        </Button>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="menu notifications" align="end" sideOffset={8} collisionPadding={12}>
          <Menu.Label className="menu-label">Notifications</Menu.Label>
          {!data?.items.length && <p className="notifications-empty muted">You're up to date.</p>}
          {data?.items.map((item) => {
            const Icon = ICONS[item.type] || Bell;
            return (
              <Menu.Item
                key={item.id}
                className={`menu-item notification ${item.read ? "" : "unread"}`}
                onSelect={() => item.complaintId && navigate(`/app/complaints/${item.complaintId}`)}
              >
                <Icon size={17} aria-hidden />
                <span>
                  <strong>{item.title}</strong>
                  <span className="small muted">{item.body}</span>
                  <span className="small muted">{timeAgo(item.createdAt)}</span>
                </span>
              </Menu.Item>
            );
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
