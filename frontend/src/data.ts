import { useQuery } from "@tanstack/react-query";
export const templates = {
  Education: {
    title: "",
    organization: "",
    logo: "",
    date: "",
    status: "",
    description: "",
  },
  Experience: {
    title: "",
    organization: "",
    logo: "",
    date: "",
    type: "",
    description: "",
    achievements: "",
    tags: "",
  },
  Projects: {
    title: "",
    description: "",
    tags: "",
    image: "",
    video: "",
    repository: "",
    demo: "",
  },
  Skills: { title: "", tags: "" },
  Certifications: {
    title: "",
    organization: "",
    logo: "",
    date: "",
    status: "",
    verification: "",
    image: "",
  },
  Blog: {
    title: "",
    description: "",
    image: "",
    date: "",
    category: "",
    tags: "",
    markdown: "",
  },
};
export type Kind = keyof typeof templates;
export type Entry = {
  id: string;
  published: boolean;
  kind: Kind;
  fields: Record<string, string>;
};
export const profile = {
  name: "Kasif",
  status: "Open to Opportunities",
  role: "Software Developer · ML Enthusiast · Builder",
  intro:
    "I'm a third-year undergraduate at Delhi Technological University building scalable software systems and intelligent applications to solve real-world problems.",
  photo: "",
  resume: "",
  github: "",
  linkedin: "",
  email: "",
  year: "Third year",
  program: "12-week diploma",
  availability: "Internships & collaborations",
  about:
    "I study at Delhi Technological University, where I’m exploring the intersection of software engineering and machine learning. I’m especially interested in designing reliable backend services and learning how to bring deep learning models into everyday applications.",
};
export const sections = [
  "Home",
  "About",
  "Education",
  "Experience",
  "Projects",
  "Skills",
  "Certifications",
  "GitHub",
  "Blog",
  "Contact",
];
export type Site = {
  revision?: number;
  profile: typeof profile;
  entries: Entry[];
  hidden: string[];
  media: string[];
};
const entries: Entry[] = [];
function add(kind: Kind, fields: Record<string, string>) {
  entries.push({
    kind,
    id: kind + "-" + entries.length,
    published: true,
    fields: { ...templates[kind], ...fields },
  });
}
entries.push(
  ...([
    {
      id: "1",
      kind: "Education",
      published: true,
      fields: {
        title: "B.Tech in Computer Science and Engineering (CSE)",
        organization: "Delhi Technological University (DTU)",
        logo: "/institutions/dtu.png",
        description: "",
        status: "Third Year",
        date: "",
      },
    },
    {
      id: "0",
      kind: "Education",
      published: true,
      fields: {
        title: "Fundamentals of Deep Learning",
        organization: "WorldQuant University (WQU)",
        logo: "/institutions/wqu.png",
        description: "12-Week Diploma Program",
        status: "",
        date: "",
      },
    },
    {
      id: "school-xii",
      kind: "Education",
      published: true,
      fields: {
        title: "Class XII — Science (PCMB)",
        organization: "Kendriya Vidyalaya",
        logo: "/institutions/kv.svg",
        description: "Physics, Chemistry, Mathematics and Biology",
        status: "",
        date: "",
      },
    },
    {
      id: "school-x",
      kind: "Education",
      published: true,
      fields: {
        title: "Class X — Secondary Education",
        organization: "Government Boys Senior Secondary School",
        logo: "",
        description: "",
        status: "",
        date: "",
      },
    },
  ] as Entry[]),
);
add("Projects", {
  title: "Talk With Friend",
  description: "A chat application for keeping in touch with friends.",
  tags: "Next.js,Node.js,MongoDB",
});
add("Projects", {
  title: "Sapnon ka Kona",
  description:
    "A web application with a TypeScript frontend and a dedicated API.",
  tags: "TypeScript,Node.js",
});
Object.entries({
  "Programming languages": "C++,TypeScript,JavaScript,Python",
  "Frontend development": "React,Next.js,Tailwind CSS",
  "Backend development": "Node.js,Express",
  Databases: "MongoDB,PostgreSQL",
  "Machine learning & AI": "Python,NumPy,Pandas",
  "Cloud & DevOps": "Docker,GitHub Actions",
  "Developer tools": "Git,GitHub,VS Code",
}).forEach(([title, tags]) => add("Skills", { title, tags }));
export const base = import.meta.env.VITE_API_BASE_URL || "/api";
export async function api<T>(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
): Promise<T> {
  const r = await fetch(base + path, {
    credentials: "include",
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error("Request failed (" + r.status + ")");
  return r.status === 204 ? (undefined as T) : await r.json();
}
export const useSite = (admin = false) =>
  useQuery<Site>({
    queryKey: ["site", admin],
    refetchInterval: admin ? false : 10000,
    queryFn: async () => {
      const fallback = { profile, entries, media: [], hidden: [] };
      return (
        (await api<Site | null>(admin ? "/admin/site" : "/site")) ?? fallback
      );
    },
  });
export const save = (s: Site) =>
  api<{ revision: number }>("/admin/site", s, "PUT");
export function upload(
  file: File,
  progress: (n: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", base + "/admin/media");
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => progress((e.loaded / e.total) * 100);
    xhr.onerror = reject;
    xhr.onload = () =>
      xhr.status < 300 && xhr.response?.url
        ? resolve(xhr.response.url)
        : reject(
            new Error(
              xhr.status === 401
                ? "Session expired. Sign in again."
                : xhr.status >= 500
                  ? "Upload failed. Check Cloudinary configuration and try again."
                  : "Upload failed. Check the file type and size.",
            ),
          );
    const data = new FormData();
    data.append("file", file);
    xhr.send(data);
  });
}
