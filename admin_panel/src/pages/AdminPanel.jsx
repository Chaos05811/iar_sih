import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";
import { downloadRosterWorkbook } from "../lib/exportRoster.js";

const NAV = [
  { id: "teams", label: "Teams", hint: "Review & decide" },
  { id: "players", label: "Players", hint: "Directory" },
  { id: "announcements", label: "Announcements", hint: "Broadcast" },
  { id: "scores", label: "Scores", hint: "Ranked feed" },
  { id: "panels", label: "Judge Panels", hint: "Scoring rooms" },
  { id: "winners", label: "Winner", hint: "Results podium" },
  { id: "problems", label: "Problem Statements", hint: "Challenges" },
  { id: "system", label: "System Status", hint: "Ops live" }
];

function formatUptime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${r}s`;
  if (m > 0) return `${m}m ${r}s`;
  return `${r}s`;
}

function formatBytes(bytes) {
  if (bytes == null || !Number.isFinite(Number(bytes))) return "—";
  const n = Number(bytes);
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatMbps(value) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return `${Number(value).toFixed(1)} Mbps`;
}

const JUDGE_SCORE_MAX = 25;
const MAX_JUDGES_PER_PANEL = 5;

const TEAM_FILTERS = ["PENDING", "APPROVED", "REJECTED", "DRAFT", "ALL"];
const ROLE_FILTERS = ["ALL", "LEADER", "MEMBER", "INDIVIDUAL", "ADMIN"];
const PLAYER_SORTS = [
  { id: "newest", label: "Newly joined" },
  { id: "alpha", label: "A–Z" }
];

function playerJoinedAt(user) {
  if (!user?.createdAt) return 0;
  const t = new Date(user.createdAt).getTime();
  return Number.isFinite(t) ? t : 0;
}

function formatDate(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
}

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function liveProblems(problems) {
  return problems
    .filter((p) => p.status === "LIVE")
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta || a.title.localeCompare(b.title);
    });
}

function problemStatementMeta(team, problems) {
  if (!team?.problemStatementId) return null;
  const live = liveProblems(problems);
  const ps =
    live.find((p) => p.id === team.problemStatementId) ||
    problems.find((p) => p.id === team.problemStatementId);
  const code = ps?.code || null;
  const storedNum =
    typeof team.problemStatementNumber === "number" && team.problemStatementNumber > 0
      ? String(team.problemStatementNumber).padStart(2, "0")
      : null;
  const idx = live.findIndex((p) => p.id === team.problemStatementId);
  const num = storedNum || (idx >= 0 ? String(idx + 1).padStart(2, "0") : "—");
  return { num, code, title: ps?.title || "Removed brief", ps };
}

function TeamSubmissionPanel({ team, problems, saving, onDownloadPpt, showChange, onChangePs }) {
  const psMeta = problemStatementMeta(team, problems);
  const presentation = team?.presentation;

  return (
    <div className="ap-submission-block">
      <div className="ap-submission-head">
        <span className="ap-eyebrow">// Squad submission</span>
      </div>
      <div className="ap-submission-grid">
        <div className="ap-submission-item">
          <span className="ap-submission-label">Problem statement</span>
          {psMeta ? (
            <div className="ap-ps-row">
              <p className="ap-submission-value">
                <span className="ap-ps-num">{psMeta.code || `#${psMeta.num}`}</span>
                <span>{psMeta.title}</span>
              </p>
              {showChange && onChangePs && (
                <button
                  type="button"
                  className="ap-btn ap-btn--sm ap-btn--ghost"
                  disabled={saving}
                  onClick={() => onChangePs(team)}
                >
                  Change
                </button>
              )}
            </div>
          ) : (
            <p className="ap-muted">Not selected yet</p>
          )}
        </div>
        <div className="ap-submission-item">
          <span className="ap-submission-label">Uploaded PPT</span>
          {presentation ? (
            <div className="ap-ppt-row">
              <div className="ap-ppt-file">
                <strong>{presentation.fileName}</strong>
                <small>{formatFileSize(presentation.sizeBytes)}</small>
              </div>
              <button
                type="button"
                className="ap-btn ap-btn--sm"
                disabled={saving}
                onClick={() => onDownloadPpt(team.id)}
              >
                Open PPT
              </button>
            </div>
          ) : (
            <p className="ap-muted">Not uploaded yet</p>
          )}
        </div>
      </div>
    </div>
  );
}

function TeamJudgeScoring({
  team,
  panels,
  drafts,
  saving,
  onAssignPanel,
  onDraftChange,
  onSaveScores
}) {
  const panel = panels.find((p) => p.id === team.judgePanelId) || null;
  const judgeDrafts = drafts[team.id] || {};
  const total = panel
    ? panel.judges.reduce((sum, j) => {
        const n = Number(judgeDrafts[j.id]);
        return sum + (Number.isFinite(n) ? Math.max(0, Math.min(JUDGE_SCORE_MAX, Math.floor(n))) : 0);
      }, 0)
    : 0;

  return (
    <div className="ap-judge-score">
      <label className="ap-field">
        <span>Judge panel</span>
        <select
          value={team.judgePanelId || ""}
          disabled={saving || panels.length === 0}
          onChange={(e) => onAssignPanel(team.id, e.target.value || null)}
        >
          <option value="">{panels.length ? "Select panel…" : "No panels yet"}</option>
          {panels.map((p) => (
            <option key={p.id} value={p.id}>
              {p.serialLabel || `Panel ${String(p.serialNumber).padStart(2, "0")}`}
            </option>
          ))}
        </select>
      </label>

      {panel ? (
        <>
          <div className="ap-judge-score-list">
            {panel.judges.map((judge) => (
              <div key={judge.id} className="ap-judge-score-row">
                <span className="ap-judge-score-name">{judge.name}</span>
                <input
                  type="number"
                  min={0}
                  max={JUDGE_SCORE_MAX}
                  value={judgeDrafts[judge.id] ?? "0"}
                  disabled={saving}
                  onChange={(e) => onDraftChange(team.id, judge.id, e.target.value)}
                />
              </div>
            ))}
          </div>
          <div className="ap-judge-score-foot">
            <strong>
              Total · {String(total).padStart(2, "0")}
              <span className="ap-muted"> / {panel.judges.length * JUDGE_SCORE_MAX}</span>
            </strong>
            <button
              type="button"
              className="ap-btn"
              disabled={saving}
              onClick={() => onSaveScores(team.id)}
            >
              Save scores
            </button>
          </div>
        </>
      ) : (
        <p className="ap-muted">Choose a panel to enter per-judge marks (0–{JUDGE_SCORE_MAX}).</p>
      )}
    </div>
  );
}

function StatusBadge({ state }) {
  return (
    <span className={`ap-badge ap-badge--${String(state || "draft").toLowerCase()}`}>
      {state || "DRAFT"}
    </span>
  );
}

function RoleBadge({ role }) {
  return (
    <span className={`ap-badge ap-badge--role-${String(role || "individual").toLowerCase()}`}>
      {role}
    </span>
  );
}

function Empty({ children }) {
  return <div className="ap-empty">{children}</div>;
}

export default function AdminPanel({ adminUser, onSignOut }) {
  const [section, setSection] = useState("teams");
  const [teamFilter, setTeamFilter] = useState("PENDING");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [playerSort, setPlayerSort] = useState("newest");
  const [userQuery, setUserQuery] = useState("");
  const [allTeams, setAllTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [problems, setProblems] = useState([]);
  const [themes, setThemes] = useState([]);
  const [judgePanels, setJudgePanels] = useState([]);
  const [systemStatus, setSystemStatus] = useState(null);
  const [systemStatusError, setSystemStatusError] = useState("");
  const [systemStatusLoading, setSystemStatusLoading] = useState(false);
  const [selectedThemeId, setSelectedThemeId] = useState(null);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [psModalOpen, setPsModalOpen] = useState(false);
  const [panelModalOpen, setPanelModalOpen] = useState(false);
  const [editingPanelId, setEditingPanelId] = useState(null);
  const [panelJudgeDrafts, setPanelJudgeDrafts] = useState([{ name: "" }]);
  const [themeForm, setThemeForm] = useState({
    name: "",
    description: "",
    category: "HARDWARE"
  });
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [rejectMode, setRejectMode] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [judgeScoreDrafts, setJudgeScoreDrafts] = useState({});
  const [resultsDeclared, setResultsDeclared] = useState(false);
  const [announcementForm, setAnnouncementForm] = useState({
    title: "",
    body: "",
    sendEmail: false
  });
  const [problemForm, setProblemForm] = useState({ title: "", description: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportingPpts, setExportingPpts] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const teams = useMemo(() => {
    if (teamFilter === "ALL") return allTeams;
    return allTeams.filter((t) => t.state === teamFilter);
  }, [allTeams, teamFilter]);

  const approvedTeams = useMemo(
    () => allTeams.filter((t) => t.state === "APPROVED"),
    [allTeams]
  );

  const sortedUsers = useMemo(() => {
    const list = [...users];
    if (playerSort === "alpha") {
      list.sort((a, b) =>
        String(a.name || "").localeCompare(String(b.name || ""), undefined, {
          sensitivity: "base"
        })
      );
    } else {
      list.sort(
        (a, b) =>
          playerJoinedAt(b) - playerJoinedAt(a) ||
          String(a.name || "").localeCompare(String(b.name || ""))
      );
    }
    return list;
  }, [users, playerSort]);

  const pendingCount = useMemo(
    () => allTeams.filter((t) => t.state === "PENDING").length,
    [allTeams]
  );

  const draftProblemCount = useMemo(
    () => problems.filter((p) => p.status === "DRAFT").length,
    [problems]
  );

  const draftThemeCount = useMemo(
    () => themes.filter((t) => t.status === "DRAFT").length,
    [themes]
  );

  const draftPublishCount = draftProblemCount + draftThemeCount;

  const selectedTheme = useMemo(
    () => themes.find((t) => t.id === selectedThemeId) || null,
    [themes, selectedThemeId]
  );

  const themeProblems = useMemo(() => {
    if (!selectedThemeId) return [];
    return problems
      .filter((p) => p.themeId === selectedThemeId)
      .sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      });
  }, [problems, selectedThemeId]);

  const hardwareThemes = useMemo(
    () => themes.filter((t) => t.category === "HARDWARE"),
    [themes]
  );

  const softwareThemes = useMemo(
    () => themes.filter((t) => t.category === "SOFTWARE"),
    [themes]
  );

  const miscThemes = useMemo(
    () => themes.filter((t) => t.category === "MISC"),
    [themes]
  );

  const mergeTeamLocal = useCallback((updated) => {
    if (!updated?.id) return;
    setAllTeams((cur) => {
      const idx = cur.findIndex((t) => t.id === updated.id);
      if (idx < 0) return [...cur, updated];
      const next = [...cur];
      next[idx] = { ...next[idx], ...updated };
      return next;
    });
    setSelectedTeam((cur) => (cur?.id === updated.id ? { ...cur, ...updated } : cur));
  }, []);

  const loadCore = useCallback(
    async (overrides = {}) => {
      const nextRoleFilter = overrides.roleFilter ?? roleFilter;
      const nextQuery = overrides.userQuery !== undefined ? overrides.userQuery : userQuery;
      const nextTeamFilter = overrides.teamFilter ?? teamFilter;

    setLoading(true);
    setError("");
    try {
        const [teamData, userData, news, ps, themeData, panelData, settingsData] = await Promise.all([
          api.getAdminTeams(),
          api.getUsers({ role: nextRoleFilter, q: nextQuery }),
          api.getAnnouncements(),
          api.getProblemStatements(),
          api.getThemes(),
          api.getJudgePanels(),
          api.getSettings()
        ]);
        setAllTeams(teamData);
        setUsers(userData);
        setAnnouncements(news);
        setProblems(Array.isArray(ps) ? ps : []);
        setThemes(Array.isArray(themeData) ? themeData : []);
        setJudgePanels(Array.isArray(panelData) ? panelData : []);
        setResultsDeclared(Boolean(settingsData?.resultsDeclared));
        setSelectedThemeId((current) => {
          if (themeData?.some((t) => t.id === current)) return current;
          return themeData?.[0]?.id ?? null;
        });
      setSelectedTeamId((current) => {
          if (teamData.some((t) => t.id === current)) return current;
          const filtered =
            nextTeamFilter === "ALL"
              ? teamData
              : teamData.filter((t) => t.state === nextTeamFilter);
          return filtered[0]?.id ?? null;
        });
        setJudgeScoreDrafts((prev) => {
          const next = { ...prev };
          const panelsById = new Map((panelData || []).map((p) => [p.id, p]));
          teamData
            .filter((t) => t.state === "APPROVED")
            .forEach((t) => {
              const panel = t.judgePanelId ? panelsById.get(t.judgePanelId) : null;
              if (!panel) {
                next[t.id] = {};
                return;
              }
              const existing = Object.fromEntries(
                (t.judgeScores || []).map((s) => [s.judgeId, String(s.value ?? 0)])
              );
              const row = {};
              panel.judges.forEach((j) => {
                row[j.id] = existing[j.id] ?? "0";
              });
              next[t.id] = row;
            });
          return next;
        });
      } catch (err) {
        setError(err.message || "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
    },
    [roleFilter, userQuery, teamFilter]
  );

  useEffect(() => {
    loadCore();
    // Initial load + role filter changes (users). Team filter is in-memory only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleFilter]);

  const loadSystemStatus = useCallback(async () => {
    setSystemStatusLoading(true);
    setSystemStatusError("");
    try {
      const data = await api.getSystemStatus();
      setSystemStatus(data);
    } catch (err) {
      setSystemStatusError(err.message || "Failed to load system status.");
    } finally {
      setSystemStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section !== "system") return undefined;
    loadSystemStatus();
    const timer = setInterval(() => {
      loadSystemStatus();
    }, 5000);
    return () => clearInterval(timer);
  }, [section, loadSystemStatus]);

  useEffect(() => {
    setSelectedTeamId((current) => {
      if (teams.some((t) => t.id === current)) return current;
      return teams[0]?.id ?? null;
    });
  }, [teamFilter, teams]);

  useEffect(() => {
    setRejectMode(false);
      setFeedback("");
    if (!selectedTeamId) {
      setSelectedTeam(null);
      setDetailLoading(false);
      return;
    }

    let cancelled = false;
    setDetailLoading(true);
    api
      .getAdminTeam(selectedTeamId)
      .then((team) => {
        if (cancelled) return;
        setSelectedTeam(team);
        if (team?.state === "APPROVED" && team.judgePanelId) {
          const panel = judgePanels.find((p) => p.id === team.judgePanelId);
          if (panel) {
            const existing = Object.fromEntries(
              (team.judgeScores || []).map((s) => [s.judgeId, String(s.value ?? 0)])
            );
            const row = {};
            panel.judges.forEach((j) => {
              row[j.id] = existing[j.id] ?? "0";
            });
            setJudgeScoreDrafts((d) => ({ ...d, [team.id]: row }));
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setSelectedTeam(null);
          setError(err.message || "Failed to load team details.");
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTeamId, judgePanels]);

  async function flash(fn) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (err) {
      setError(err.message || "Action failed.");
    } finally {
      setSaving(false);
    }
  }

  async function exportAllPresentations() {
    setExportingPpts(true);
    setError("");
    setNotice("");
    try {
      const result = await api.exportPresentationsZip();
      const count = Number(result?.count) || 0;
      setNotice(
        count
          ? `Downloaded ${result.fileName} — ${count} presentation${count === 1 ? "" : "s"}.`
          : `Downloaded ${result.fileName}.`
      );
    } catch (err) {
      setError(err.message || "Failed to export presentations.");
    } finally {
      setExportingPpts(false);
    }
  }

  async function exportRosterExcel() {
    setExporting(true);
    setError("");
    setNotice("");
    try {
      // Fresh unfiltered pulls so role/search filters do not shrink the sheet.
      const [teamData, userData, psData, themeData] = await Promise.all([
        api.getAdminTeams(),
        api.getUsers({ role: "ALL" }),
        api.getProblemStatements(),
        api.getThemes()
      ]);
      const filename = downloadRosterWorkbook({
        teams: teamData,
        users: userData,
        problems: Array.isArray(psData) ? psData : [],
        themes: Array.isArray(themeData) ? themeData : []
      });
      const winners = (teamData || []).filter((t) => t.isWinner).length;
      const lone = (userData || []).filter((u) => u.role !== "ADMIN" && !u.teamId).length;
      setNotice(
        `Exported ${filename} — ${(teamData || []).length} teams, ${lone} lone wolves, ${winners} winning team(s).`
      );
    } catch (err) {
      setError(err.message || "Failed to export Excel.");
    } finally {
      setExporting(false);
    }
  }

  async function approveTeam(team) {
    if (!team || team.state !== "PENDING") return;
    await flash(async () => {
      const updated = await api.updateTeamStatus(team.id, { status: "APPROVED" });
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(`${updated.name} approved.`);
      setTeamFilter("APPROVED");
      setSelectedTeamId(updated.id);
      await loadCore({ teamFilter: "APPROVED" });
    });
  }

  async function rejectTeam(team) {
    if (!team || team.state !== "PENDING") return;
    const text = feedback.trim();
    if (text.length < 5) {
      setError("Feedback is required when rejecting (at least 5 characters).");
      setRejectMode(true);
      return;
    }
    await flash(async () => {
      const updated = await api.updateTeamStatus(team.id, {
        status: "REJECTED",
        feedback: text
      });
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(`${updated.name} rejected. Leader notified.`);
      setFeedback("");
      setRejectMode(false);
      setTeamFilter("REJECTED");
      setSelectedTeamId(updated.id);
      await loadCore({ teamFilter: "REJECTED" });
    });
  }

  async function assignTeamPanel(teamId, judgePanelId) {
    await flash(async () => {
      const updated = await api.assignTeamJudgePanel(teamId, { judgePanelId });
      mergeTeamLocal(updated);
      setSelectedTeam((cur) => (cur?.id === updated.id ? { ...cur, ...updated } : cur));
      const panel = judgePanels.find((p) => p.id === updated.judgePanelId);
      const row = {};
      (panel?.judges || []).forEach((j) => {
        row[j.id] = "0";
      });
      setJudgeScoreDrafts((d) => ({ ...d, [updated.id]: row }));
      setNotice(
        updated.judgePanelId
          ? `${updated.name} assigned to ${panel?.serialLabel || "panel"}.`
          : `Panel cleared for ${updated.name}.`
      );
    });
  }

  function setJudgeDraft(teamId, judgeId, value) {
    setJudgeScoreDrafts((d) => ({
      ...d,
      [teamId]: { ...(d[teamId] || {}), [judgeId]: value }
    }));
  }

  async function saveJudgeScores(teamId) {
    const team = allTeams.find((t) => t.id === teamId) || selectedTeam;
    if (!team?.judgePanelId) {
      setError("Assign a judge panel first.");
      return;
    }
    const panel = judgePanels.find((p) => p.id === team.judgePanelId);
    if (!panel) {
      setError("Assigned panel was not found. Refresh and try again.");
      return;
    }
    const drafts = judgeScoreDrafts[teamId] || {};
    const scores = [];
    for (const judge of panel.judges) {
      const n = Number(drafts[judge.id]);
      if (!Number.isFinite(n) || n < 0 || n > JUDGE_SCORE_MAX) {
        setError(`Enter 0–${JUDGE_SCORE_MAX} for ${judge.name}.`);
        return;
      }
      scores.push({ judgeId: judge.id, value: Math.floor(n) });
    }
    await flash(async () => {
      const updated = await api.updateTeamJudgeScores(teamId, { scores });
      mergeTeamLocal(updated);
      setSelectedTeam((cur) => (cur?.id === updated.id ? { ...cur, ...updated } : cur));
      const row = Object.fromEntries(
        (updated.judgeScores || []).map((s) => [s.judgeId, String(s.value ?? 0)])
      );
      setJudgeScoreDrafts((d) => ({ ...d, [updated.id]: row }));
      setNotice(`Scores saved for ${updated.name}: total ${updated.scoreLabel}.`);
    });
  }

  function openCreatePanelModal() {
    setEditingPanelId(null);
    setPanelJudgeDrafts([{ name: "" }]);
    setPanelModalOpen(true);
  }

  function openEditPanelModal(panel) {
    setEditingPanelId(panel.id);
    setPanelJudgeDrafts(
      (panel.judges || []).length
        ? panel.judges.map((j) => ({ id: j.id, name: j.name }))
        : [{ name: "" }]
    );
    setPanelModalOpen(true);
  }

  async function saveJudgePanel(e) {
    e.preventDefault();
    const rows = panelJudgeDrafts
      .map((row) => ({ id: row.id, name: String(row.name || "").trim() }))
      .filter((row) => row.name);
    if (!rows.length) {
      setError("Add at least one judge name.");
      return;
    }
    if (rows.length > MAX_JUDGES_PER_PANEL) {
      setError(`A panel can have at most ${MAX_JUDGES_PER_PANEL} judges.`);
      return;
    }
    await flash(async () => {
      if (editingPanelId) {
        const updated = await api.updateJudgePanel(editingPanelId, {
          judges: rows.map((r) => (r.id ? { id: r.id, name: r.name } : { name: r.name }))
        });
        setJudgePanels((cur) =>
          cur
            .map((p) => (p.id === updated.id ? updated : p))
            .sort((a, b) => a.serialNumber - b.serialNumber)
        );
        setNotice(`${updated.serialLabel} updated.`);
      } else {
        const created = await api.createJudgePanel({
          judges: rows.map((r) => ({ name: r.name }))
        });
        setJudgePanels((cur) =>
          [...cur, created].sort((a, b) => a.serialNumber - b.serialNumber)
        );
        setNotice(`${created.serialLabel} created.`);
      }
      setPanelModalOpen(false);
      setEditingPanelId(null);
      setPanelJudgeDrafts([{ name: "" }]);
      await loadCore();
    });
  }

  async function removeJudgePanel(panel) {
    if (
      !window.confirm(
        `Delete ${panel.serialLabel}? Teams using this panel will have scores cleared.`
      )
    ) {
      return;
    }
    await flash(async () => {
      await api.deleteJudgePanel(panel.id);
      setJudgePanels((cur) => cur.filter((p) => p.id !== panel.id));
      setNotice(`${panel.serialLabel} deleted.`);
      await loadCore();
    });
  }

  async function setTeamWinner(team, isWinner) {
    if (!team) return;
    if (isWinner) {
      if (
        !window.confirm(
          `Declare "${team.name}" as the Results Podium winner?\n\nAny previous winner will be cleared.`
        )
      ) {
        return;
      }
    } else if (
      !window.confirm(
        `Remove "${team.name}" from winner?\n\nThe Results Podium will go back to TBD.`
      )
    ) {
      return;
    }
    await flash(async () => {
      const updated = await api.updateTeamWinner(team.id, { isWinner });
      mergeTeamLocal(updated);
      if (isWinner) {
        setAllTeams((cur) =>
          cur.map((t) =>
            t.id === updated.id ? { ...t, ...updated } : { ...t, isWinner: false }
          )
        );
      }
      setSelectedTeam(updated);
      setNotice(
        isWinner
          ? `${updated.name} declared as winner — now on the Results Podium.`
          : `${updated.name} removed from winner — podium is TBD again.`
      );
      await loadCore();
    });
  }

  async function toggleResultsDeclared() {
    const next = !resultsDeclared;
    if (next) {
      if (
        !window.confirm(
          "Declare results on Ranked?\n\nStudents will see real scores and assigned judge panels."
        )
      ) {
        return;
      }
    } else if (
      !window.confirm(
        "Hide results on Ranked?\n\nStudents will see score 00 and no panel assigned."
      )
    ) {
      return;
    }
    await flash(async () => {
      const settings = await api.updateSettings({ resultsDeclared: next });
      setResultsDeclared(Boolean(settings?.resultsDeclared));
      setNotice(
        next
          ? "Results declared — Ranked now shows scores and panels."
          : "Results hidden — Ranked shows 00 and no panel."
      );
    });
  }

  async function downloadPresentation(teamId) {
    await flash(async () => {
      const data = await api.getTeamPresentationDownloadUrl(teamId);
      if (data?.downloadUrl) {
        window.open(data.downloadUrl, "_blank", "noopener,noreferrer");
      }
    });
  }

  async function resetTeamProblemStatement(team) {
    if (!team?.problemStatementId) return;
    if (
      !window.confirm(
        `Allow "${team.name}" to select a problem statement again?\n\nTheir current selection and uploaded PPT will be cleared. The team lead can pick a new brief on Challenges.`
      )
    ) {
      return;
    }
    await flash(async () => {
      const updated = await api.resetTeamProblemStatement(team.id);
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(`${team.name} can select a problem statement again.`);
      setSelectedTeamId(team.id);
      await loadCore();
    });
  }

  async function removeTeam(team) {
    if (!team) return;
    if (!window.confirm(`Delete team "${team.name}"? All members become lone wolves.`)) return;
    await flash(async () => {
      await api.deleteTeam(team.id);
      setAllTeams((cur) => cur.filter((t) => t.id !== team.id));
      setSelectedTeam((cur) => (cur?.id === team.id ? null : cur));
      setSelectedTeamId((cur) => (cur === team.id ? null : cur));
      setNotice(`Team ${team.name} deleted.`);
      await loadCore();
    });
  }

  async function removeMemberFromTeam(team, member) {
    if (!team || !member?.email) return;
    const isLead =
      member.role === "LEADER" || member.email === team.leader?.email;
    if (isLead) {
      setError("Cannot remove the team leader. Delete the team instead.");
      return;
    }
    if (
      !window.confirm(
        `Remove ${member.name} (${member.email}) from "${team.name}"?\n\nThey become a lone wolf. The team goes back to DRAFT so the leader can add someone and ask for approval again.`
      )
    ) {
      return;
    }
    await flash(async () => {
      const updated = await api.removeTeamMember(team.id, member.email);
      mergeTeamLocal(updated);
      setSelectedTeam(updated);
      setNotice(
        `Removed ${member.name}. Team is now ${updated.state || "DRAFT"} — leader can refill and resubmit.`
      );
      setTeamFilter(updated.state || "DRAFT");
      setSelectedTeamId(updated.id || team.id);
      await loadCore({ teamFilter: updated.state || "DRAFT" });
    });
  }

  async function removeUser(user) {
    if (!user || user.role === "ADMIN") return;
    if (
      !window.confirm(
        `Delete player "${user.name}" (${user.email})? This cannot be undone.`
      )
    ) {
      return;
    }
    await flash(async () => {
      await api.deleteUser(user.email);
      setNotice(`Deleted ${user.name}.`);
      await loadCore();
    });
  }

  async function postAnnouncement(event) {
    event.preventDefault();
    await flash(async () => {
      const created = await api.postAnnouncement(announcementForm);
      setAnnouncements((cur) => [created, ...cur]);
      setAnnouncementForm({ title: "", body: "", sendEmail: false });
      setNotice(
        created.sendEmail
          ? "Announcement posted, emailed, and pushed to all students."
          : "Announcement posted and pushed to all students."
      );
    });
  }

  async function postTheme(event) {
    event.preventDefault();
    await flash(async () => {
      const created = await api.createTheme(themeForm);
      setThemes((cur) => {
        const next = [created, ...cur.filter((t) => t.id !== created.id)];
        next.sort((a, b) => {
          const ra =
            a.category === "HARDWARE" ? 0 : a.category === "SOFTWARE" ? 1 : a.category === "MISC" ? 2 : 9;
          const rb =
            b.category === "HARDWARE" ? 0 : b.category === "SOFTWARE" ? 1 : b.category === "MISC" ? 2 : 9;
          if (ra !== rb) return ra - rb;
          return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name);
        });
        return next;
      });
      setSelectedThemeId(created.id);
      setThemeForm({ name: "", description: "", category: "HARDWARE" });
      setThemeModalOpen(false);
      setNotice(`Theme "${created.name}" saved as draft.`);
    });
  }

  async function postProblem(event) {
    event.preventDefault();
    if (!selectedThemeId) {
      setError("Select a theme first.");
      return;
    }
    await flash(async () => {
      const created = await api.createProblemStatement({
        ...problemForm,
        themeId: selectedThemeId
      });
      setProblems((cur) => [created, ...cur]);
      setProblemForm({ title: "", description: "" });
      setPsModalOpen(false);
      setNotice(`"${created.title}" saved as draft under this theme.`);
    });
  }

  async function applyPublishResult(result) {
    if (result.items?.length || result.themes?.length) {
      if (result.items?.length) {
        const byId = new Map(result.items.map((p) => [p.id, p]));
        setProblems((cur) => cur.map((p) => (byId.has(p.id) ? byId.get(p.id) : p)));
      }
      if (result.themes?.length) {
        const byId = new Map(result.themes.map((t) => [t.id, t]));
        setThemes((cur) => cur.map((t) => (byId.has(t.id) ? byId.get(t.id) : t)));
      }
      return;
    }
    if (result.id && result.name && result.category) {
      setThemes((cur) => cur.map((t) => (t.id === result.id ? { ...t, ...result } : t)));
      return;
    }
    if (result.id && result.title) {
      setProblems((cur) => cur.map((p) => (p.id === result.id ? { ...p, ...result } : p)));
      return;
    }
    await loadCore();
  }

  async function publishDrafts(scope) {
    const labels = {
      all: {
        empty: "No draft themes or problem statements to publish.",
        confirm: `Publish everything now?\n\n${draftThemeCount} theme(s) · ${draftProblemCount} problem statement(s)\n\nAll go live on Challenges together.`,
        done: (themeCount, psCount) =>
          `Published ${themeCount} theme(s) and ${psCount} problem statement(s).`
      },
      themes: {
        empty: "No draft themes to publish.",
        confirm: `Publish all ${draftThemeCount} draft theme(s)?\n\nProblem statements stay draft until you publish them separately.`,
        done: (themeCount) => `Published ${themeCount} theme(s). Problem statements unchanged.`
      },
      problemStatements: {
        empty: "No draft problem statements to publish.",
        confirm: `Publish all ${draftProblemCount} draft problem statement(s)?\n\nThemes stay as they are. Briefs under draft themes stay hidden on Challenges until their theme is live.`,
        done: (_t, psCount) => `Published ${psCount} problem statement(s).`
      }
    };
    const copy = labels[scope] || labels.all;
    const hasDrafts =
      scope === "themes"
        ? draftThemeCount > 0
        : scope === "problemStatements"
          ? draftProblemCount > 0
          : draftPublishCount > 0;
    if (!hasDrafts) {
      setError(copy.empty);
      return;
    }
    if (!window.confirm(copy.confirm)) return;
    await flash(async () => {
      const result = await api.publishProblemStatements(scope);
      const psCount = result.published ?? result.items?.length ?? 0;
      const themeCount = result.themesPublished ?? result.themes?.length ?? 0;
      await applyPublishResult(result);
      setNotice(
        psCount + themeCount > 0 ? copy.done(themeCount, psCount) : "No drafts were published."
      );
    });
  }

  async function publishOneTheme(theme) {
    if (!theme || theme.status === "LIVE") return;
    if (!window.confirm(`Publish theme "${theme.name}" now?`)) return;
    await flash(async () => {
      const updated = await api.publishTheme(theme.id);
      setThemes((cur) => cur.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)));
      if (theme.category === "MISC") {
        const ps = await api.getProblemStatements();
        setProblems(Array.isArray(ps) ? ps : []);
      }
      setNotice(
        theme.category === "MISC"
          ? `Theme "${updated.name}" and its brief are live.`
          : `Theme "${updated.name}" is live.`
      );
    });
  }

  async function publishOneProblem(ps) {
    if (!ps || ps.status === "LIVE") return;
    const parent = themes.find((t) => t.id === ps.themeId);
    const warn =
      parent && parent.status !== "LIVE"
        ? `\n\nNote: its theme "${parent.name}" is still draft, so this brief stays hidden on Challenges until the theme is published.`
        : "";
    if (!window.confirm(`Publish problem statement "${ps.code ? `${ps.code} — ` : ""}${ps.title}"?${warn}`)) return;
    await flash(async () => {
      const updated = await api.publishProblemStatement(ps.id);
      setProblems((cur) => cur.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
      setNotice(`"${updated.title}" is live.`);
    });
  }

  async function publishThemeDrafts(theme) {
    if (!theme) return;
    const drafts = problems.filter((p) => p.themeId === theme.id && p.status === "DRAFT");
    const themeDraft = theme.status === "DRAFT";
    if (!themeDraft && drafts.length === 0) {
      setError("Nothing draft under this theme.");
      return;
    }
    if (
      !window.confirm(
        `Publish for "${theme.name}"?\n\n${themeDraft ? "1 theme" : "Theme already live"} · ${drafts.length} draft problem statement(s)`
      )
    ) {
      return;
    }
    await flash(async () => {
      if (themeDraft) {
        const updatedTheme = await api.publishTheme(theme.id);
        setThemes((cur) =>
          cur.map((t) => (t.id === updatedTheme.id ? { ...t, ...updatedTheme } : t))
        );
      }
      const updatedList = [];
      for (const ps of drafts) {
        updatedList.push(await api.publishProblemStatement(ps.id));
      }
      if (updatedList.length) {
        const byId = new Map(updatedList.map((p) => [p.id, p]));
        setProblems((cur) => cur.map((p) => (byId.has(p.id) ? byId.get(p.id) : p)));
      }
      setNotice(
        `Published ${themeDraft ? "theme + " : ""}${updatedList.length} problem statement(s) for "${theme.name}".`
      );
    });
  }

  async function removeProblem(ps) {
    if (!window.confirm(`Delete problem statement "${ps.code ? `${ps.code} — ` : ""}${ps.title}"?`)) return;
    await flash(async () => {
      await api.deleteProblemStatement(ps.id);
      setProblems((cur) => cur.filter((p) => p.id !== ps.id));
      setNotice("Problem statement removed.");
    });
  }

  async function removeTheme(theme) {
    const nested = problems.filter((p) => p.themeId === theme.id).length;
    if (
      !window.confirm(
        `Delete theme "${theme.name}"?\n\nThis also deletes ${nested} nested problem statement(s) and clears any team selections for them.`
      )
    ) {
      return;
    }
    await flash(async () => {
      await api.deleteTheme(theme.id);
      setThemes((cur) => cur.filter((t) => t.id !== theme.id));
      setProblems((cur) => cur.filter((p) => p.themeId !== theme.id));
      setSelectedThemeId((cur) => (cur === theme.id ? null : cur));
      setNotice(`Theme "${theme.name}" deleted.`);
    });
  }

  return (
    <div className="ap-shell">
      <aside className="ap-nav">
        <div className="ap-brand">
          <span className="ap-brand-eyebrow">IAR SIH</span>
          <h1>Admin</h1>
          <p>Control console</p>
        </div>

        <nav className="ap-nav-list" aria-label="Admin sections">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ap-nav-item${section === item.id ? " is-active" : ""}`}
              onClick={() => setSection(item.id)}
            >
              <span className="ap-nav-label">{item.label}</span>
              <span className="ap-nav-hint">{item.hint}</span>
            </button>
          ))}
        </nav>

        <div className="ap-nav-meta">
          <div>
            <strong>{pendingCount}</strong>
            <span>Pending</span>
          </div>
          <div>
            <strong>{users.length}</strong>
            <span>Players</span>
          </div>
          <div>
            <strong>{approvedTeams.length}</strong>
            <span>Approved</span>
          </div>
        </div>

        <div className="ap-nav-session">
          <p className="ap-nav-session-email">{adminUser?.email || adminUser?.id || "Admin"}</p>
          <button type="button" className="ap-btn ap-btn--ghost ap-btn--sm" onClick={onSignOut}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="ap-main">
        <header className="ap-topbar">
            <div>
            <p className="ap-eyebrow">// {NAV.find((n) => n.id === section)?.hint}</p>
            <h2>{NAV.find((n) => n.id === section)?.label}</h2>
            </div>
          <div className="ap-topbar-actions">
                <button
                  type="button"
              className="ap-btn ap-btn--ghost"
              onClick={exportRosterExcel}
              disabled={loading || saving || exporting || exportingPpts}
              title="Download Excel with Teams, Lone Wolves, and Winning Teams"
            >
              {exporting ? "Exporting…" : "Export Excel"}
            </button>
            <button
              type="button"
              className="ap-btn ap-btn--ghost"
              onClick={exportAllPresentations}
              disabled={loading || saving || exporting || exportingPpts}
              title="Download a zip of every uploaded team PPT, named by team"
            >
              {exportingPpts ? "Exporting PPTs…" : "Export PPTs"}
            </button>
            <button type="button" className="ap-btn ap-btn--ghost" onClick={loadCore} disabled={loading || saving || exporting || exportingPpts}>
              Refresh
            </button>
            <label
              className={`ap-results-toggle${resultsDeclared ? " is-on" : ""}`}
              title={
                resultsDeclared
                  ? "Ranked shows scores and judge panels"
                  : "Ranked shows 00 and no panel until you declare"
              }
            >
              <span className="ap-results-toggle__copy">
                <span className="ap-results-toggle__label">Results declared</span>
                <span className="ap-results-toggle__state">{resultsDeclared ? "ON" : "OFF"}</span>
              </span>
              <input
                type="checkbox"
                checked={resultsDeclared}
                disabled={loading || saving || exporting || exportingPpts}
                onChange={() => {
                  void toggleResultsDeclared();
                }}
              />
              <span className="ap-results-toggle__track" aria-hidden="true" />
            </label>
          </div>
        </header>

        {error && <div className="ap-alert ap-alert--error">{error}</div>}
        {notice && <div className="ap-alert ap-alert--ok">{notice}</div>}

        {section === "teams" && (
          <div className="ap-grid ap-grid--teams">
            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Squad queue</h3>
                <div className="ap-chips">
                  {TEAM_FILTERS.map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`ap-chip${teamFilter === f ? " is-active" : ""}`}
                      onClick={() => setTeamFilter(f)}
                    >
                      {f}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
                <Empty>Loading teams…</Empty>
          ) : teams.length === 0 ? (
                <Empty>No teams in this filter.</Empty>
              ) : (
                <div className="ap-team-list">
                  {teams.map((team, index) => (
                <button
                  key={team.id}
                  type="button"
                      className={`ap-team-row${selectedTeamId === team.id ? " is-selected" : ""}`}
                  onClick={() => setSelectedTeamId(team.id)}
                >
                      <span className="ap-team-row-sr" aria-hidden="true">
                        {index + 1}
                      </span>
                      <div className="ap-team-row-main">
                    <strong>{team.name}</strong>
                    <small>{team.teamCode}</small>
                      </div>
                      <div className="ap-team-row-meta">
                  <span>
                    {team.memberCount}/{team.maxSize}
                  </span>
                    <StatusBadge state={team.state} />
                      </div>
                </button>
              ))}
            </div>
          )}
        </section>

            <section className="ap-panel ap-panel--detail">
              {detailLoading && selectedTeamId ? (
                <Empty>Loading team details…</Empty>
              ) : !selectedTeam ? (
                <Empty>Select a team to review.</Empty>
              ) : (
                <>
                  <div className="ap-detail-head">
                <div>
                      <p className="ap-eyebrow">Team lead · {selectedTeam.leader?.email}</p>
                  <h3>{selectedTeam.name}</h3>
                      <p className="ap-muted">
                        Code {selectedTeam.teamCode} · {selectedTeam.memberCount}/
                        {selectedTeam.maxSize} members
                      </p>
                </div>
                <StatusBadge state={selectedTeam.state} />
              </div>

                  <div className="ap-roster">
                    {(selectedTeam.members || []).map((m) => {
                      const isLead =
                        m.role === "LEADER" || m.email === selectedTeam.leader?.email;
                      return (
                        <div key={m.id || m.email} className="ap-roster-item">
                          <div className="ap-roster-item__main">
                            <strong>{m.name}</strong>
                    <span>
                              {m.email}
                              {isLead ? " · Lead" : ""}
                    </span>
                  </div>
                          {!isLead && (
                            <button
                              type="button"
                              className="ap-btn ap-btn--sm ap-btn--danger"
                              disabled={saving}
                              onClick={() => removeMemberFromTeam(selectedTeam, m)}
                              title="Remove from team (keeps their account)"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      );
                    })}
              </div>

              {selectedTeam.feedback && (
                    <div className="ap-feedback-stored">
                      <span className="ap-eyebrow">Stored feedback</span>
                  <p>{selectedTeam.feedback}</p>
                </div>
              )}

                  {selectedTeam.state === "PENDING" && (
                    <div className="ap-actions-block">
                      {!rejectMode ? (
                        <div className="ap-btn-row">
                          <button
                            type="button"
                            className="ap-btn ap-btn--cyan"
                            disabled={saving}
                            onClick={() => approveTeam(selectedTeam)}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="ap-btn ap-btn--danger"
                            disabled={saving}
                            onClick={() => setRejectMode(true)}
                          >
                            Disapprove
                          </button>
                        </div>
                      ) : (
                        <div className="ap-reject-box">
                          <label className="ap-field">
                            <span>Feedback for team leader (required)</span>
                <textarea
                  value={feedback}
                              onChange={(e) => setFeedback(e.target.value)}
                              placeholder="Explain what to fix before re-submitting…"
                              rows={4}
                />
              </label>
                          <div className="ap-btn-row">
                            <button
                              type="button"
                              className="ap-btn ap-btn--danger"
                              disabled={saving}
                              onClick={() => rejectTeam(selectedTeam)}
                            >
                              Confirm reject
                            </button>
                            <button
                              type="button"
                              className="ap-btn ap-btn--ghost"
                              disabled={saving}
                              onClick={() => {
                                setRejectMode(false);
                                setFeedback("");
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedTeam.state === "APPROVED" && (
                    <div className="ap-approved-block">
                      <TeamSubmissionPanel
                        team={selectedTeam}
                        problems={problems}
                        saving={saving}
                        onDownloadPpt={downloadPresentation}
                        showChange
                        onChangePs={resetTeamProblemStatement}
                      />
                      <div className="ap-score-inline">
                        <TeamJudgeScoring
                          team={selectedTeam}
                          panels={judgePanels}
                          drafts={judgeScoreDrafts}
                          saving={saving}
                          onAssignPanel={assignTeamPanel}
                          onDraftChange={setJudgeDraft}
                          onSaveScores={saveJudgeScores}
                        />
                      </div>
                    </div>
                  )}

                  {selectedTeam.state !== "APPROVED" && (
                    <TeamSubmissionPanel
                      team={selectedTeam}
                      problems={problems}
                      saving={saving}
                      onDownloadPpt={downloadPresentation}
                    />
                  )}

                <button
                  type="button"
                    className="ap-btn ap-btn--ghost ap-btn--danger-text"
                    disabled={saving}
                    onClick={() => removeTeam(selectedTeam)}
                  >
                    Delete team
                </button>
                </>
              )}
            </section>
          </div>
        )}

        {section === "players" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head ap-panel-head--wrap">
              <h3>Registered players</h3>
              <div className="ap-toolbar">
                <div className="ap-chips">
                  {ROLE_FILTERS.map((r) => (
                <button
                      key={r}
                  type="button"
                      className={`ap-chip${roleFilter === r ? " is-active" : ""}`}
                      onClick={() => setRoleFilter(r)}
                >
                      {r}
                </button>
                  ))}
              </div>
                <div className="ap-chips" aria-label="Sort players">
                  {PLAYER_SORTS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`ap-chip${playerSort === s.id ? " is-active" : ""}`}
                      onClick={() => setPlayerSort(s.id)}
                    >
                      {s.label}
              </button>
                  ))}
            </div>
                <form
                  className="ap-search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    loadCore();
                  }}
                >
                  <input
                    value={userQuery}
                    onChange={(e) => setUserQuery(e.target.value)}
                    placeholder="Search name, email, branch"
                  />
                  <button type="submit" className="ap-btn">
                    Search
                  </button>
                </form>
              </div>
            </div>

            {loading ? (
              <Empty>Loading players…</Empty>
            ) : sortedUsers.length === 0 ? (
              <Empty>No players match.</Empty>
            ) : (
              <div className="ap-table-wrap">
                <table className="ap-table">
                  <thead>
                    <tr>
                      <th className="ap-table-sr">Sr. No.</th>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Gender</th>
                      <th>Branch</th>
                      <th>Sem</th>
                      <th>Team</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {sortedUsers.map((user, index) => (
                      <tr key={user.email}>
                        <td className="ap-table-sr">{index + 1}</td>
                        <td>
                          <strong>{user.name}</strong>
                        </td>
                        <td>{user.email}</td>
                        <td>
                          <RoleBadge role={user.role} />
                        </td>
                        <td>{user.gender || "—"}</td>
                        <td>{user.branch || user.dept || "—"}</td>
                        <td>{user.sem ?? "—"}</td>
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
                        <td>
                          {user.role !== "ADMIN" && (
                            <button
                              type="button"
                              className="ap-btn ap-btn--sm ap-btn--danger"
                              disabled={saving}
                              onClick={() => removeUser(user)}
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {section === "announcements" && (
          <div className="ap-grid ap-grid--split">
            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Compose</h3>
              </div>
              <form className="ap-form" onSubmit={postAnnouncement}>
                <label className="ap-field">
                  <span>Title</span>
                  <input
                    value={announcementForm.title}
                    onChange={(e) =>
                      setAnnouncementForm((f) => ({ ...f, title: e.target.value }))
                    }
                    placeholder="Sprint update"
                    required
                    minLength={3}
                  />
                </label>
                <label className="ap-field">
                  <span>Body</span>
                  <textarea
                    value={announcementForm.body}
                    onChange={(e) =>
                      setAnnouncementForm((f) => ({ ...f, body: e.target.value }))
                    }
                    placeholder="Shared with every student as an in-app notification…"
                    required
                    minLength={5}
                    rows={6}
                  />
                </label>
                <label className="ap-check">
                  <input
                    type="checkbox"
                    checked={announcementForm.sendEmail}
                    onChange={(e) =>
                      setAnnouncementForm((f) => ({ ...f, sendEmail: e.target.checked }))
                    }
                  />
                  <span>Also email all students</span>
                </label>
                <button type="submit" className="ap-btn ap-btn--cyan" disabled={saving}>
                  Post to all students
                </button>
              </form>
            </section>

            <section className="ap-panel">
              <div className="ap-panel-head">
                <h3>Recent posts</h3>
              </div>
              <div className="ap-feed">
                {announcements.length === 0 ? (
                  <Empty>No announcements yet.</Empty>
                ) : (
                  announcements.map((a) => (
                    <article key={a.id} className="ap-feed-card">
                      <div className="ap-feed-meta">
                        <strong>{a.title}</strong>
                        <span>{formatDate(a.createdAt)}</span>
                      </div>
                      <p>{a.body}</p>
                      <small>
                        {a.postedByEmail}
                        {a.sendEmail || a.emailSentAt ? " · Emailed" : " · In-app"}
                      </small>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {section === "scores" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head">
            <div>
                <h3>Approved teams</h3>
                <p className="ap-muted">
                  Assign a judge panel, enter 0–{JUDGE_SCORE_MAX} per judge. Total feeds the student
                  Ranked page.
                </p>
            </div>
          </div>
            {loading ? (
              <Empty>Loading…</Empty>
            ) : approvedTeams.length === 0 ? (
              <Empty>No approved teams yet.</Empty>
            ) : (
              <div className="ap-score-grid">
                {approvedTeams
                  .slice()
                  .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name))
                  .map((team) => {
                    const psMeta = problemStatementMeta(team, problems);
                    return (
                    <div key={team.id} className="ap-score-card">
                      <div className="ap-score-card-main">
                        <strong>{team.name}</strong>
                        <small>
                          {team.teamCode} · {team.memberCount}/{team.maxSize} · Lead{" "}
                          {team.leader?.name || team.leader?.email}
                        </small>
                        <div className="ap-score-card-submission">
                          {psMeta ? (
                  <span>
                              {psMeta.code || `PS #${psMeta.num}`} · {psMeta.title}
                  </span>
                          ) : (
                            <span className="ap-muted">No problem statement selected</span>
                          )}
                          {team.presentation ? (
                            <button
                              type="button"
                              className="ap-btn ap-btn--sm ap-btn--ghost"
                              disabled={saving}
                              onClick={() => downloadPresentation(team.id)}
                            >
                              Open PPT · {team.presentation.fileName}
                            </button>
                          ) : (
                            <span className="ap-muted">No PPT uploaded</span>
                          )}
                </div>
                      </div>
                      <TeamJudgeScoring
                        team={team}
                        panels={judgePanels}
                        drafts={judgeScoreDrafts}
                        saving={saving}
                        onAssignPanel={assignTeamPanel}
                        onDraftChange={setJudgeDraft}
                        onSaveScores={saveJudgeScores}
                      />
                    </div>
                    );
                  })}
              </div>
            )}
          </section>
        )}

        {section === "panels" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head">
              <div>
                <h3>Judge panels</h3>
                <p className="ap-muted">
                  Create panels with up to {MAX_JUDGES_PER_PANEL} judges. Serial numbers are used when
                  scoring teams.
                </p>
              </div>
              <button
                type="button"
                className="ap-btn ap-btn--cyan"
                disabled={saving}
                onClick={openCreatePanelModal}
              >
                Add judge panel
              </button>
            </div>
            {loading ? (
              <Empty>Loading…</Empty>
            ) : judgePanels.length === 0 ? (
              <Empty>No judge panels yet. Add one to start scoring.</Empty>
            ) : (
              <div className="ap-panel-grid">
                {judgePanels.map((panel) => (
                  <article key={panel.id} className="ap-feed-card">
                    <div className="ap-feed-meta">
                      <div className="ap-feed-title-row">
                        <span className="ap-ps-code">
                          {panel.serialLabel ||
                            `Panel ${String(panel.serialNumber).padStart(2, "0")}`}
                        </span>
                        <strong>
                          {panel.judges?.length || 0} judge
                          {(panel.judges?.length || 0) === 1 ? "" : "s"}
                        </strong>
                      </div>
                      <div className="ap-inline-actions">
                        <button
                          type="button"
                          className="ap-btn ap-btn--sm ap-btn--ghost"
                          disabled={saving}
                          onClick={() => openEditPanelModal(panel)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="ap-btn ap-btn--sm ap-btn--danger"
                          disabled={saving}
                          onClick={() => removeJudgePanel(panel)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <ol className="ap-judge-list">
                      {(panel.judges || []).map((j, i) => (
                        <li key={j.id}>
                          <span className="ap-muted">{i + 1}.</span> {j.name}
                        </li>
                      ))}
                    </ol>
                  </article>
              ))}
            </div>
          )}
        </section>
        )}

        {section === "winners" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head">
            <div>
                <h3>Results podium winner</h3>
                <p className="ap-muted">
                  Declare one approved team as winner. Their roster and name appear on the student
                  Ranked Results Podium. Remove winner to restore TBD.
                </p>
            </div>
          </div>
            {loading ? (
              <Empty>Loading…</Empty>
            ) : approvedTeams.length === 0 ? (
              <Empty>No approved teams yet.</Empty>
            ) : (
              <div className="ap-score-grid">
                {approvedTeams
                  .slice()
                  .sort((a, b) => {
                    if (Boolean(a.isWinner) !== Boolean(b.isWinner)) {
                      return a.isWinner ? -1 : 1;
                    }
                    return (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name);
                  })
                  .map((team) => (
                    <div
                      key={team.id}
                      className={`ap-score-card${team.isWinner ? " ap-score-card--winner" : ""}`}
                    >
                      <div className="ap-score-card-main">
                        <strong>
                          {team.name}
                          {team.isWinner ? " · Winner" : ""}
                        </strong>
                        <small>
                          {team.teamCode} · {team.memberCount}/{team.maxSize} · Lead{" "}
                          {team.leader?.name || team.leader?.email} · Score{" "}
                          {team.scoreLabel ?? String(team.score ?? 0).padStart(2, "0")}
                        </small>
                      </div>
                      <div className="ap-score-row">
                        {team.isWinner ? (
                          <button
                            type="button"
                            className="ap-btn ap-btn--danger"
                            disabled={saving}
                            onClick={() => setTeamWinner(team, false)}
                          >
                            Remove winner
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="ap-btn ap-btn--cyan"
                            disabled={saving}
                            onClick={() => setTeamWinner(team, true)}
                          >
                            Declare as winner
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </section>
        )}

        {section === "problems" && (
          <div className="ap-grid ap-grid--split">
            <section className="ap-panel">
              <div className="ap-panel-head ap-panel-head--wrap">
                <div>
                  <h3>Themes</h3>
                  <p className="ap-muted">
                    Publish themes first, then problem statements — or publish everything at once.
                  </p>
                </div>
                <div className="ap-inline-actions">
                  <button
                    type="button"
                    className="ap-btn ap-btn--ghost"
                    disabled={saving}
                    onClick={() => {
                      setThemeForm({ name: "", description: "", category: "HARDWARE" });
                      setThemeModalOpen(true);
                    }}
                  >
                    Add theme
                  </button>
                  <button
                    type="button"
                    className="ap-btn ap-btn--ghost"
                    disabled={saving || draftThemeCount === 0}
                    onClick={() => publishDrafts("themes")}
                  >
                    Publish themes
                  </button>
                  <button
                    type="button"
                    className="ap-btn ap-btn--ghost"
                    disabled={saving || draftProblemCount === 0}
                    onClick={() => publishDrafts("problemStatements")}
                  >
                    Publish problem statements
                  </button>
                  <button
                    type="button"
                    className="ap-btn ap-btn--cyan"
                    disabled={saving || draftPublishCount === 0}
                    onClick={() => publishDrafts("all")}
                  >
                    Publish all
                  </button>
                </div>
              </div>

              <p className="ap-muted ap-theme-stats">
                {draftThemeCount} draft theme · {draftProblemCount} draft PS ·{" "}
                {themes.filter((t) => t.status === "LIVE").length} live theme ·{" "}
                {problems.filter((p) => p.status === "LIVE").length} live PS
              </p>

              {themes.length === 0 ? (
                <Empty>No themes yet. Add a Hardware or Software theme to start.</Empty>
              ) : (
                <div className="ap-theme-groups">
                  {[
                    { key: "HARDWARE", label: "Hardware", list: hardwareThemes, tone: "is-hw" },
                    { key: "SOFTWARE", label: "Software", list: softwareThemes, tone: "is-sw" },
                    {
                      key: "MISC",
                      label: "Misc — Student Innovation",
                      list: miscThemes,
                      tone: "is-misc"
                    }
                  ].map((group) => (
                    <div key={group.key} className="ap-theme-group">
                      <div className={`ap-theme-group-label ${group.tone}`}>
                        {group.label}
                      </div>
                      {group.list.length === 0 ? (
                        <p className="ap-muted">No {group.label.toLowerCase()} themes.</p>
                      ) : (
                        <div className="ap-theme-list">
                          {group.list.map((theme) => {
                            const count = problems.filter((p) => p.themeId === theme.id).length;
                            return (
                              <button
                                type="button"
                                key={theme.id}
                                className={`ap-theme-row${
                                  selectedThemeId === theme.id ? " is-active" : ""
                                }`}
                                onClick={() => setSelectedThemeId(theme.id)}
                              >
                                <div className="ap-theme-row-main">
                                  <strong>{theme.name}</strong>
                                  <StatusBadge
                                    state={theme.status === "DRAFT" ? "DRAFT" : "LIVE"}
                                  />
                                </div>
                                <span className="ap-muted">
                                  {theme.category === "MISC"
                                    ? "Direct brief (select on Challenges)"
                                    : `${count} problem statement(s)`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="ap-panel">
              {selectedTheme ? (
                <>
                  <div className="ap-panel-head ap-panel-head--wrap">
                    <div>
                      <span
                        className={`ap-theme-chip ${
                          selectedTheme.category === "HARDWARE"
                            ? "is-hw"
                            : selectedTheme.category === "SOFTWARE"
                              ? "is-sw"
                              : "is-misc"
                        }`}
                      >
                        {selectedTheme.category === "MISC"
                          ? "MISC — STUDENT INNOVATION"
                          : selectedTheme.category}
                      </span>
                      <h3>{selectedTheme.name}</h3>
                      <p className="ap-muted">
                        {selectedTheme.category === "MISC"
                          ? "This theme is the brief. Students select it directly on Challenges — no nested problem statements."
                          : "Open Add to create a problem statement under this theme."}
                      </p>
                      {selectedTheme.description ? (
                        <p className="ap-theme-desc">{selectedTheme.description}</p>
                      ) : null}
                    </div>
                    <div className="ap-inline-actions">
                      {selectedTheme.category !== "MISC" && (
                        <button
                          type="button"
                          className="ap-btn"
                          disabled={saving}
                          onClick={() => {
                            setProblemForm({ title: "", description: "" });
                            setPsModalOpen(true);
                          }}
                        >
                          Add problem statement
                        </button>
                      )}
                      {selectedTheme.status === "DRAFT" && (
                        <button
                          type="button"
                          className="ap-btn ap-btn--cyan"
                          disabled={saving}
                          onClick={() => publishOneTheme(selectedTheme)}
                        >
                          Publish theme
                        </button>
                      )}
                      {selectedTheme.category !== "MISC" && (
                        <button
                          type="button"
                          className="ap-btn ap-btn--ghost"
                          disabled={
                            saving ||
                            (selectedTheme.status !== "DRAFT" &&
                              !themeProblems.some((p) => p.status === "DRAFT"))
                          }
                          onClick={() => publishThemeDrafts(selectedTheme)}
                        >
                          Publish theme drafts
                        </button>
                      )}
                      <button
                        type="button"
                        className="ap-btn ap-btn--sm ap-btn--danger"
                        disabled={saving}
                        onClick={() => removeTheme(selectedTheme)}
                      >
                        Delete theme
                      </button>
                    </div>
                  </div>

                  <div className="ap-feed">
                    {selectedTheme.category === "MISC" ? (
                      themeProblems.length === 0 ? (
                        <Empty>
                          Linked brief missing. Delete and re-add this Misc theme so the selectable
                          brief is created.
                        </Empty>
                      ) : (
                        themeProblems.map((ps) => (
                          <article key={ps.id} className="ap-feed-card">
                            <div className="ap-feed-meta">
                              <div className="ap-feed-title-row">
                                {ps.code && <span className="ap-ps-code">{ps.code}</span>}
                                <strong>Linked brief (auto)</strong>
                                <StatusBadge state={ps.status === "DRAFT" ? "DRAFT" : "LIVE"} />
                              </div>
                            </div>
                            <p>{ps.description}</p>
                            <small>
                              <span className="ap-ps-select-count">
                                {Number(ps.selectedByTeamsCount) || 0} team
                                {(Number(ps.selectedByTeamsCount) || 0) === 1 ? "" : "s"} selected
                              </span>
                              {" · "}
                              Publishes with the theme · {formatDate(ps.createdAt)}
                              {ps.status === "LIVE" && ps.publishedAt
                                ? ` · Live ${formatDate(ps.publishedAt)}`
                                : ""}
                            </small>
                          </article>
                        ))
                      )
                    ) : themeProblems.length === 0 ? (
                      <Empty>No problem statements in this theme yet.</Empty>
                    ) : (
                      themeProblems.map((ps) => (
                        <article key={ps.id} className="ap-feed-card">
                          <div className="ap-feed-meta">
                            <div className="ap-feed-title-row">
                              {ps.code && <span className="ap-ps-code">{ps.code}</span>}
                              <strong>{ps.title}</strong>
                              <StatusBadge state={ps.status === "DRAFT" ? "DRAFT" : "LIVE"} />
                            </div>
                            <div className="ap-inline-actions">
                              {ps.status === "DRAFT" && (
                                <button
                                  type="button"
                                  className="ap-btn ap-btn--sm ap-btn--cyan"
                                  disabled={saving}
                                  onClick={() => publishOneProblem(ps)}
                                >
                                  Publish
                                </button>
                              )}
                              <button
                                type="button"
                                className="ap-btn ap-btn--sm ap-btn--danger"
                                disabled={saving}
                                onClick={() => removeProblem(ps)}
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                          <p>{ps.description}</p>
                          <small>
                            <span className="ap-ps-select-count">
                              {Number(ps.selectedByTeamsCount) || 0} team
                              {(Number(ps.selectedByTeamsCount) || 0) === 1 ? "" : "s"} selected
                            </span>
                            {" · "}
                            {ps.postedByEmail} · {formatDate(ps.createdAt)}
                            {ps.status === "LIVE" && ps.publishedAt
                              ? ` · Live ${formatDate(ps.publishedAt)}`
                              : ""}
                          </small>
                        </article>
                      ))
                    )}
                  </div>
                </>
              ) : (
                <Empty>Select a theme to manage its problem statements.</Empty>
              )}
            </section>
          </div>
        )}

        {section === "system" && (
          <section className="ap-panel ap-panel--full">
            <div className="ap-panel-head ap-panel-head--wrap">
              <div>
                <h3>Live ops</h3>
                <p className="ap-muted">
                  Process-local metrics for this API instance. Online users = unique emails;
                  WS clients = open sockets (tabs/devices). Auto-refreshes every 5s.
                </p>
              </div>
              <div className="ap-inline-actions">
                <button
                  type="button"
                  className="ap-btn ap-btn--ghost"
                  onClick={loadSystemStatus}
                  disabled={systemStatusLoading}
                >
                  {systemStatusLoading ? "Refreshing…" : "Refresh"}
                </button>
              </div>
            </div>

            {systemStatusError && (
              <div className="ap-alert ap-alert--error">{systemStatusError}</div>
            )}

            {!systemStatus && !systemStatusError ? (
              <Empty>Loading system status…</Empty>
            ) : systemStatus ? (
              <>
                <div className="ap-metric-grid">
                  <article className="ap-metric-card">
                    <span className="ap-metric-label">Online users</span>
                    <strong className="ap-metric-value">
                      {systemStatus.websocket?.onlineUsers ?? 0}
                    </strong>
                    <span className="ap-metric-hint">Unique emails</span>
                  </article>
                  <article className="ap-metric-card">
                    <span className="ap-metric-label">Requests / min</span>
                    <strong className="ap-metric-value">
                      {systemStatus.http?.requestsPerMin ?? 0}
                    </strong>
                    <span className="ap-metric-hint">Last 60s · /health excluded</span>
                  </article>
                  <article className="ap-metric-card">
                    <span className="ap-metric-label">WS clients</span>
                    <strong className="ap-metric-value">
                      {systemStatus.websocket?.clients ?? 0}
                    </strong>
                    <span className="ap-metric-hint">Open sockets</span>
                  </article>
                  <article className="ap-metric-card">
                    <span className="ap-metric-label">CPU %</span>
                    <strong className="ap-metric-value">
                      {systemStatus.process?.cpuPercentApprox ?? "—"}
                    </strong>
                    <span className="ap-metric-hint">
                      Load {systemStatus.host?.loadAvg1 ?? "—"}
                    </span>
                  </article>
                  <article className="ap-metric-card">
                    <span className="ap-metric-label">RAM</span>
                    <strong className="ap-metric-value">
                      {systemStatus.process?.rssMb ?? "—"}
                      <span className="ap-metric-unit"> MB rss</span>
                    </strong>
                    <span className="ap-metric-hint">
                      Host free {systemStatus.host?.freememMb ?? "—"} /{" "}
                      {systemStatus.host?.totalmemMb ?? "—"} MB
                    </span>
                  </article>
                  <article className="ap-metric-card">
                    <span className="ap-metric-label">Uptime</span>
                    <strong className="ap-metric-value">
                      {formatUptime(systemStatus.uptimeSec)}
                    </strong>
                    <span className="ap-metric-hint">
                      Since {formatDate(systemStatus.startedAt)}
                    </span>
                  </article>
                </div>

                <div className="ap-system-meta">
                  <p className="ap-muted">
                    Host <code>{systemStatus.host?.hostname || "—"}</code> · PID{" "}
                    <code>{systemStatus.process?.pid ?? "—"}</code> ·{" "}
                    <code>{systemStatus.process?.node || "—"}</code>
                    {" · "}
                    Lifetime HTTP {systemStatus.http?.total ?? 0}
                    {" · "}
                    avg {systemStatus.http?.avgMs ?? 0}ms
                    {" · "}
                    2xx {systemStatus.http?.byStatus?.["2xx"] ?? 0} / 4xx{" "}
                    {systemStatus.http?.byStatus?.["4xx"] ?? 0} / 5xx{" "}
                    {systemStatus.http?.byStatus?.["5xx"] ?? 0}
                    {" · "}
                    /health hits {systemStatus.http?.healthHits ?? 0}
                    {" · "}
                    heap {systemStatus.process?.heapUsedMb ?? "—"} /{" "}
                    {systemStatus.process?.heapTotalMb ?? "—"} MB
                  </p>
                </div>

                <div className="ap-network-block">
                  <div className="ap-panel-head">
                    <div>
                      <h3>Network</h3>
                      <p className="ap-muted">
                        EC2 = live host NIC on the API instance. Amplify = CloudWatch CDN
                        traffic (last {systemStatus.network?.amplify?.windowMinutes ?? 60}m).
                      </p>
                    </div>
                  </div>
                  <div className="ap-network-grid">
                    <article className="ap-network-card">
                      <header className="ap-network-card-head">
                        <h4>EC2</h4>
                        <span className="ap-muted">
                          {systemStatus.network?.ec2?.iface
                            ? systemStatus.network.ec2.iface
                            : systemStatus.network?.ec2?.source || "—"}
                        </span>
                      </header>
                      <div className="ap-metric-grid ap-metric-grid--compact">
                        <div className="ap-metric-card">
                          <span className="ap-metric-label">Inbound</span>
                          <strong className="ap-metric-value">
                            {formatMbps(systemStatus.network?.ec2?.inboundMbps)}
                          </strong>
                          <span className="ap-metric-hint">
                            Total {formatBytes(systemStatus.network?.ec2?.inboundBytesTotal)}
                          </span>
                        </div>
                        <div className="ap-metric-card">
                          <span className="ap-metric-label">Outbound</span>
                          <strong className="ap-metric-value">
                            {formatMbps(systemStatus.network?.ec2?.outboundMbps)}
                          </strong>
                          <span className="ap-metric-hint">
                            Total {formatBytes(systemStatus.network?.ec2?.outboundBytesTotal)}
                          </span>
                        </div>
                      </div>
                      {systemStatus.network?.ec2?.note && (
                        <p className="ap-muted ap-network-note">{systemStatus.network.ec2.note}</p>
                      )}
                    </article>

                    <article className="ap-network-card">
                      <header className="ap-network-card-head">
                        <h4>Amplify</h4>
                        <span className="ap-muted">
                          {systemStatus.network?.amplify?.source === "cloudwatch"
                            ? "CloudWatch"
                            : systemStatus.network?.amplify?.source || "—"}
                        </span>
                      </header>
                      <div className="ap-metric-grid ap-metric-grid--compact">
                        <div className="ap-metric-card">
                          <span className="ap-metric-label">Inbound</span>
                          <strong className="ap-metric-value">
                            {formatMbps(systemStatus.network?.amplify?.inboundMbpsAvg)}
                          </strong>
                          <span className="ap-metric-hint">
                            Window {formatBytes(systemStatus.network?.amplify?.inboundBytes)}
                          </span>
                        </div>
                        <div className="ap-metric-card">
                          <span className="ap-metric-label">Outbound</span>
                          <strong className="ap-metric-value">
                            {formatMbps(systemStatus.network?.amplify?.outboundMbpsAvg)}
                          </strong>
                          <span className="ap-metric-hint">
                            Window {formatBytes(systemStatus.network?.amplify?.outboundBytes)}
                          </span>
                        </div>
                      </div>
                      {systemStatus.network?.amplify?.note && (
                        <p className="ap-muted ap-network-note">{systemStatus.network.amplify.note}</p>
                      )}
                      {systemStatus.network?.amplify?.error && (
                        <p className="ap-alert ap-alert--error ap-network-note">
                          {systemStatus.network.amplify.error}
                        </p>
                      )}
                      {(systemStatus.network?.amplify?.distributionId ||
                        systemStatus.network?.amplify?.amplifyAppId) && (
                        <p className="ap-muted ap-network-note">
                          {systemStatus.network.amplify.distributionId
                            ? `Dist ${systemStatus.network.amplify.distributionId}`
                            : `App ${systemStatus.network.amplify.amplifyAppId}`}
                          {systemStatus.network.amplify.fetchedAt
                            ? ` · fetched ${formatDate(systemStatus.network.amplify.fetchedAt)}`
                            : ""}
                        </p>
                      )}
                    </article>
                  </div>
                </div>

                <div className="ap-online-block">
                  <div className="ap-panel-head">
                    <h3>Online emails</h3>
                    <span className="ap-muted">
                      {(systemStatus.websocket?.onlineEmails || []).length} listed
                      {systemStatus.websocket?.onlineUsers > 200 ? " (capped at 200)" : ""}
                    </span>
                  </div>
                  {(systemStatus.websocket?.onlineEmails || []).length === 0 ? (
                    <Empty>No connected users right now.</Empty>
                  ) : (
                    <ul className="ap-online-list">
                      {(systemStatus.websocket?.onlineEmails || []).map((email) => (
                        <li key={email}>{email}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            ) : null}
          </section>
        )}

        {themeModalOpen && (
          <div className="ap-modal-overlay" role="dialog" aria-modal="true">
            <div className="ap-modal ap-modal--wide">
              <div className="ap-modal-head">
                <h3>Add theme</h3>
                <button
                  type="button"
                  className="ap-btn ap-btn--sm ap-btn--ghost"
                  onClick={() => setThemeModalOpen(false)}
                >
                  Close
                </button>
              </div>
              <form className="ap-form" onSubmit={postTheme}>
                <label className="ap-field">
                  <span>Category</span>
                  <select
                    value={themeForm.category}
                    onChange={(e) =>
                      setThemeForm((f) => ({ ...f, category: e.target.value }))
                    }
                    required
                  >
                    <option value="HARDWARE">Hardware</option>
                    <option value="SOFTWARE">Software</option>
                    <option value="MISC">Misc — Student Innovation</option>
                  </select>
                </label>
                <label className="ap-field">
                  <span>Theme name</span>
              <input
                    value={themeForm.name}
                    onChange={(e) => setThemeForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Smart Automation"
                    required
                    minLength={2}
                  />
                </label>
                <label className="ap-field">
                  <span>
                    {themeForm.category === "MISC" ? "Brief (required)" : "Description"}
                  </span>
                  <textarea
                    value={themeForm.description}
                    onChange={(e) =>
                      setThemeForm((f) => ({ ...f, description: e.target.value }))
                    }
                    placeholder={
                      themeForm.category === "MISC"
                        ? "Full student-innovation brief — students select this theme directly…"
                        : "Short overview of this theme (optional)…"
                    }
                    rows={themeForm.category === "MISC" ? 10 : 5}
                    maxLength={8000}
                    required={themeForm.category === "MISC"}
                    minLength={themeForm.category === "MISC" ? 10 : undefined}
              />
            </label>
                <button type="submit" className="ap-btn ap-btn--cyan" disabled={saving}>
                  Save theme as draft
                </button>
              </form>
            </div>
          </div>
        )}

        {psModalOpen && selectedTheme && (
          <div className="ap-modal-overlay" role="dialog" aria-modal="true">
            <div className="ap-modal ap-modal--wide">
              <div className="ap-modal-head">
                <div>
                  <h3>Add problem statement</h3>
                  <p className="ap-muted">
                    Theme: {selectedTheme.name} ({selectedTheme.category}) · ID auto-assigned
                    (PS-{selectedTheme.category === "SOFTWARE" ? "SW" : selectedTheme.category === "MISC" ? "MISC" : "HW"}-###)
                  </p>
                </div>
                <button
                  type="button"
                  className="ap-btn ap-btn--sm ap-btn--ghost"
                  onClick={() => setPsModalOpen(false)}
                >
                  Close
                </button>
              </div>
              <form className="ap-form" onSubmit={postProblem}>
                <label className="ap-field">
                  <span>Title</span>
                  <input
                    value={problemForm.title}
                    onChange={(e) => setProblemForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="PS title"
                    required
                    minLength={3}
                  />
                </label>
                <label className="ap-field">
                  <span>Full problem statement</span>
              <textarea
                    value={problemForm.description}
                    onChange={(e) =>
                      setProblemForm((f) => ({ ...f, description: e.target.value }))
                    }
                    placeholder="Paste the full brief…"
                    required
                    minLength={10}
                    rows={12}
              />
            </label>
                <button type="submit" className="ap-btn ap-btn--cyan" disabled={saving}>
                  Save as draft
            </button>
          </form>
            </div>
          </div>
        )}

        {panelModalOpen && (
          <div className="ap-modal-overlay" role="dialog" aria-modal="true">
            <div className="ap-modal">
              <div className="ap-modal-head">
                <div>
                  <h3>{editingPanelId ? "Edit judge panel" : "Add judge panel"}</h3>
                  <p className="ap-muted">
                    Up to {MAX_JUDGES_PER_PANEL} judges. Serial number is assigned automatically.
                  </p>
                </div>
                <button
                  type="button"
                  className="ap-btn ap-btn--sm ap-btn--ghost"
                  onClick={() => {
                    setPanelModalOpen(false);
                    setEditingPanelId(null);
                  }}
                >
                  Close
                </button>
              </div>
              <form className="ap-form" onSubmit={saveJudgePanel}>
                {panelJudgeDrafts.map((row, index) => (
                  <label key={row.id || `new-${index}`} className="ap-field">
                    <span>Judge {index + 1}</span>
                    <div className="ap-judge-field-row">
                      <input
                        value={row.name}
                        onChange={(e) =>
                          setPanelJudgeDrafts((cur) =>
                            cur.map((r, i) => (i === index ? { ...r, name: e.target.value } : r))
                          )
                        }
                        placeholder="Judge full name"
                        required
                        minLength={2}
                      />
                      {panelJudgeDrafts.length > 1 && (
                        <button
                          type="button"
                          className="ap-btn ap-btn--sm ap-btn--ghost"
                          onClick={() =>
                            setPanelJudgeDrafts((cur) => cur.filter((_, i) => i !== index))
                          }
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </label>
                ))}
                {panelJudgeDrafts.length < MAX_JUDGES_PER_PANEL && (
                  <button
                    type="button"
                    className="ap-btn ap-btn--sm ap-btn--ghost"
                    onClick={() => setPanelJudgeDrafts((cur) => [...cur, { name: "" }])}
                  >
                    Add member
                  </button>
                )}
                <button type="submit" className="ap-btn ap-btn--cyan" disabled={saving}>
                  {editingPanelId ? "Save panel" : "Create panel"}
                </button>
              </form>
          </div>
          </div>
        )}
    </main>
    </div>
  );
}
