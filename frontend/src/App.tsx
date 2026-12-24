import { usePublicResume } from "./Resume";
import "./resume.css";
import { useEffect, useState, lazy, Suspense, useRef } from "react";

import {
  Menu,
  Moon,
  Sun,
  X,
  ArrowRight,
  ArrowUp,
  Download,
  Github,
  Linkedin,
  Mail,
  Copy,
  GraduationCap,
  FolderCode,
  BookOpen,
  BriefcaseBusiness,
  CodeXml,
  BrainCircuit,
  Database,
  Command,
} from "lucide-react";
import { previewSite, sections, templates, useSite, type Site } from "./data";
import Stack from "./Stack";
import { Modal, Card, Activity } from "./Content";
const Contact = lazy(() => import("./Contact"));
function Skeleton() {
  return (
    <div
      className="panel animate-pulse h-32"
      role="status"
      aria-label="Loading section"
    />
  );
}
function ContactPanel() {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          show(true);
          observer.disconnect();
        }
      },
      { rootMargin: "500px" },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref}>
      <Suspense fallback={<Skeleton />}>
        {visible ? <Contact /> : <Skeleton />}
      </Suspense>
    </div>
  );
}
export function Brand() {
  return (
    <a className="brand" href="/">
      <img src="/mark.svg" alt="" />
      ksf<span>.dev</span>
    </a>
  );
}
export function Missing() {
  return (
    <main className="wrap py-24">
      <Brand />
      <h1>404</h1>
      <h2>Page not found</h2>
      <a className="btn primary" href="/">
        Return home
      </a>
    </main>
  );
}
export default function App() {
  const q = useSite();
  return <Portfolio site={q.data ?? previewSite} pending={q.isLoading} />;
}
function Portfolio({ site, pending }: { site: Site; pending: boolean }) {
  const resume = usePublicResume();
  const [failedPhoto, setFailedPhoto] = useState("");
  const p = { ...site.profile, resume: resume.url };
  const items = (name: string) =>
    site.entries.filter((e) => e.published && e.kind === name);
  const names = sections.filter(
    (n) =>
      !site.hidden.includes(n) &&
      (n === "GitHub" ? p.github : n in templates ? items(n).length : true),
  );
  const [active, set] = useState("Home"),
    [menu, toggle] = useState(false),
    [palette, open] = useState(false),
    [term, search] = useState(""),
    [toast, notify] = useState(""),
    [dark, theme] = useState(localStorage.theme === "dark");
  const progress = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open((v) => !v);
        search("");
      }
      if (e.key === "Escape") toggle(false);
    }
    function scroll() {
      if (progress.current)
        progress.current.style.transform = `scaleX(${scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)})`;
      const nodes = Array.from(document.querySelectorAll("main section"));
      set(
        (innerHeight + scrollY >= document.documentElement.scrollHeight - 3
          ? nodes.at(-1)
          : nodes.filter((n) => n.getBoundingClientRect().top < 160).at(-1)
        )?.id || "Home",
      );
    }
    if (location.hash)
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    scroll();
    const resize = new ResizeObserver(scroll);
    resize.observe(document.body);
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            reveal.unobserve(entry.target);
            if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
              entry.target.animate(
                [
                  { opacity: 0, transform: "translateY(10px)" },
                  { opacity: 1, transform: "none" },
                ],
                { duration: 400, easing: "cubic-bezier(.22,1,.36,1)" },
              );
          }
      },
      { rootMargin: "80px" },
    );
    document.querySelectorAll("main section").forEach((section) => {
      if (section.getBoundingClientRect().top > innerHeight)
        reveal.observe(section);
    });
    window.addEventListener("scroll", scroll);
    window.addEventListener("keydown", key);
    return () => {
      resize.disconnect();
      reveal.disconnect();
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("keydown", key);
    };
  }, [pending]);
  function change() {
    localStorage.theme = dark ? "light" : "dark";
    document.documentElement.classList.toggle("dark", !dark);
    theme(!dark);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(p.email);
      notify("Email copied");
    } catch {
      notify(p.email);
    }
    setTimeout(() => notify(""), 2400);
  }
  const socials = (
    <div className="flex items-center gap-2">
      {p.github && (
        <a aria-label="GitHub" href={p.github}>
          <Github />
        </a>
      )}
      {p.linkedin && (
        <a aria-label="LinkedIn" href={p.linkedin}>
          <Linkedin />
        </a>
      )}
      {p.email && (
        <>
          <a aria-label="Email" href={"mailto:" + p.email}>
            <Mail />
          </a>
          <button aria-label="Copy email" onClick={copy}>
            <Copy />
          </button>
        </>
      )}
    </div>
  );
  const links = names.map((n) => (
    <a
      key={n}
      className={active === n ? "active" : ""}
      onClick={() => toggle(false)}
      href={"#" + n}
    >
      {n}
    </a>
  ));
  const actions: [string, () => void][] = names.map((n) => [
    n,
    () => (location.hash = n),
  ]);
  actions.push(["Toggle theme", change]);
  if (p.email) actions.push(["Copy email", copy]);
  for (const [label, url] of Object.entries({
    GitHub: p.github,
    LinkedIn: p.linkedin,
    "Download resume": p.resume,
  }))
    if (url)
      actions.push([
        label,
        () => {
          const a = document.createElement("a");
          a.href = url;
          if (url === p.resume) {
            a.download = "Kasif.pdf";
          }
          a.click();
        },
      ]);
  const results = actions.filter(([n]) =>
    n.toLowerCase().includes(term.toLowerCase()),
  );
  const run = (fn: () => void) => {
    open(false);
    toggle(false);
    fn();
  };
  const highlights = [
    p.year,
    items("Projects").length + " projects",
    p.program,
    p.availability,
  ];
  return (
    <>
      {resume.floating}
      <header>
        <div className="progress" ref={progress} />
        <div className="wrap flex items-center justify-between gap-2">
          <Brand />
          <nav className={menu ? "shown" : ""}>{links}</nav>
          <div className="flex items-center gap-1">
            <button
              className="key"
              aria-label="Command palette"
              onClick={() => {
                search("");
                open(true);
              }}
            >
              <Command size={14} />K
            </button>
            <button aria-label="Toggle theme" onClick={change}>
              {dark ? <Sun /> : <Moon />}
            </button>
            {p.resume && (
              <a
                className="btn primary resume"
                download="Kasif.pdf"

                href={p.resume}
              >
                Resume <Download />
              </a>
            )}
            <button
              className="hamb"
              aria-label="Menu"
              aria-expanded={menu}
              onClick={() => toggle(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {palette && (
        <Modal close={() => open(false)}>
          <h3>Quick commands</h3>
          <input
            aria-label="Search commands"
            autoFocus
            placeholder="Search commands…"
            value={term}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results.length) run(results[0][1]);
            }}
          />
          {results.map(([n, fn], i) => (
            <button className="w-full" key={i} onClick={() => run(fn)}>
              {n}
            </button>
          ))}
          {!results.length && "No matches"}
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <main className="wrap">
        <section id="Home">
          <div className="hero">
            <div>
              <small className="status">
                <i />
                {p.status}
              </small>
              <h1>
                Hi, I’m <span>{p.name}.</span>
              </h1>
              <h3>
                {p.role.split(" · ").map((s, i) => (
                  <span key={i}>
                    {!!i && <b> · </b>}
                    {s}
                  </span>
                ))}
              </h3>
              <p>{p.intro}</p>
              <div className="flex flex-wrap items-center gap-3">
                {names.includes("Projects") && (
                  <a className="btn primary" href="#Projects">
                    View Projects <ArrowRight />
                  </a>
                )}
                {p.resume ? (
                  <a
                    className="btn"

                    href={p.resume}
                    download="Kasif.pdf"
                  >
                    <Download />
                    Download Resume
                  </a>
                ) : (
                  names.includes("Contact") && (
                    <a className="btn" href="#Contact">
                      <Mail />
                      Get in Touch
                    </a>
                  )
                )}
              </div>
              {socials}
            </div>
            <div className="art">
              {p.photo &&
              p.photo !== failedPhoto &&
              /^(?:https:\/\/|\/[a-z0-9])/i.test(p.photo) ? (
                <img
                  className="portrait"
                  fetchPriority="high"
                  onError={() => setFailedPhoto(p.photo)}
                  src={p.photo}
                  alt={p.name}
                />
              ) : (
                <Stack />
              )}
              <small>
                <CodeXml />
                Software Development
              </small>
              <small>
                <BrainCircuit />
                Artificial Intelligence
              </small>
            </div>
          </div>
          <div className="strip panel">
            {[GraduationCap, FolderCode, BookOpen, BriefcaseBusiness].map(
              (Icon, i) => (
                <div key={i}>
                  <span className="tile">
                    <Icon />
                  </span>
                  <div>
                    <strong>{highlights[i]}</strong>
                    <p>
                      {
                        [
                          "Delhi Technological University",
                          "Published work",
                          "WorldQuant University",
                          "Available for",
                        ][i]
                      }
                    </p>
                  </div>
                </div>
              ),
            )}
          </div>
        </section>
        {names.slice(1).map((n, i) => (
          <section key={n} id={n}>
            <small>
              {String(i + 1).padStart(2, "0")} / {n.toUpperCase()}
            </small>
            <h2>
              {(
                {
                  About: "About me",
                  Projects: "Featured projects",
                  Skills: "Technical toolkit",
                  Contact: "Let’s build something meaningful.",
                  GitHub: "GitHub activity",
                } as Record<string, string>
              )[n] || n}
            </h2>
            {n === "About" ? (
              <div className="columns">
                <p>{p.about}</p>
                <div>
                  {[CodeXml, Database, BrainCircuit].map((Icon, j) => (
                    <div key={j} className="pillar">
                      <Icon />
                      {
                        [
                          "Software engineering",
                          "Backend development",
                          "Machine learning & AI",
                        ][j]
                      }
                    </div>
                  ))}
                </div>
              </div>
            ) : n === "Contact" ? (
              <div className="columns">
                <div>
                  <p>{p.email || p.status}</p>
                  {socials}
                </div>
                <ContactPanel />
              </div>
            ) : pending && n in templates ? (
              <Skeleton />
            ) : n === "GitHub" ? (
              <Activity url={p.github} />
            ) : (
              <div
                className={
                  ["Education", "Experience"].includes(n)
                    ? "timeline"
                    : "columns"
                }
              >
                {items(n).map((e) => (
                  <Card item={e} key={e.id} />
                ))}
              </div>
            )}
          </section>
        ))}
      </main>
      <footer className="wrap flex flex-wrap justify-between items-center gap-4">
        <Brand />© {new Date().getFullYear()} {p.name}
        {links}
        {socials}
        <a aria-label="Back to top" href="#Home">
          <ArrowUp />
        </a>
      </footer>
    </>
  );
}
