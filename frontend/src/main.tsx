import { Component, lazy, Suspense, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import App, { Missing } from "./App";
import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "./style.css";
import "./education.css";
const Admin = lazy(() => import("./Admin")),
  Blog = lazy(() => import("./Blog"));
class Boundary extends Component<{ children: ReactNode }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <a href="/">Something went wrong. Reload ksf.dev</a>
    ) : (
      this.props.children
    );
  }
}
document.documentElement.classList.toggle(
  "dark",
  localStorage.theme === "dark",
);
createRoot(document.getElementById("root")!).render(
  <Boundary>
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: 1 } } })}
    >
      <BrowserRouter>
        <Suspense
          fallback={
            <main
              className="wrap panel animate-pulse h-32"
              aria-label="Loading page"
            />
          }
        >
          <Routes>
            <Route path="/" element={<App />} />
            <Route path="/admin/*" element={<Admin />} />
            <Route path="/blog/:id" element={<Blog />} />
            <Route path="*" element={<Missing />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  </Boundary>,
);
