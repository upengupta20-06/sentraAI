import { Component, lazy, Suspense } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router";
import { Button, Empty, SkeletonList } from "./components/ui";
import { useSession } from "./lib/session";
import Portal from "./pages/Portal";
import Track from "./pages/Track";

// Customers never download the staff workspace.
const page = (load, name) => lazy(async () => ({ default: (await load())[name] }));
const RequireStaff = page(() => import("./components/Shell"), "RequireStaff");
const Login = page(() => import("./pages/Login"), "Login");
const NewPassword = page(() => import("./pages/Login"), "NewPassword");
const Overview = lazy(() => import("./pages/Overview"));
const Queue = lazy(() => import("./pages/Queue"));
const Board = lazy(() => import("./pages/Board"));
const Complaint = lazy(() => import("./pages/Complaint"));
const Analytics = lazy(() => import("./pages/Analytics"));
const SavedReplies = lazy(() => import("./pages/SavedReplies"));
const Team = lazy(() => import("./pages/Team"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const Audit = lazy(() => import("./pages/Audit"));
const Profile = lazy(() => import("./pages/Profile"));

class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Empty title="This page stopped working" action={<Button onClick={() => window.location.reload()}>Reload</Button>}>
        Reloading usually fixes it. Your saved work is safe.
      </Empty>
    );
  }
}

const Page = () => (
  <ErrorBoundary>
    <Suspense fallback={<SkeletonList rows={5} height={72} />}>
      <Outlet />
    </Suspense>
  </ErrorBoundary>
);

function AdminOnly() {
  const { isAdmin } = useSession();
  return isAdmin ? <Outlet /> : <Navigate to="/app" replace />;
}

const NotFound = () => (
  <main className="splash">
    <Empty title="There is no page here">Check the address, or start again from the home page.</Empty>
  </main>
);

export default function App() {
  return (
    <Suspense fallback={<div className="splash" />}>
      <Routes>
        <Route path="/" element={<Portal />} />
        <Route path="/track" element={<Track />} />
        <Route path="/login" element={<Login />} />
        <Route path="/new-password" element={<NewPassword />} />
        <Route path="/app" element={<RequireStaff />}>
          <Route element={<Page />}>
            <Route index element={<Overview />} />
            <Route path="queue" element={<Queue />} />
            <Route path="board" element={<Board />} />
            <Route path="complaints/:id" element={<Complaint />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="replies" element={<SavedReplies />} />
            <Route path="profile" element={<Profile />} />
            <Route element={<AdminOnly />}>
              <Route path="team" element={<Team />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="audit" element={<Audit />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
