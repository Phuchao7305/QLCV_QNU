import { useState } from "react";

import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import AdminUsersPage from "./pages/AdminUsersPage";
import RegisterPage from "./pages/RegisterPage";
import ActivateAccountPage from "./pages/ActivateAccountPage";
import RegistrationReviewsPage from "./pages/RegistrationReviewsPage";
import IncomingDocumentsPage from "./pages/IncomingDocumentsPage";
import OutgoingDocumentsPage from "./pages/OutgoingDocumentsPage";
import MyAssignmentsPage from "./pages/MyAssignmentsPage";
import WorkflowPage from "./pages/WorkflowPage";

function hasRole(user, roleCode) {
  const roles = user?.roles || user?.Roles || [];

  return (
    Array.isArray(roles) &&
    roles.some((role) => {
      if (typeof role === "string") {
        return role.toUpperCase() === roleCode;
      }

      return (
        role?.RoleCode === roleCode ||
        role?.Code === roleCode ||
        role?.code === roleCode
      );
    })
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [page, setPage] = useState("dashboard");

  const path = window.location.pathname;

  function handleLogin(data) {
    setSession(data);
    setPage("dashboard");
  }

  function handleLogout() {
    setSession(null);
    setPage("dashboard");
  }

  function goDashboard() {
    setPage("dashboard");
  }

  if (path === "/register") {
    return <RegisterPage />;
  }

  if (path === "/activate") {
    return (
      <ActivateAccountPage
        onBack={() => {
          window.location.href = "/";
        }}
      />
    );
  }

  if (!session) {
    return <LoginPage onLogin={handleLogin} />;
  }

  const user = session.user;
  const token = session.token;

  const isAdmin = hasRole(user, "ADMIN");

  const canOpenAssignments = [
    "ADMIN",
    "LANH_DAO",
    "TRUONG_DON_VI",
    "VAN_THU",
    "GIANG_VIEN",
    "NHAN_VIEN",
  ].some((role) => hasRole(user, role));

  if (isAdmin && page === "reviews") {
    return (
      <RegistrationReviewsPage
        token={token}
        onBack={goDashboard}
        onLogout={handleLogout}
      />
    );
  }

  if (isAdmin && page === "users") {
    return (
      <AdminUsersPage
        token={token}
        onBack={goDashboard}
        onLogout={handleLogout}
        onOpenReviews={() => setPage("reviews")}
      />
    );
  }

  if (page === "incoming") {
    return (
      <IncomingDocumentsPage
        user={user}
        token={token}
        onBack={goDashboard}
        onLogout={handleLogout}
      />
    );
  }

  if (page === "outgoing") {
    return (
      <OutgoingDocumentsPage
        user={user}
        token={token}
        onBack={goDashboard}
        onLogout={handleLogout}
      />
    );
  }

  if (canOpenAssignments && page === "assignments") {
    return (
      <MyAssignmentsPage
        token={token}
        onBack={goDashboard}
        onLogout={handleLogout}
      />
    );
  }

  if (page === "workflow") {
    return (
      <WorkflowPage
        token={token}
        onBack={goDashboard}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <DashboardPage
      user={user}
      token={token}
      onLogout={handleLogout}
      onOpenUsers={() => {
        if (isAdmin) setPage("users");
      }}
      onOpenReviews={() => {
        if (isAdmin) setPage("reviews");
      }}
      onOpenIncoming={() => setPage("incoming")}
      onOpenOutgoing={() => setPage("outgoing")}
      onOpenAssignments={() => {
        if (canOpenAssignments) setPage("assignments");
      }}
      onOpenWorkflow={() => setPage("workflow")}
    />
  );
}
