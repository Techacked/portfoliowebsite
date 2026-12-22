import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./data";
type Message = {
  id: string;
  created: string;
  body: {
    Name: string;
    Email: string;
    Subject: string;
    Message: string;
    Company?: string;
  };
  delivery: string;
  error?: string;
  attempts?: number;
  due?: string;
  read?: boolean;
  archived?: boolean;
  deleted?: boolean;
};
export default function Inbox() {
  const [filter, choose] = useState("Inbox"),
    [term, search] = useState("");
  const client = useQueryClient();
  const q = useQuery({
    queryKey: ["inbox"],
    queryFn: () => api<Message[]>("/admin/inbox"),
    refetchInterval: 10000,
  });
  const action = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) =>
      api("/admin/inbox/" + id, { action }, "PATCH"),
    onSettled: () => client.invalidateQueries({ queryKey: ["inbox"] }),
  });
  const rows = q.data?.filter(
    (m) =>
      (filter === "Deleted"
        ? m.deleted
        : !m.deleted &&
          (filter === "Archived"
            ? m.archived
            : !m.archived && (filter === "Inbox" || !m.read))) &&
      Object.values(m.body)
        .join(" ")
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );
  return (
    <div className="grid gap-4">
      <div className="columns">
        <input
          type="search"
          aria-label="Search messages"
          placeholder="Search messages"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Message filter"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          {["Inbox", "Unread", "Archived", "Deleted"].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
      {action.isError && (
        <p role="alert">Update failed. Refresh the inbox and try again.</p>
      )}
      {q.isPending ? (
        "Loading messages…"
      ) : q.isError ? (
        <button onClick={() => q.refetch()}>Unable to load inbox. Retry</button>
      ) : !rows?.length ? (
        "No messages here."
      ) : (
        rows.map((m) => {
          const b = m.body;
          const button = (label: string, op: string) => (
            <button
              disabled={action.isPending}
              onClick={() => {
                if (op !== "delete" || confirm("Move this message to Deleted?"))
                  action.mutate({ id: m.id, action: op });
              }}
            >
              {label}
            </button>
          );
          return (
            <article key={m.id} className="panel p-5 grid gap-2">
              <small>
                {m.read ? "Read" : "Unread"} ·{" "}
                {new Date(m.created).toLocaleString()}
              </small>
              <h3>{b.Subject}</h3>
              <div>
                {b.Name}
                {b.Company && " · " + b.Company} ·{" "}
                <a
                  href={
                    "mailto:" + encodeURIComponent(b.Email).replace("%40", "@")
                  }
                >
                  {b.Email}
                </a>
              </div>
              <p className="whitespace-pre-wrap">{b.Message}</p>
              <small>
                Notification ·{" "}
                {m.delivery === "legacy"
                  ? "Saved before notifications were enabled"
                  : m.delivery}
                {!!m.attempts && " · Attempts " + m.attempts}
              </small>
              {m.error && <p>{m.error}</p>}
              {!m.deleted && m.delivery === "retrying" && m.due && (
                <p>Next retry {new Date(m.due).toLocaleString()}</p>
              )}
              <div className="flex gap-4 flex-wrap">
                {m.deleted ? (
                  button("Restore", "restore")
                ) : (
                  <>
                    {m.read
                      ? button("Mark unread", "unread")
                      : button("Mark read", "read")}
                    {m.archived
                      ? button("Restore", "restore")
                      : button("Archive", "archive")}
                    {button("Delete", "delete")}
                    {["retrying", "failed", "bounced"].includes(m.delivery) &&
                      button("Retry notification", "retry")}
                  </>
                )}
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
