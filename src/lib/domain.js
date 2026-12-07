export const ROLE_LABELS = {
  ceo: "CEO",
  manager: "Manager",
  admin: "Admin Staff",
  hod: "Head of Department",
  teacher: "Teacher",
};

export const NAV_ITEMS = [
  { to: "/dashboard", label: "Overview", roles: ["ceo", "manager", "admin", "hod", "teacher"] },
  { to: "/people", label: "People & access", roles: ["ceo", "manager", "admin", "hod", "teacher"] },
  { to: "/academics", label: "Academic setup", roles: ["manager", "admin", "hod"] },
  { to: "/attendance", label: "Attendance", roles: ["teacher", "manager", "hod"] },
  { to: "/reports", label: "Reports", roles: ["ceo", "manager", "admin", "hod"] },
];

export function canInviteRole(actorRole, invitedRole) {
  const allowed = {
    ceo: ["manager", "admin", "hod"],
    manager: ["admin", "hod", "teacher"],
    admin: ["hod", "teacher"],
    hod: ["teacher"],
    teacher: [],
  };
  return allowed[actorRole]?.includes(invitedRole) ?? false;
}

export function canManageStaff(actorRole, targetRole, actorDepartmentId, targetDepartmentId) {
  const allowed = {
    ceo: ["manager", "admin", "hod"],
    manager: ["admin", "hod", "teacher"],
    admin: ["hod", "teacher"],
    hod: ["teacher"],
    teacher: [],
  };
  if (!allowed[actorRole]?.includes(targetRole)) return false;
  return actorRole !== "hod" || actorDepartmentId === targetDepartmentId;
}

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDate(date) {
  if (!date) return "—";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

export function formatHours(minutes = 0) {
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
}

export function isEffectivelyLocked(session, now = Date.now()) {
  if (session.is_locked) return true;
  if (session.lock_override_until && new Date(session.lock_override_until).getTime() > now) {
    return false;
  }
  const end = new Date(`${session.session_date}T${session.end_time}`);
  if (session.end_time < session.start_time) end.setDate(end.getDate() + 1);
  return now >= end.getTime() + 24 * 60 * 60 * 1000;
}

export function errorText(error) {
  return error?.message || "Something went wrong. Please try again.";
}
