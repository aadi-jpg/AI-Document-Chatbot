import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { signup, errorMessage } from "../api/client";

export default function Signup() {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await signup(username, email, password); // signup auto-logs-in per existing client.js
      navigate("/");
    } catch (err) {
      setError(errorMessage ? errorMessage(err) : "Couldn't create your account. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full flex" style={{ background: "var(--ink)" }}>
      <div className="hidden lg:flex lg:w-[42%] flex-col justify-between p-12 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(0deg, transparent, transparent 27px, rgba(250,247,241,0.5) 28px)",
          }}
        />
        <div className="relative z-10">
          <span
            className="text-sm tracking-[0.2em] uppercase"
            style={{ color: "var(--rust)", fontFamily: "var(--font-mono)" }}
          >
            AI-Chatbot
          </span>
          <h1
            className="mt-3 text-5xl leading-[1.05]"
            style={{ color: "var(--paper)", fontFamily: "var(--font-display)", fontWeight: 500 }}
          >
            Start with
            <br />
            what you know.
          </h1>
        </div>
        <div className="relative z-10">
          <p className="text-sm leading-relaxed max-w-xs" style={{ color: "#9aa0b8" }}>
            Each conversation keeps its own private set of documents —
            nothing you upload here ever surfaces in another chat.
          </p>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6" style={{ background: "var(--paper)" }}>
        <div className="w-full max-w-sm">
          <h2 className="text-2xl mb-1" style={{ fontFamily: "var(--font-display)", fontWeight: 500 }}>
            Create an account
          </h2>
          <p className="text-sm mb-8" style={{ color: "var(--muted)" }}>
            Takes about ten seconds. No credit card, no catch.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Username">
              <input
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="jane_doe"
                className="w-full"
                style={inputStyle}
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full"
                style={inputStyle}
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full"
                style={inputStyle}
              />
            </Field>

            {error && (
              <p className="text-sm rounded-md px-3 py-2" style={{ background: "var(--rust-soft)", color: "var(--rust)" }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 rounded-md py-2.5 text-sm font-medium transition-opacity disabled:opacity-60"
              style={{ background: "var(--teal)", color: "var(--paper)" }}
            >
              {loading ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="text-sm mt-6" style={{ color: "var(--muted)" }}>
            Already have an account?{" "}
            <Link to="/login" className="font-medium" style={{ color: "var(--teal-dark)" }}>
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs font-medium uppercase tracking-wide" style={{ color: "var(--muted)" }}>
        {label}
      </span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

const inputStyle = {
  border: "1px solid var(--line)",
  borderRadius: "8px",
  padding: "9px 12px",
  fontSize: "14px",
  background: "#fff",
  outline: "none",
};
