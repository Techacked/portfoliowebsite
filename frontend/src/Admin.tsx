import Inbox from "./Inbox";
import { ResumeAdmin } from "./Resume";
import { useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  save,
  sections,
  templates,
  upload,
  useSite,
  type Entry,
  type Kind,
  type Site,
} from "./data";
import { Modal } from "./Content";
import { Brand } from "./App";
function Crop({
  file,
  done,
  cancel,
}: {
  file: string;
  done: (f: File) => void;
  cancel: () => void;
}) {
  const [crop, set] = useState({ x: 0, y: 0 }),
    [zoom, scale] = useState(1),
    [area, select] = useState<Area>();
  async function apply() {
    if (!area) return;
    const img = new Image();
    img.src = file;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 960;
    c.height = 1080;
    c.getContext("2d")!.drawImage(
      img,
      area.x,
      area.y,
      area.width,
      area.height,
      0,
      0,
      960,
      1080,
    );
    c.toBlob(
      (blob) =>
        blob && done(new File([blob], "portrait.jpg", { type: "image/jpeg" })),
      "image/jpeg",
      0.92,
    );
  }
  return (
    <Modal close={cancel}>
      <h3>Crop portrait</h3>
      <div className="relative h-80">
        <Cropper
          image={file}
          crop={crop}
          zoom={zoom}
          aspect={8 / 9}
          onCropChange={set}
          onZoomChange={scale}
          onCropComplete={(_, a) => select(a)}
        />
      </div>
      <input
        aria-label="Zoom"
        type="range"
        min={1}
        max={3}
        step={0.01}
        value={zoom}
        onChange={(e) => scale(+e.target.value)}
      />
      <button onClick={apply}>Use portrait</button>
    </Modal>
  );
}
export default function Admin() {
  const client = useQueryClient();
  const session = useQuery({
    queryKey: ["session"],
    queryFn: () => api<{ admin: boolean }>("/session").then((s) => s.admin),
    retry: false,
  });
  const [error, set] = useState(""),
    [busy, wait] = useState(false);
  async function auth(body?: FormData) {
    wait(true);
    set("");
    try {
      await api(
        body ? "/login" : "/logout",
        body ? Object.fromEntries(body) : {},
      );
      client.clear();
      await session.refetch();
    } catch {
      set("Session request failed. Check your credentials and connection.");
    } finally {
      wait(false);
    }
  }
  return (
    <main className="wrap py-8">
      <Brand /> / Admin <p role="alert">{error}</p>
      {session.isPending ? (
        "Checking session…"
      ) : session.data ? (
        <>
          <button onClick={() => auth()}>Log out</button>
          <Editor />
        </>
      ) : (
        <form
          className="panel max-w-md mx-auto p-8 my-16"
          onSubmit={(e) => {
            e.preventDefault();
            auth(new FormData(e.currentTarget));
          }}
        >
          <h2>Admin login</h2>
          {
            <>
              <label>
                Email
                <input name="email" type="email" required />
              </label>
              <label>
                Password
                <input name="password" type="password" required />
              </label>
            </>
          }
          <button disabled={busy} className="btn primary">
            Sign in
          </button>
        </form>
      )}
    </main>
  );
}
function Records({ tab }: { tab: string }) {
  const [term, set] = useState("");
  const q = useQuery({
    queryKey: [tab],
    queryFn: () => api<Record<string, string>[]>("/admin/" + tab.toLowerCase()),
  });
  const rows = q.data?.filter((r) =>
    JSON.stringify(r).toLowerCase().includes(term.toLowerCase()),
  );
  return (
    <>
      <input
        aria-label="Search"
        placeholder="Search"
        value={term}
        onChange={(e) => set(e.target.value)}
      />
      {q.isPending
        ? "Loading…"
        : q.isError
          ? "Data unavailable"
          : rows?.length
            ? rows.map((row, i) => (
                <dl className="panel p-5" key={i}>
                  {Object.entries(row).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              ))
            : "No records available."}
    </>
  );
}
function Editor() {
  const q = useSite(true);
  return q.data ? (
    <Workspace initial={q.data} />
  ) : q.isError ? (
    "Unable to load editor"
  ) : (
    "Loading…"
  );
}
function Workspace({ initial }: { initial: Site }) {
  const [s, set] = useState(initial),
    [tab, go] = useState("Overview"),
    [edit, select] = useState<Entry>(),
    [term, search] = useState(""),
    [filter, show] = useState("All"),
    [msg, say] = useState(""),
    [busy, wait] = useState(false),
    [photo, crop] = useState(""),
    [progress, track] = useState(0);
  const client = useQueryClient();
  const kind = tab as Kind;
  const list = s.entries.filter((e) => e.kind === kind);
  async function commit(next: Site) {
    wait(true);
    try {
      const { revision } = await save(next);
      set({ ...next, revision });
      select(undefined);
      say("Saved");
      await client.invalidateQueries({ queryKey: ["site"] });
    } catch (err) {
      say(
        String(err).includes("(409)")
          ? "Content changed in another tab. Reload before saving."
          : String(err).includes("(422)")
            ? "Check required fields and HTTPS links."
            : "Save failed. Check session or storage.",
      );
    } finally {
      wait(false);
    }
  }
  function move(e: Entry, d: number) {
    const entries = [...s.entries],
      i = entries.indexOf(e),
      j = entries.indexOf(list[list.indexOf(e) + d]);
    if (j < 0) return;
    [entries[i], entries[j]] = [entries[j], entries[i]];
    commit({ ...s, entries });
  }
  function change(key: string, value: string, site = s) {
    if (edit) {
      select({ ...edit, fields: { ...edit.fields, [key]: value } });
      set(site);
    } else set({ ...site, profile: { ...site.profile, [key]: value } });
  }
  async function send(file: File, key: string) {
    wait(true);
    track(0);
    try {
      if (key === "logo" && edit?.kind === "Education") {
        if (file.size > 5242880) throw Error("Choose a logo under 5 MB.");
        const image = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 160 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas
          .getContext("2d")!
          .drawImage(image, 0, 0, canvas.width, canvas.height);
        image.close();
        change(key, canvas.toDataURL("image/png"));
        say("Logo ready. Click Save to publish.");
        return;
      }
      const url = await upload(file, track);
      const next = { ...s, media: [url, ...s.media] };
      if (key) {
        change(key, url, next);
        say("Upload complete. Click Save to publish.");
      } else await commit(next);
    } catch (error) {
      say(
        error instanceof Error
          ? error.message
          : "Upload failed. Check your connection.",
      );
    } finally {
      wait(false);
      track(0);
    }
  }
  function fileInput(key: string) {
    return (
      <input
        aria-label={"Upload " + key}
        type="file"
        accept={
          key === "resume" ||
          (key === "image" && edit?.kind === "Certifications")
            ? key === "image"
              ? "image/*,application/pdf"
              : "application/pdf"
            : key === "video"
              ? "video/mp4,video/webm"
              : key
                ? "image/*"
                : "image/*,video/*,application/pdf"
        }
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          if (key === "photo") crop(URL.createObjectURL(f));
          else void send(f, key);
        }}
      />
    );
  }
  function fields(values: Record<string, string>) {
    return Object.entries(values).map(([k, v]) => (
      <div key={k}>
        <label>
          {k === "photo" ? "Photo URL or site path" : k}
          {[
            "intro",
            "about",
            "markdown",
            "description",
            "achievements",
          ].includes(k) ? (
            <textarea value={v} onChange={(e) => change(k, e.target.value)} />
          ) : (
            <input
              required={["title", "name"].includes(k)}
              type={k === "email" ? "email" : "text"}
              pattern={
                k === "photo"
                  ? "(?:https://.+|/[a-zA-Z0-9].*)"
                  : [
                        "github",
                        "linkedin",
                        "verification",
                        "demo",
                        "repository",
                      ].includes(k)
                    ? "https://.+"
                    : undefined
              }
              value={k === "logo" && v.startsWith("data:") ? "" : v}
              placeholder={
                k === "logo" ? "Paste an image URL or upload below" : undefined
              }
              onChange={(e) => change(k, e.target.value)}
            />
          )}
        </label>
        {k === "photo" &&
          v &&
          (/^(?:https:\/\/|\/[a-z0-9])/i.test(v) ? (
            <img className="w-28 rounded-lg" src={v} alt="Profile preview" />
          ) : (
            <p role="alert">
              Enter an HTTPS image URL, a site path or upload a photo. A name
              alone won't display.
            </p>
          ))}
        {k === "logo" && v && (
          <div className="flex items-center gap-4">
            <img src={v} width="54" height="54" alt="Logo preview" />
            <button type="button" onClick={() => change(k, "")}>
              Remove logo
            </button>
          </div>
        )}
        {["photo", "resume", "video", "image", "logo"].includes(k) &&
          fileInput(k)}
      </div>
    ));
  }
  const tabs = [
    "Overview",
    "Profile",
    ...Object.keys(templates),
    "Resume",
    "Inbox",
    "Media",
    "Analytics",
    "Settings",
  ];
  return (
    <div className="admin">
      <aside>
        {tabs.map((t) => (
          <button
            disabled={busy}
            key={t}
            className={t === tab ? "active" : ""}
            onClick={() => {
              go(t);
              select(undefined);
              search("");
              show("All");
              say("");
            }}
          >
            {t}
          </button>
        ))}
      </aside>
      <div>
        <h2>{tab}</h2>
        <p role="status">
          {busy ? "Saving… " + Math.round(progress) + "%" : msg}
        </p>
        <fieldset disabled={busy}>
          {tab === "Resume" ? (
            <ResumeAdmin />
          ) : tab === "Overview" ? (
            <div className="columns">
              {Object.keys(templates).map((k) => (
                <button className="panel p-6" key={k} onClick={() => go(k)}>
                  {k} ·{" "}
                  {s.entries.filter((e) => e.kind === k && e.published).length}{" "}
                  published
                </button>
              ))}
            </div>
          ) : tab === "Inbox" ? (
            <Inbox />
          ) : tab === "Analytics" ? (
            <Records tab={tab} />
          ) : tab === "Media" ? (
            <>
              {fileInput("")}
              {!s.media.length && "No media yet"}
              {s.media.map((url, i) => (
                <div key={i}>
                  <a href={url} download>
                    Download file {i + 1}
                  </a>
                  <button
                    onClick={() =>
                      navigator.clipboard.writeText(url).then(
                        () => say("Copied"),
                        () => say("Copy failed"),
                      )
                    }
                  >
                    Copy URL
                  </button>
                  <button
                    onClick={() =>
                      confirm("Remove from library?") &&
                      commit({ ...s, media: s.media.filter((_, j) => j !== i) })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </>
          ) : tab in templates && !edit ? (
            <>
              <button
                className="btn primary"
                onClick={() =>
                  select({
                    id: crypto.randomUUID(),
                    kind,
                    published: false,
                    fields: { ...templates[kind] },
                  })
                }
              >
                Add entry
              </button>
              <input
                placeholder="Search titles"
                aria-label="Search titles"
                value={term}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Visibility"
                value={filter}
                onChange={(e) => show(e.target.value)}
              >
                <option>All</option>
                <option>Published</option>
                <option>Draft</option>
              </select>
              {!list.length && "No entries yet."}
              <table className="w-full">
                <tbody>
                  {list
                    .filter(
                      (e) =>
                        e.fields.title
                          .toLowerCase()
                          .includes(term.toLowerCase()) &&
                        (filter === "All" ||
                          e.published === (filter === "Published")),
                    )
                    .map((e) => (
                      <tr key={e.id}>
                        <td>
                          {e.fields.title}
                          <br />
                          {e.published ? "Published" : "Draft"}
                        </td>
                        <td>
                          <button onClick={() => select(e)}>Edit</button>
                          <button
                            aria-label="Move up"
                            onClick={() => move(e, -1)}
                          >
                            ↑
                          </button>
                          <button
                            aria-label="Move down"
                            onClick={() => move(e, 1)}
                          >
                            ↓
                          </button>
                          <button
                            onClick={() =>
                              confirm("Delete entry?") &&
                              commit({
                                ...s,
                                entries: s.entries.filter((x) => x !== e),
                              })
                            }
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commit(
                  edit
                    ? {
                        ...s,
                        entries: s.entries.some((x) => x.id === edit.id)
                          ? s.entries.map((x) => (x.id === edit.id ? edit : x))
                          : [...s.entries, edit],
                      }
                    : s,
                );
              }}
            >
              {edit ? (
                <>
                  {fields(edit.fields)}
                  <label>
                    <input
                      type="checkbox"
                      checked={edit.published}
                      onChange={() =>
                        select({ ...edit, published: !edit.published })
                      }
                    />
                    Published
                  </label>
                  <button type="button" onClick={() => select(undefined)}>
                    Cancel
                  </button>
                </>
              ) : tab === "Settings" ? (
                sections.slice(1).map((n) => (
                  <label className="block" key={n}>
                    <input
                      type="checkbox"
                      checked={!s.hidden.includes(n)}
                      onChange={(e) =>
                        set({
                          ...s,
                          hidden: e.target.checked
                            ? s.hidden.filter((x) => x !== n)
                            : [...s.hidden, n],
                        })
                      }
                    />
                    {n}
                  </label>
                ))
              ) : (
                fields(
                  Object.fromEntries(
                    Object.entries(s.profile).filter(([k]) => k !== "resume"),
                  ),
                )
              )}
              <button className="btn primary">Save</button>
            </form>
          )}
        </fieldset>
        {photo && (
          <Crop
            file={photo}
            cancel={() => {
              URL.revokeObjectURL(photo);
              crop("");
            }}
            done={(f) => {
              URL.revokeObjectURL(photo);
              crop("");
              send(f, "photo");
            }}
          />
        )}
      </div>
    </div>
  );
}
