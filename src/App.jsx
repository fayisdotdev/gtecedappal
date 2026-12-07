import { useState } from "react";
import { LogOut } from "lucide-react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/AuthContext.jsx";
import { isSupabaseConfigured } from "./lib/supabase.js";
import { ToastProvider } from "./components/Toast.jsx";
import AppShell from "./components/AppShell.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import PeoplePage from "./pages/PeoplePage.jsx";
import AcademicsPage from "./pages/AcademicsPage.jsx";
import AttendancePage from "./pages/AttendancePage.jsx";
import ReportsPage from "./pages/ReportsPage.jsx";
import { LoadingState } from "./components/ui.jsx";

function ConfigurationPage() {
  return (
    <main className="config-screen">
      <div className="config-card">
        <span className="brand-mark">G</span>
        <p className="eyebrow">ONE-TIME SETUP</p>
        <h1>Connect Supabase</h1>
        <p>Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to your local <code>.env</code> file, then restart Vite.</p>
        <p>Apply the existing migrations, review <code>supabase/schema.sql</code>, then run it against a backed-up database.</p>
      </div>
    </main>
  );
}

function ProfileGate({ children }) {
  const { session, profile, loading, profileLoading, profileError, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [signOutError, setSignOutError] = useState("");

  async function handleSignOut() {
    setSignOutError("");
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (error) {
      setSignOutError(error.message || "Could not sign out. Please try again.");
    }
  }

  if (loading || profileLoading) return <LoadingState />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (profileError) {
    return (
      <main className="config-screen">
        <div className="config-card">
          <p className="eyebrow">ACCOUNT SETUP</p>
          <h1>We couldn’t load your profile</h1>
          <p>{profileError}</p>
          <p>Check that <code>supabase/schema.sql</code> has been applied and that your account has an active profile.</p>
          {signOutError && <p className="inline-error" role="alert">{signOutError}</p>}
          <div className="button-row">
            <button className="button button-secondary" onClick={() => window.location.reload()}>Try again</button>
            <button className="button button-secondary" onClick={handleSignOut}><LogOut size={17} />Sign out</button>
          </div>
        </div>
      </main>
    );
  }
  if (!profile) {
    return (
      <main className="config-screen">
        <div className="config-card">
          <p className="eyebrow">ACCOUNT ACCESS</p>
          <h1>No staff profile found</h1>
          <p>Your sign-in is valid, but this institution has not provisioned an active staff profile for it.</p>
          {signOutError && <p className="inline-error" role="alert">{signOutError}</p>}
          <div className="button-row">
            <button className="button button-secondary" onClick={() => window.location.reload()}>Try again</button>
            <button className="button button-secondary" onClick={handleSignOut}><LogOut size={17} />Sign out</button>
          </div>
        </div>
      </main>
    );
  }
  if (!profile.is_active || profile.approval_status !== "approved") {
    return (
      <main className="config-screen">
        <div className="config-card">
          <p className="eyebrow">ACCOUNT ACCESS</p>
          <h1>Access is not active</h1>
          <p>Your account is {profile.approval_status === "pending" ? "waiting for approval" : "currently inactive"}. Contact an administrator if this is unexpected.</p>
        </div>
      </main>
    );
  }
  return children;
}

function RoleRoute({ roles, children }) {
  const { profile } = useAuth();
  return roles.includes(profile.role) ? children : <Navigate to="/dashboard" replace />;
}

function HomeRedirect() {
  const { profile } = useAuth();
  return <Navigate to={["teacher", "hod"].includes(profile.role) ? "/attendance" : "/dashboard"} replace />;
}

function RoutedApp() {
  if (!isSupabaseConfigured) return <ConfigurationPage />;
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProfileGate><AppShell /></ProfileGate>}>
        <Route index element={<HomeRedirect />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/people" element={<RoleRoute roles={["ceo", "manager", "admin", "hod", "teacher"]}><PeoplePage /></RoleRoute>} />
        <Route path="/academics" element={<RoleRoute roles={["manager", "admin", "hod"]}><AcademicsPage /></RoleRoute>} />
        <Route path="/attendance" element={<RoleRoute roles={["teacher", "manager", "hod"]}><AttendancePage /></RoleRoute>} />
        <Route path="/reports" element={<RoleRoute roles={["ceo", "manager", "admin", "hod"]}><ReportsPage /></RoleRoute>} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <RoutedApp />
      </ToastProvider>
    </AuthProvider>
  );
}
