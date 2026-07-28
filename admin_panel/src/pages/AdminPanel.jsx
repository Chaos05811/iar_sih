import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";

const STATUS_OPTIONS = ["PENDING", "ALL", "APPROVED", "REJECTED", "DRAFT"];
const ROLE_OPTIONS = ["ALL", "LEADER", "MEMBER", "INDIVIDUAL", "ADMIN"];
const TABS = [
  { id: "teams", label: "Teams" },
  { id: "users", label: "Users" },
  { id: "announcements", label: "Announcements" }
];

function StatusBadge({ state }) {
  return <span className={`status-badge status-badge--${String(state || "draft").toLowerCase()}`}>{state}</span>;
}

function RoleBadge({ role }) {
  return <span className={`role-badge role-badge--${String(role || "individual").toLowerCase()}`}>{role}</span>;
}

function EmptyState({ children }) {
  return <div className="empty-state">{children}</div>;
}

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return value;
  }
}

export default function AdminPanel() {
  const [tab, setTab] = useState("teams");
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [userQuery, setUserQuery] = useState("");
  const [teams, setTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [feedback, setFeedback] = useState("");
  const [teamScore, setTeamScore] = useState("0");
  const [announcementForm, setAnnouncementForm] = useState({ title: "", body: "", sendEmail: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedTeam = useMemo(
    () => teams.find((team) => team.id === selectedTeamId) ?? teams[0] ?? null,
    [selectedTeamId, teams]
  );

  async function loadDashboard(nextStatus = statusFilter, nextRole = roleFilter, nextQuery = userQuery) {
    setLoading(true);
    setError("");
    try {
      const [teamData, userData, announcementData] = await Promise.all([
        api.getAdminTeams(nextStatus),
        api.getUsers({ role: nextRole, q: nextQuery }),
        api.getAnnouncements()
      ]);
      setTeams(teamData);
      setUsers(userData);
      setAnnouncements(announcementData);
      setSelectedTeamId((current) => {
        if (teamData.some((team) => team.id === current)) return current;
        return teamData[0]?.id ?? null;
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  useEffect(() => {
    setTeamScore(String(selectedTeam?.score ?? 0));
  }, [selectedTeam?.id, selectedTeam?.score]);

  async function handleStatusChange(nextStatus) {
    setStatusFilter(nextStatus);
    await loadDashboard(nextStatus, roleFilter, userQuery);
  }

  async function handleRoleChange(nextRole) {
    setRoleFilter(nextRole);
    await loadDashboard(statusFilter, nextRole, userQuery);
  }

  async function handleUserSearch(event) {
    event.preventDefault();
    await loadDashboard(statusFilter, roleFilter, userQuery);
  }

  async function reviewTeam(status) {
    if (!selectedTeam) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await api.updateTeamStatus(selectedTeam.id, {
        status,
        feedback: status === "REJECTED" ? feedback || null : null
      });
      setFeedback("");
      setNotice(`Team ${updated.name} marked ${updated.state}.`);
      setStatusFilter(updated.state);
      await loadDashboard(updated.state, roleFilter, userQuery);
      setSelectedTeamId(updated.id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveTeamScore() {
    if (!selectedTeam) return;

    const score = Number(teamScore);
    if (!Number.isFinite(score) || score < 0) {
      setError("Enter a valid score (0 or higher).");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const updated = await api.updateTeamScore(selectedTeam.id, { score: Math.floor(score) });
      setNotice(`Score updated for ${updated.name}: ${updated.scoreLabel}.`);
      await loadDashboard(statusFilter, roleFilter, userQuery);
      setSelectedTeamId(updated.id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function postAnnouncement(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const created = await api.postAnnouncement(announcementForm);
      setAnnouncements((current) => [created, ...current]);
      setAnnouncementForm({ title: "", body: "", sendEmail: false });
      setNotice(created.sendEmail ? "Announcement posted and emailed." : "Announcement posted.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function deleteSelectedTeam() {
    if (!selectedTeam) return;
    const confirmed = window.confirm(`Delete team "${selectedTeam.name}"? This clears all members from the team.`);
    if (!confirmed) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      await api.deleteTeam(selectedTeam.id);
      setNotice(`Team ${selectedTeam.name} deleted.`);
      await loadDashboard(statusFilter, roleFilter, userQuery);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  const pendingCount = teams.filter((team) => team.state === "PENDING").length;

  return (
    <main className="admin-shell">
      <header className="admin-header">
        <div>
          <p className="eyebrow">IAR SIH CONTROL</p>
          <h1>Admin Console</h1>
        </div>
        <div className="header-metrics" aria-label="Dashboard summary">
          <div>
            <strong>{teams.length}</strong>
            <span>Teams in view</span>
          </div>
          <div>
            <strong>{pendingCount}</strong>
            <span>Pending review</span>
          </div>
          <div>
            <strong>{users.length}</strong>
            <span>Users</span>
          </div>
          <div>
            <strong>{announcements.length}</strong>
            <span>News</span>
          </div>
        </div>
      </header>

      <nav className="admin-tabs" aria-label="Admin sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tab === item.id ? "is-active" : ""}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {error && <div className="alert alert--error">{error}</div>}
      {notice && <div className="alert alert--success">{notice}</div>}

      {tab === "teams" && (
        <section className="dashboard-grid dashboard-grid--teams">
          <section className="panel panel--wide">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Team Review</p>
                <h2>Submitted & Draft Teams</h2>
              </div>
              <div className="segmented-control">
                {STATUS_OPTIONS.map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={statusFilter === status ? "is-active" : ""}
                    onClick={() => handleStatusChange(status)}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <EmptyState>Loading teams...</EmptyState>
            ) : teams.length === 0 ? (
              <EmptyState>No teams match this filter.</EmptyState>
            ) : (
              <div className="team-table">
                <div className="team-table__head">
                  <span>Team</span>
                  <span>Leader</span>
                  <span>Members</span>
                  <span>Status</span>
                </div>
                {teams.map((team) => (
                  <button
                    key={team.id}
                    type="button"
                    className={`team-row ${selectedTeam?.id === team.id ? "is-selected" : ""}`}
                    onClick={() => setSelectedTeamId(team.id)}
                  >
                    <span>
                      <strong>{team.name}</strong>
                      <small>{team.teamCode}</small>
                    </span>
                    <span>{team.leader.name}</span>
                    <span>
                      {team.memberCount}/{team.maxSize}
                    </span>
                    <span>
                      <StatusBadge state={team.state} />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <aside className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Decision</p>
                <h2>Team Details</h2>
              </div>
            </div>

            {!selectedTeam ? (
              <EmptyState>Select a team to review.</EmptyState>
            ) : (
              <div className="detail-stack">
                <div className="team-title-row">
                  <div>
                    <h3>{selectedTeam.name}</h3>
                    <p>
                      {selectedTeam.teamCode} · {selectedTeam.leader.email}
                    </p>
                  </div>
                  <StatusBadge state={selectedTeam.state} />
                </div>

                <div className="member-list">
                  {selectedTeam.members.map((member) => (
                    <div key={member.id} className="member-pill">
                      <strong>{member.name}</strong>
                      <span>
                        {member.email} · Sem {member.sem} · {member.branch || member.dept || "—"}
                      </span>
                    </div>
                  ))}
                </div>

                {selectedTeam.feedback && (
                  <div className="feedback-note">
                    <span>Feedback</span>
                    <p>{selectedTeam.feedback}</p>
                  </div>
                )}

                <label className="field">
                  <span>Team score</span>
                  <div className="score-field-row">
                    <input
                      type="number"
                      min="0"
                      max="9999"
                      value={teamScore}
                      onChange={(event) => setTeamScore(event.target.value)}
                      disabled={selectedTeam.state !== "APPROVED"}
                    />
                    <button
                      type="button"
                      className="btn"
                      disabled={saving || selectedTeam.state !== "APPROVED"}
                      onClick={saveTeamScore}
                    >
                      Save Score
                    </button>
                  </div>
                </label>

                <label className="field">
                  <span>
                    {selectedTeam.state === "REJECTED" ? "Stored rejection feedback" : "Rejection feedback optional"}
                  </span>
                  <textarea
                    value={feedback}
                    onChange={(event) => setFeedback(event.target.value)}
                    placeholder={selectedTeam.feedback || "Share a reason or next step for the leader."}
                    disabled={selectedTeam.state !== "PENDING"}
                  />
                </label>

                <div className="decision-actions">
                  <button
                    type="button"
                    className="btn btn--accept"
                    disabled={saving || selectedTeam.state !== "PENDING"}
                    onClick={() => reviewTeam("APPROVED")}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="btn btn--reject"
                    disabled={saving || selectedTeam.state !== "PENDING"}
                    onClick={() => reviewTeam("REJECTED")}
                  >
                    Reject
                  </button>
                </div>
                <button type="button" className="btn btn--delete" disabled={saving} onClick={deleteSelectedTeam}>
                  Delete Team
                </button>
              </div>
            )}
          </aside>
        </section>
      )}

      {tab === "users" && (
        <section className="panel panel--full">
          <div className="panel-header panel-header--wrap">
            <div>
              <p className="eyebrow">Directory</p>
              <h2>All Registered Users</h2>
            </div>
            <div className="users-toolbar">
              <div className="segmented-control">
                {ROLE_OPTIONS.map((role) => (
                  <button
                    key={role}
                    type="button"
                    className={roleFilter === role ? "is-active" : ""}
                    onClick={() => handleRoleChange(role)}
                  >
                    {role}
                  </button>
                ))}
              </div>
              <form className="search-form" onSubmit={handleUserSearch}>
                <input
                  value={userQuery}
                  onChange={(event) => setUserQuery(event.target.value)}
                  placeholder="Search name, email, branch"
                />
                <button type="submit" className="btn">
                  Search
                </button>
              </form>
            </div>
          </div>

          {loading ? (
            <EmptyState>Loading users...</EmptyState>
          ) : users.length === 0 ? (
            <EmptyState>No users match this filter.</EmptyState>
          ) : (
            <div className="users-table-wrap">
              <table className="users-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Branch</th>
                    <th>Sem</th>
                    <th>Phone</th>
                    <th>Team</th>
                    <th>Agent</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => (
                    <tr key={user.id}>
                      <td>
                        <strong>{user.name}</strong>
                      </td>
                      <td>{user.email}</td>
                      <td>
                        <RoleBadge role={user.role} />
                      </td>
                      <td>{user.branch || user.dept || "—"}</td>
                      <td>{user.sem}</td>
                      <td>{user.phone_no || "—"}</td>
                      <td>
                        {user.teamName ? (
                          <>
                            <strong>{user.teamName}</strong>
                            <small>{user.teamCode}</small>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{user.agentCardId ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "announcements" && (
        <section className="dashboard-grid dashboard-grid--announcements">
          <section className="panel">
            <div className="panel-header">
              <div>
                <p className="eyebrow">Compose</p>
                <h2>New Announcement</h2>
              </div>
            </div>
            <form className="announcement-form" onSubmit={postAnnouncement}>
              <label className="field">
                <span>Title</span>
                <input
                  value={announcementForm.title}
                  onChange={(event) =>
                    setAnnouncementForm((current) => ({ ...current, title: event.target.value }))
                  }
                  placeholder="Registration update"
                  required
                />
              </label>
              <label className="field">
                <span>Body</span>
                <textarea
                  value={announcementForm.body}
                  onChange={(event) =>
                    setAnnouncementForm((current) => ({ ...current, body: event.target.value }))
                  }
                  placeholder="Visible to all users..."
                  required
                />
              </label>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={announcementForm.sendEmail}
                  onChange={(event) =>
                    setAnnouncementForm((current) => ({ ...current, sendEmail: event.target.checked }))
                  }
                />
                <span>Also send email to all registered users</span>
              </label>
              <button type="submit" className="btn" disabled={saving}>
                Post Announcement
              </button>
            </form>
          </section>

          <section className="panel panel--wide">
            <div className="panel-header">
              <div>
                <p className="eyebrow">News Feed</p>
                <h2>Posted Announcements</h2>
              </div>
            </div>
            <div className="announcement-list">
              {announcements.length === 0 ? (
                <EmptyState>No announcements yet.</EmptyState>
              ) : (
                announcements.map((announcement) => (
                  <article key={announcement.id} className="announcement-card">
                    <div className="announcement-card__meta">
                      <strong>{announcement.title}</strong>
                      <div className="announcement-card__tags">
                        {announcement.sendEmail || announcement.emailSentAt ? (
                          <span className="pill pill--email">Emailed</span>
                        ) : (
                          <span className="pill">In-app only</span>
                        )}
                        <span className="muted">{formatDate(announcement.createdAt)}</span>
                      </div>
                    </div>
                    <p>{announcement.body}</p>
                    <small>Posted by {announcement.postedByEmail}</small>
                  </article>
                ))
              )}
            </div>
          </section>
        </section>
      )}
    </main>
  );
}
