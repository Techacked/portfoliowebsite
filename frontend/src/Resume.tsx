import { useState } from "react";
import { Download } from "lucide-react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base, api } from "./data";

const positions = [
  "bottom-right",
  "middle-right",
  "bottom-left",
  "middle-left",
];
type Version = {
  id: string;
  filename: string;
  created: string;
  downloads: number;
  pages: number;
  size: number;
  deleting: boolean;
};
type Settings = { label: string; enabled: boolean; position: string };
type State = Settings & {
  active: string | null;
  download: string | null;
  total: number;
  versions: Version[];
};
function useResume(admin: boolean) {
  return useQuery<State>({
    queryKey: ["resume", admin],
    queryFn: () => api<State>(admin ? "/admin/resume" : "/resume"),
    refetchInterval: 5000,
    retry: admin ? 1 : false,
  });
}
export function usePublicResume() {
  const q = useResume(false);
  const state = q.data;
  const url = state?.download ? base + state.download : "";
  return {
    url,
    floating:
      url && state?.enabled ? (
        <a
          className={"floatingResume " + state.position}
          href={url}

          download="Kasif.pdf"
          aria-label={state.label}
        >
          <Download size={19} />
          <span>{state.label}</span>
        </a>
      ) : null,
  };
}
export function ResumeAdmin() {
  const client = useQueryClient();
  const q = useResume(true);
  const [busy, wait] = useState(false),
    [message, say] = useState("");
  if (!q.data)
    return q.isPending ? (
      "Loading…"
    ) : (
      <button onClick={() => q.refetch()}>Resume unavailable. Retry</button>
    );
  const s = q.data;
  async function run(fn: () => Promise<unknown>) {
    wait(true);
    say("");
    try {
      await fn();
      say("Changes saved");
    } catch (e) {
      say(e instanceof Error ? e.message : "Unable to save");
    } finally {
      await client.invalidateQueries({ queryKey: ["resume"] });
      wait(false);
    }
  }
  function change(path: string, body: unknown, method: string) {
    return run(() => api("/admin/resume" + path, body, method));
  }
  function activate(id: string | null) {
    void change("/active", { id }, "PUT");
  }
  async function upload(file: File) {
    if (file.size > 10485760 || (await file.slice(0, 5).text()) !== "%PDF-")
      throw Error("Choose a PDF up to 10 MB.");

    const data = new FormData();
    data.append("file", file);
    const response = await fetch(base + "/admin/resume", {
      method: "POST",
      body: data,
      credentials: "include",
    });
    if (!response.ok)
      throw Error(
        response.status === 422
          ? "Choose a valid unencrypted PDF."
          : "Upload failed. Check your session and storage.",
      );
  }
  return (
    <fieldset disabled={busy} className="grid gap-5 min-w-0">
      <div className="panel p-5">
        <h3>{s.active ? "Replace resume" : "Upload resume"}</h3>
        <p>
          Uploading a PDF makes it active immediately. Previous versions stay
          available here.
        </p>
        <label>
          PDF · up to 10 MB
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void run(() => upload(file));
              e.target.value = "";
            }}
          />
        </label>
      </div>
      <form
        className="panel p-5"
        key={JSON.stringify([s.label, s.enabled, s.position])}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const config = {
            label: String(data.get("label")).trim(),
            enabled: data.has("enabled"),
            position: String(data.get("position")),
          };
          if (!config.label) return say("Enter a button label.");
          void change("", config, "PUT");
        }}
      >
        <h3>Floating button</h3>
        <label>
          <input type="checkbox" name="enabled" defaultChecked={s.enabled} />
          Show floating button
        </label>
        <label>
          Button label
          <input name="label" required maxLength={40} defaultValue={s.label} />
        </label>
        <label>
          Position
          <select name="position" defaultValue={s.position}>
            {positions.map((p) => (
              <option key={p} value={p}>
                {p.replace("-", " ")}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary">Save settings</button>
      </form>
      <p role="status">{busy ? "Saving…" : message}</p>
      <h3>Versions · {s.total} total downloads</h3>
      {!s.active && <p>No active resume. Public download links are hidden.</p>}
      {s.versions.map((v) => (
        <div className="panel p-5" key={v.id}>
          <strong>{v.filename}</strong>{" "}
          {s.active === v.id && <small>Active</small>}
          <p>
            {new Date(v.created).toLocaleString()} · {v.downloads} downloads ·{" "}
            {v.pages} {v.pages === 1 ? "page" : "pages"} ·{" "}
            {Math.ceil(v.size / 1024)} KB
          </p>
          <div className="flex flex-wrap gap-4">
            {v.deleting ? (
              <p>Deletion pending. Retry removal.</p>
            ) : (
              <>
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  href={base + "/admin/resume/" + v.id + "/preview"}
                >
                  Preview PDF
                </a>
                {s.active === v.id ? (
                  <button onClick={() => activate(null)}>Unpublish</button>
                ) : (
                  <button onClick={() => activate(v.id)}>Activate</button>
                )}
              </>
            )}
            <button
              onClick={() => {
                if (confirm("Remove this PDF permanently?"))
                  void change("/" + v.id, undefined, "DELETE");
              }}
            >
              {v.deleting ? "Retry removal" : "Remove"}
            </button>
          </div>
        </div>
      ))}
    </fieldset>
  );
}
