import { useState } from "react";
import { Send } from "lucide-react";
import { api } from "./data";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
const required = z.string().trim().min(1, "Required");
const schema = z.object({
  Name: required.max(100),
  Email: z.string().trim().email().max(254),
  Company: z.string().trim().max(120),
  Subject: required.max(160),
  Message: required.max(5000),
});
export default function Contact() {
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
