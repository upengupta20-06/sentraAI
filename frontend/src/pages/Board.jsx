import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { AnimatePresence, motion } from "motion/react";
import { useNavigate } from "react-router";
import Fuse from "../components/Fuse";
import { Avatar, ErrorPanel, PageHead, Picker, PriorityBadge, SkeletonList } from "../components/ui";
import { api, toQuery } from "../lib/api";
import { useComplaintChanges, useTeam } from "../lib/changes";
import { CATEGORIES } from "../lib/constants";
import { useSession } from "../lib/session";

// Column width plus gap, as set in app.css.
const COLUMN_STEP = 292;

function Card({ item, lifted = false }) {
  return (
    <div className={`card ${lifted ? "card-lifted" : ""}`}>
      <p className="card-subject">{item.subject}</p>
      <p className="small muted truncate">
        {item.customer.name || "No name"} · {item.category}
      </p>
      <Fuse complaint={item} />
      <div className="card-foot">
        <PriorityBadge value={item.priority} />
        <Avatar name={item.assignee?.name} />
      </div>
    </div>
  );
}

function DraggableCard({ item, disabled }) {
  const navigate = useNavigate();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: item.id, data: { item }, disabled });
  const open = () => navigate(`/app/complaints/${item.id}`);
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: isDragging ? 0.35 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
    >
      <div
        ref={setNodeRef}
        className="card-grip"
        {...attributes}
        {...listeners}
        role="link"
        aria-roledescription={undefined}
        aria-disabled={undefined}
        aria-label={`${item.subject}, ${item.priority} priority. Enter opens it${disabled ? "" : ", Space picks it up to move it"}.`}
        tabIndex={0}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !isDragging) open();
          else listeners?.onKeyDown?.(event);
        }}
      >
        <Card item={item} />
      </div>
    </motion.li>
  );
}

function Column({ status, total, items, disabled }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section ref={setNodeRef} className={`column ${isOver ? "column-over" : ""}`} aria-label={status}>
      <header>
        <h2>{status}</h2>
        <span className="small muted num">{total}</span>
      </header>
      <ul>
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <DraggableCard key={item.id} item={item} disabled={disabled} />
          ))}
        </AnimatePresence>
      </ul>
      {!items.length && <p className="column-empty small muted">{isOver ? "Drop to move here" : "None"}</p>}
      {total > items.length && <p className="small muted column-more">{total - items.length} more in the queue</p>}
    </section>
  );
}

const moveCard = (data, item, to) => ({
  columns: data.columns.map((column) => {
    if (column.status === to) {
      return { ...column, total: column.total + 1, items: [{ ...item, status: to }, ...column.items] };
    }
    if (column.status !== item.status) return column;
    return { ...column, total: column.total - 1, items: column.items.filter(({ id }) => id !== item.id) };
  }),
});

// Pointers use the spot under the cursor. The keyboard has none, so it uses overlap.
const findColumn = (args) => {
  const under = pointerWithin(args);
  return under.length ? under : rectIntersection(args);
};

// One arrow press moves a card by one column.
const byColumn = (event, { currentCoordinates }) => {
  const step = { ArrowRight: COLUMN_STEP, ArrowLeft: -COLUMN_STEP }[event.code];
  if (!step) return undefined;
  event.preventDefault();
  return { ...currentCoordinates, x: currentCoordinates.x + step };
};

export default function Board() {
  const { canEdit } = useSession();
  const client = useQueryClient();
  const team = useTeam();
  const { update } = useComplaintChanges();
  const [filters, setFilters] = useState({ category: "", assignee: "" });
  const [dragged, setDragged] = useState(null);
  const queryKey = ["board", filters];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: () => api.get(`/complaints/board${toQuery(filters)}`),
  });
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A short hold, so a swipe still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: byColumn,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    })
  );

  const onDragEnd = async ({ active, over }) => {
    setDragged(null);
    const { item } = active.data.current;
    if (!over || over.id === item.status) return;
    await client.cancelQueries({ queryKey: ["board"] });
    const before = client.getQueryData(queryKey);
    client.setQueryData(queryKey, moveCard(before, item, over.id));
    update.mutate(
      { id: item.id, changes: { status: over.id } },
      { onError: () => client.setQueryData(queryKey, before) }
    );
  };

  return (
    <>
      <PageHead
        title="Board"
        actions={
          <>
            <Picker label="Category" all="All categories" options={CATEGORIES} value={filters.category} onChange={(category) => setFilters({ ...filters, category })} />
            <Picker
              label="Assignee"
              all="Anyone"
              options={[
                { value: "me", label: "You" },
                { value: "none", label: "Unassigned" },
                ...team.map(({ id, name }) => ({ value: id, label: name })),
              ]}
              value={filters.assignee}
              onChange={(assignee) => setFilters({ ...filters, assignee })}
            />
          </>
        }
      >
        {canEdit ? "Drag a card to change its status. " : ""}Resolved shows the last 7 days.
      </PageHead>
      {error && !data && <ErrorPanel error={error} onRetry={refetch} />}
      {!data && !error && <SkeletonList rows={3} height={160} />}
      {data && (
        <DndContext
          sensors={sensors}
          collisionDetection={findColumn}
          onDragStart={({ active }) => setDragged(active.data.current.item)}
          onDragCancel={() => setDragged(null)}
          onDragEnd={onDragEnd}
        >
          <div className="board">
            {data.columns.map((column) => (
              <Column key={column.status} {...column} disabled={!canEdit} />
            ))}
          </div>
          <DragOverlay dropAnimation={{ duration: 200, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)" }}>
            {dragged && <Card item={dragged} lifted />}
          </DragOverlay>
        </DndContext>
      )}
    </>
  );
}
