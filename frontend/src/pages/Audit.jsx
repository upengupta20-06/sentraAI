import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Empty, ErrorPanel, PageHead, Pager, SkeletonList } from "../components/ui";
import { api } from "../lib/api";
import { dateTime, plural } from "../lib/format";

const ACTIONS = {
  "auth.login": "Signed in",
  "auth.failed": "Failed sign-in",
  "auth.password-changed": "Changed their password",
  "user.created": "Added a person",
  "user.updated": "Changed a person",
  "user.password-reset": "Reset a password",
  "settings.updated": "Changed the settings",
  "complaint.updated": "Changed a complaint",
  "complaint.replied": "Replied to a customer",
  "complaint.deleted": "Deleted a complaint",
  "complaints.exported": "Exported complaints",
  "saved-reply.created": "Added a saved reply",
  "saved-reply.updated": "Changed a saved reply",
  "saved-reply.deleted": "Deleted a saved reply",
};

export default function Audit() {
  const [page, setPage] = useState(1);
  const { data, error, refetch, isPlaceholderData } = useQuery({
    queryKey: ["audit", page],
    queryFn: () => api.get(`/audit?page=${page}`),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
  return (
    <>
      <PageHead title="Audit log">{data ? plural(data.total, "entry", "entries") : "Loading…"}</PageHead>
      {error && !data && <ErrorPanel error={error} onRetry={refetch} />}
      {!data && !error && <SkeletonList rows={8} height={44} />}
      {data && !data.items.length && (
        <div className="panel">
          <Empty title="Nothing recorded yet">Sign-ins and changes show up here.</Empty>
        </div>
      )}
      {data?.items.length > 0 && (
        <div className={`panel table-scroll ${isPlaceholderData ? "stale" : ""}`}>
          <table className="table audit-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What</th>
                <th scope="col">Details</th>
                <th scope="col">IP address</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id}>
                  <td className="num nowrap">{dateTime(item.createdAt)}</td>
                  <td className="nowrap">{item.actorName}</td>
                  <td className="nowrap">{ACTIONS[item.action] || item.action}</td>
                  <td>
                    {item.target} {item.detail && <span className="muted">{item.detail}</span>}
                  </td>
                  <td className="num muted">{item.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={page} pages={data.pages} onChange={setPage} />}
    </>
  );
}
