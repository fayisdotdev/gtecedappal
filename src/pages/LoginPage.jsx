import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Building2, LockKeyhole } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/AuthContext.jsx";

export default function LoginPage() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (session) return <Navigate to="/" replace />;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) throw signInError;
      navigate("/");
    } catch (authError) {
      setError(authError.message || "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-layout">
      <div className="login-decoration">
        <span className="brand-mark"><Building2 size={23} /></span>
        <p className="eyebrow">INSTITUTIONAL OPERATIONS</p>
        <h1>Attendance,<br />with clarity.</h1>
        <p>One secure workspace for academic teams, staff, and daily attendance.</p>
        <div className="login-decoration-foot"><LockKeyhole size={15} /> Access controlled by your institution</div>
      </div>
      <section className="login-card">
        <div className="login-mobile-brand">
          <span className="brand-mark"><Building2 size={21} /></span>
          <strong>GTEC Attendance</strong>
        </div>
        <p className="eyebrow">WELCOME BACK</p>
        <h2>Sign in to your workspace</h2>
        <p className="muted">Use the staff account provided by your institution.</p>
        <form className="stack-form" onSubmit={submit}>
          <label className="form-field">
            <span>Email address</span>
            <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@institution.edu" />
          </label>
          <label className="form-field">
            <span>Password</span>
            <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" />
          </label>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <button className="button button-primary button-full" disabled={busy}>
            {busy ? "Signing in…" : <>Continue <ArrowRight size={17} /></>}
          </button>
        </form>
        <p className="login-help">Need access? Ask an administrator to create your staff account.</p>
      </section>
    </main>
  );
}
