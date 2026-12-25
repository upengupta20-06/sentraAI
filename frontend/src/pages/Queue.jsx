import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Link, useSearchParams } from "react-router";
import { Download, Inbox, Search, ShieldAlert, X } from "lucide-react";
import Fuse from "../components/Fuse";
import {
  Avatar,
  Button,
  Empty,
  ErrorPanel,
  PageHead,
  Pager,
  Picker,
  PriorityBadge,
  SkeletonList,
  StatusBadge,
} from "../components/ui";
import { api, toQuery } from "../lib/api";
import { useComplaintChanges, useTeam } from "../lib/changes";
import { CATEGORIES, LEVELS, STATUSES } from "../lib/constants";
import { plural, timeAgo } from "../lib/format";
import { useSession } from "../lib/session";

const VIEWS = [
  { value: "", label: "Open", filter: { status: "active" } },
  { value: "mine", label: "Yours", filter: { status: "active", assignee: "me" }, fixedAssignee: true },
  { value: "unassigned", label: "Unassigned", filter: { status: "active", assignee: "none" }, fixedAssignee: true },
  { value: "overdue", label: "Overdue", filter: { view: "overdue" } },
  { value: "at-risk", label: "Due soon", filter: { view: "at-risk" } },
  { value: "regulatory", label: "Regulatory", filter: { status: "active", view: "regulatory" } },
  { value: "resolved", label: "Resolved", filter: { status: "Resolved", sort: "updated" } },
  { value: "all", label: "Everything", filter: { sort: "newest" } },
];
const SORTS = [
  { value: "deadline", label: "Soonest deadline" },
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "updated", label: "Recently updated" },
];
const HIGHEST_FIRST = [...LEVELS].reverse();

export default function Queue() {
  const [params, setParams] = useSearchParams();
  const { canEdit } = useSession();
  const team = useTeam();
  const people = team.map(({ id, name }) => ({ value: id, label: name }));
  const { bulk } = useComplaintChanges();
  const [selected, setSelected] = useState(new Set());
  const query = params.get("q") || "";
  const [search, setSearch] = useState(query);

  const view = VIEWS.find(({ value }) => value === (params.get("view") || "")) || VIEWS[0];
  const page = Number(params.get("page")) || 1;
  const filters = {
    ...view.filter,
    q: query,
    category: params.get("category"),
    priority: params.get("priority"),
    ...(!view.fixedAssignee && params.get("assignee") && { assignee: params.get("assignee") }),
    ...(params.get("sort") && { sort: params.get("sort") }),
  };

  // Filters live in the address, so a view can be bookmarked or shared.
  const change = (next, options = { replace: true }) => {
    setSelected(new Set());
    setParams((current) => {
      const updated = new URLSearchParams(current);
      updated.delete("page");
      for (const [key, value] of Object.entries(next)) {
        if (value) updated.set(key, value);
        else updated.delete(key);
      }
      return updated;
    }, options);
  };

  useEffect(() => {
    if (search.trim() === query) return undefined;
    const timer = setTimeout(() => change({ q: search.trim() }), 300);
    return () => clearTimeout(timer);
    // Only typing starts a search.
  }, [search]);

  const { data, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ["complaints", filters, page],
    queryFn: () => api.get(`/complaints${toQuery({ ...filters, page })}`),
    placeholderData: keepPreviousData,
  });
  const items = data?.items || [];
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));
  const toggle = (id) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setSelected(next);
  };
  const apply = (changes) => bulk.mutate({ ids: [...selected], changes }, { onSuccess: () => setSelected(new Set()) });
  const narrowed = ["q", "category", "priority", "assignee"].some((key) => params.get(key));

  return (
    <>
      <PageHead
        title="Queue"
        actions={
          canEdit && (
            <a className="btn" href={`/api/complaints/export.csv${toQuery(filters)}`} download>
              <Download size={17} aria-hidden /> Export CSV
            </a>
          )
        }
      >
        {data ? plural(data.total, "complaint") : "Loading…"}
      </PageHead>

      <div className="tabs" role="group" aria-label="Views">
        {VIEWS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className="tab"
            aria-pressed={view.value === value}
            onClick={() => change({ view: value, sort: "" })}
          >
            {label}
            {view.value === value && <motion.span layoutId="tab-line" className="tab-line" />}
          </button>
        ))}
      </div>

      <div className="filters">
        <div className="search-field">
          <Search size={16} aria-hidden />
          <input
            className="input"
            type="search"
            placeholder="Search subject, customer, reference or tag"
            aria-label="Search complaints"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <Picker label="Category" all="All categories" options={CATEGORIES} value={params.get("category")} onChange={(category) => change({ category })} />
        <Picker label="Priority" all="All priorities" options={HIGHEST_FIRST} value={params.get("priority")} onChange={(priority) => change({ priority })} />
        {!view.fixedAssignee && (
          <Picker label="Assignee" all="Anyone" options={people} value={params.get("assignee")} onChange={(assignee) => change({ assignee })} />
        )}
        <Picker label="Sort" options={SORTS} value={filters.sort || "deadline"} onChange={(sort) => change({ sort })} />
        {narrowed && (
          <Button
            variant="quiet"
            icon={X}
            onClick={() => {
              setSearch("");
              change({ q: "", category: "", priority: "", assignee: "" });
            }}
          >
            Clear
          </Button>
        )}
      </div>

      {error && !data && <ErrorPanel error={error} onRetry={refetch} />}
      {!data && !error && <SkeletonList rows={8} height={64} />}
      {data && !items.length && (
        <div className="panel">
          <Empty icon={Inbox} title={narrowed ? "No complaints match" : "Nothing here"}>
            {narrowed ? "Try fewer filters or another search." : "Complaints in this view show up here."}
          </Empty>
        </div>
      )}
      {items.length > 0 && (
        <div className={`panel queue ${isPlaceholderData ? "stale" : ""}`}>
          <table className="table queue-table">
            <thead>
              <tr>
                {canEdit && (
                  <th scope="col" className="cell-check">
                    <input
                      type="checkbox"
                      className="check"
                      aria-label="Select all on this page"
                      checked={allSelected}
                      onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)))}
                    />
                  </th>
                )}
                <th scope="col">Complaint</th>
                <th scope="col">Priority</th>
                <th scope="col">Status</th>
                <th scope="col">Assignee</th>
                <th scope="col" className="cell-fuse">
                  Deadline
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <motion.tr
                  key={item.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.25, delay: Math.min(index, 12) * 0.02 }}
                  className={selected.has(item.id) ? "selected" : ""}
                >
                  {canEdit && (
                    <td className="cell-check">
                      <input
                        type="checkbox"
                        className="check"
                        aria-label={`Select ${item.reference}`}
                        checked={selected.has(item.id)}
                        onChange={() => toggle(item.id)}
                      />
                    </td>
                  )}
                  <td className="cell-main">
                    <Link to={`/app/complaints/${item.id}`} className="queue-subject">
                      {item.subject}
                    </Link>
                    <span className="small muted queue-meta">
                      <span className="num">{item.reference}</span>
                      <span>{item.customer.name || "No name"}</span>
                      <span>{item.category}</span>
                      <span>{timeAgo(item.createdAt)}</span>
                      {item.regulatoryFlag && (
                        <span className="badge badge-amber">
                          <ShieldAlert size={12} aria-hidden /> Regulatory
                        </span>
                      )}
                      {item.tags.map((tag) => (
                        <span key={tag} className="badge">
                          {tag}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="cell-priority">
                    <PriorityBadge value={item.priority} />
                  </td>
                  <td className="cell-status">
                    <StatusBadge value={item.status} />
                  </td>
                  <td className="cell-person">
                    <span className="person">
                      <Avatar name={item.assignee?.name} />
                      <span className="truncate">{item.assignee?.name || "Unassigned"}</span>
                    </span>
                  </td>
                  <td className="cell-fuse">
                    <Fuse complaint={item} />
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <Pager
          page={page}
          pages={data.pages}
          onChange={(next) => {
            change({ page: String(next) }, {});
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      <AnimatePresence>
        {selected.size > 0 && (
          <motion.div
            className="bulk"
            role="region"
            aria-label="Change selected complaints"
            initial={{ y: 80, opacity: 0, x: "-50%" }}
            animate={{ y: 0, opacity: 1, x: "-50%" }}
            exit={{ y: 80, opacity: 0, x: "-50%" }}
            transition={{ type: "spring", stiffness: 420, damping: 36 }}
          >
            <strong className="num">{selected.size} selected</strong>
            <Picker
              small
              label="Assign selected"
              prompt="Assign to…"
              options={[{ value: "none", label: "Nobody" }, ...people]}
              disabled={bulk.isPending}
              onChange={(id) => apply({ assignee: id === "none" ? null : id })}
            />
            <Picker
              small
              label="Change status of selected"
              prompt="Set status…"
              options={STATUSES}
              disabled={bulk.isPending}
              onChange={(status) => apply({ status })}
            />
            <Picker
              small
              label="Change priority of selected"
              prompt="Set priority…"
              options={HIGHEST_FIRST}
              disabled={bulk.isPending}
              onChange={(priority) => apply({ priority })}
            />
            <Button size="small" variant="quiet" icon={X} aria-label="Clear selection" onClick={() => setSelected(new Set())} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
