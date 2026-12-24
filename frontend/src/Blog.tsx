import Markdown from "react-markdown";
import highlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";
import { useParams } from "react-router-dom";
import { useState } from "react";
import { useSite } from "./data";
import { Brand, Missing } from "./App";
function Code({ children }: { children?: React.ReactNode }) {
  const [label, set] = useState("Copy code");
  return (
    <pre>
      <button
        onClick={async (e) => {
          try {
            await navigator.clipboard.writeText(
              e.currentTarget.nextElementSibling?.textContent || "",
            );
            set("Copied");
          } catch {
            set("Copy failed");
          }
        }}
      >
        {label}
      </button>
      {children}
    </pre>
  );
}
export default function Blog() {
  const { id } = useParams(),
    q = useSite();
  const f = q.data?.entries.find(
    (e) => e.kind === "Blog" && e.published && e.id === id,
  )?.fields;
  return q.isLoading ? (
    <main
      className="wrap panel animate-pulse h-32"
      aria-label="Loading article"
    />
  ) : !q.data ? (
    <main className="wrap py-12">
      <Brand />
      <button onClick={() => q.refetch()}>Article unavailable. Retry</button>
    </main>
  ) : !f || q.data?.hidden.includes("Blog") ? (
    <Missing />
  ) : (
    <main className="wrap py-12">
      <Brand />
      <h2>{f.title}</h2>
      <Markdown rehypePlugins={[highlight]} components={{ pre: Code }}>
        {f.markdown}
      </Markdown>
    </main>
  );
}
