import {
  SiCplusplus,
  SiReact,
  SiTypescript,
  SiJavascript,
  SiPython,
  SiNextdotjs,
  SiTailwindcss,
  SiNodedotjs,
  SiExpress,
  SiMongodb,
  SiPostgresql,
  SiNumpy,
  SiPandas,
  SiDocker,
  SiGithubactions,
  SiGit,
  SiGithub,
} from "@icons-pack/react-simple-icons";
import { CodeXml, School } from "lucide-react";
function SkillIcon({ name }: { name: string }) {
  const icons: Record<string, typeof SiReact> = {
    React: SiReact,
    TypeScript: SiTypescript,
    JavaScript: SiJavascript,
    Python: SiPython,
    "C++": SiCplusplus,
    "Next.js": SiNextdotjs,
    "Tailwind CSS": SiTailwindcss,
    "Node.js": SiNodedotjs,
    Express: SiExpress,
    MongoDB: SiMongodb,
    PostgreSQL: SiPostgresql,
    NumPy: SiNumpy,
    Pandas: SiPandas,
    Docker: SiDocker,
    "GitHub Actions": SiGithubactions,
    Git: SiGit,
    GitHub: SiGithub,
  };
  const Icon = icons[name] || CodeXml;
  return <Icon size={18} />;
}
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Github,
  ExternalLink,
  MessagesSquare,
  Layers,
  X,
  Send,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { api, type Entry } from "./data";
export function Modal({
  close,
  children,
}: {
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onClose={close}>
      <button className="float-right" aria-label="Close" onClick={close}>
        <X />
      </button>
      {children}
    </dialog>
  );
}
function Media({ f }: { f: Entry["fields"] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, set] = useState(false),
    [bad, fail] = useState(false);
  const title = f.title.trim().toLowerCase();
  const autoplay = title === "talk with friend" || title === "sapnon ka kona";
  const speed = title === "sapnon ka kona" ? 2 : 1.5;
  const yt = f.video?.match(
    /(?:youtu\.be\/|youtube.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/,
  )?.[1];
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        set(true);
        const video = ref.current?.querySelector("video");
        if (autoplay && video) void video.play().catch(() => {});
      } else {
        ref.current?.querySelector("video")?.pause();
        ref.current
          ?.querySelector("iframe")
          ?.contentWindow?.postMessage(
            JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
            "https://www.youtube.com",
          );
      }
    });
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [autoplay]);
  const Icon = f.title.startsWith("Talk") ? MessagesSquare : Layers;
  return (
    <div ref={ref} className="media">
      {ready && f.video && !bad ? (
        yt ? (
          <iframe
            title={f.title}
            allowFullScreen
            src={"https://www.youtube.com/embed/" + yt + "?enablejsapi=1"}
          />
        ) : (
          <video
            tabIndex={0}
            onKeyUp={(e) => {
              if (e.key === " ") e.preventDefault();
            }}
            aria-label={f.title}
            onError={() => fail(true)}
            src={f.video}
            autoPlay={autoplay}
            muted={autoplay}
            loop={autoplay}
            controls={!autoplay}
            onLoadedMetadata={(e) => {
              if (autoplay) {
                e.currentTarget.defaultPlaybackRate = speed;
                e.currentTarget.playbackRate = speed;
              }
            }}
            playsInline
            poster={f.image}
            preload="metadata"
            onKeyDownCapture={(e) => {
              const v = e.currentTarget;
              if ([" ", "m", "f"].includes(e.key.toLowerCase()))
                e.stopPropagation();
              switch (e.key.toLowerCase()) {
                case " ":
                  e.preventDefault();
                  if (v.paused) void v.play().catch(() => {});
                  else v.pause();
                  break;
                case "m":
                  e.preventDefault();
                  v.muted = !v.muted;
                  break;
                case "f":
                  e.preventDefault();
                  if (document.fullscreenElement)
                    void document.exitFullscreen();
                  else void v.requestFullscreen().catch(() => {});
              }
            }}
          />
        )
      ) : f.image ? (
        <img loading="lazy" src={f.image} alt={f.title} />
      ) : (
        <Icon size={76} strokeWidth={1.3} />
      )}
    </div>
  );
}
function EducationCard({ fields: f }: { fields: Entry["fields"] }) {
  const [broken, setBroken] = useState("");
  return (
    <article className="panel education-card">
      <span className="school-logo">
        {f.logo && broken !== f.logo ? (
          <img
            loading="lazy"
            src={f.logo}
            alt=""
            onError={() => setBroken(f.logo)}
          />
        ) : (
          <School size={26} />
        )}
      </span>
      <div>
        <h3>{f.organization}</h3>
        <strong>{f.title}</strong>
        {f.description && <p>{f.description}</p>}
      </div>
      {(f.status || f.date) && (
        <small>{[f.status, f.date].filter(Boolean).join(" · ")}</small>
      )}
    </article>
  );
}
export function Card({ item }: { item: Entry }) {
  const { fields: f, kind, id } = item;
  const [preview, set] = useState(false);
  if (kind === "Education") return <EducationCard fields={f} />;
  return (
    <article className="panel overflow-hidden">
      {kind === "Projects" ? (
        <Media key={f.video} f={f} />
      ) : kind === "Blog" && f.image ? (
        <img loading="lazy" src={f.image} alt="" />
      ) : null}
      <div className="p-6 grid gap-3">
        {f.organization && (
          <strong className="flex items-center gap-3">
            {f.logo ? (
              <img width="44" alt="" loading="lazy" src={f.logo} />
            ) : (
              <span className="tile">
                {f.organization
                  .split(" ")
                  .map((x) => x[0])
                  .join("")}
              </span>
            )}
            {f.organization}
          </strong>
        )}
        {(f.date || f.status || f.category) && (
          <small>
            {[
              f.date,
              f.status,
              f.category,
              f.markdown &&
                Math.ceil(f.markdown.split(/\s+/).length / 200) + " min read",
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        )}
        <h3>{f.title}</h3>
        {[f.type, f.description, f.achievements].map(
          (x, i) => x && <p key={i}>{x}</p>,
        )}
        {f.tags && (
          <div className="flex flex-wrap gap-2">
            {f.tags.split(",").map((t) => (
              <span className="tag" key={t}>
                {kind === "Skills" && <SkillIcon name={t.trim()} />}
                {t.trim()}
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-3 flex-wrap">
          {f.repository && (
            <a className="btn" href={f.repository}>
              <Github />
              GitHub Source Code
            </a>
          )}
          {f.demo && (
            <a className="btn primary" href={f.demo}>
              Live Demo
              <ExternalLink />
            </a>
          )}
          {f.verification && <a href={f.verification}>Verify credential ↗</a>}
          {kind === "Certifications" && f.image && (
            <button onClick={() => set(true)}>Preview certificate</button>
          )}
          {preview && (
            <Modal close={() => set(false)}>
              {/\.pdf(?:$|[?#])/i.test(f.image) ? (
                <a
                  className="btn"
                  href={f.image}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open certificate PDF
                </a>
              ) : (
                <img src={f.image} alt={f.title} />
              )}
            </Modal>
          )}
          {kind === "Blog" && <a href={"/blog/" + id}>Read article →</a>}
        </div>
      </div>
    </article>
  );
}
const required = z.string().trim().min(1, "Required");
const schema = z.object({
  Name: required.max(100),
  Email: z.string().trim().email().max(254),
  Company: z.string().trim().max(120),
  Subject: required.max(160),
  Message: required.max(5000),
});
export function Contact() {
  const [msg, set] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });
  return (
    <form
      className="panel p-6 grid gap-4"
      noValidate
      onSubmit={handleSubmit(async (values) => {
        try {
          set("");
          const form = document.getElementById(
            "contact-website",
          ) as HTMLInputElement;
          const result = await api<{ saved: boolean }>("/contact", {
            ...values,
            Website: form.value,
          });
          if (!result.saved) throw Error("Save failed");
          reset();
          set("Message sent. Thanks for getting in touch!");
        } catch (error) {
          const reason = error instanceof Error ? error.message : "";
          set(
            reason.includes("(429)")
              ? "Too many submissions. Please try again in 10 minutes."
              : reason.includes("(422)")
                ? "Check your details and include no more than five links."
                : "Could not send. Please try again.",
          );
        }
      })}
    >
      <input
        id="contact-website"
        name="Website"
        aria-hidden="true"
        tabIndex={-1}
        autoComplete="off"
        style={{ display: "none" }}
      />
      {(Object.keys(schema.shape) as (keyof typeof schema.shape)[]).map((k) => (
        <label key={k}>
          {k}
          {k === "Company" ? " (optional)" : ""}
          {k === "Message" ? (
            <textarea {...register(k)} />
          ) : (
            <input {...register(k)} type={k === "Email" ? "email" : "text"} />
          )}
          {errors[k]?.message}
        </label>
      ))}
      <button className="btn primary" disabled={isSubmitting}>
        {isSubmitting ? "Sending…" : "Send Message"}
        <Send />
      </button>
      <p role="status">{msg}</p>
    </form>
  );
}
export function Activity({ url }: { url: string }) {
  const user = new URL(url).pathname.split("/")[1];
  const q = useQuery({
    queryKey: ["github", user],
    queryFn: async () => {
      const r = await fetch(
        "https://api.github.com/users/" +
          user +
          "/repos?sort=updated&per_page=100",
      );
      if (!r.ok) throw Error();
      return (await r.json()) as {
        name: string;
        html_url: string;
        stargazers_count: number;
      }[];
    },
  });
  return (
    <div>
      <a href={url}>View GitHub profile ↗</a>
      <img
        loading="lazy"
        alt="GitHub contribution calendar"
        onError={(e) => (e.currentTarget.hidden = true)}
        src={"https://ghchart.rshah.org/2563eb/" + user}
      />
      {q.isPending ? (
        <div className="media animate-pulse" />
      ) : q.isError ? (
        "Repositories temporarily unavailable"
      ) : (
        [
          [
            "Featured",
            [...q.data].sort((a, b) => b.stargazers_count - a.stargazers_count),
          ],
          ["Recently updated", q.data],
        ].map(([title, list]) => (
          <div key={String(title)}>
            <h3>{String(title)}</h3>
            {(list as typeof q.data).slice(0, 3).map((r) => (
              <a className="mr-5" key={r.name} href={r.html_url}>
                {r.name} ★ {r.stargazers_count}
              </a>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
