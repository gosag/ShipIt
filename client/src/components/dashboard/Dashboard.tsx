import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  Circle,
  Clock3,
  FolderKanban,
  Layers3,
  Loader2,
  MessageSquare,
  Plus,
  RotateCw,
  Users,
  X,
} from "lucide-react";
import { api } from "../../axios";
import socket from "../../../socket";
import "./dashboard.css";

interface OutletContext {
  refreshWorkspaces: () => Promise<void>;
}

interface DashboardCard {
  _id: string;
  title: string;
  priority: string;
  dueDate?: string;
  updatedAt: string;
  project: { _id: string; name: string } | null;
  column: { _id: string; title: string } | null;
}

interface DashboardWorkspace {
  _id: string;
  name: string;
  slug: string;
  memberCount: number;
  projectCount: number;
  isAdmin: boolean;
}

interface DashboardData {
  personal: {
    assignedCards: DashboardCard[];
    urgentCards: DashboardCard[];
    recentlyTouchedCards: DashboardCard[];
    activityCount: number;
  };
  workspaces: DashboardWorkspace[];
  recentProjects: {
    _id: string;
    name: string;
    workspaceName: string;
    workspaceId: string;
    lastActivity: string;
  }[];
  boardHealth: {
    byStatus: { todo: number; inProgress: number; done: number; other: number };
    unassignedCount: number;
    overdueCount: number;
    totalCards: number;
  };
  activityFeed: {
    _id: string;
    action: string;
    createdAt: string;
    user: { _id: string; name: string; email?: string } | null;
    project?: { _id: string; name: string };
    workspace: string;
  }[];
  pendingJoinRequests: {
    _id: string;
    message: string;
    sender: { _id: string; name: string; email?: string };
    workspace: string;
    createdAt: string;
  }[];
  notifications: {
    unreadCount: number;
    unread: { _id: string; message: string; createdAt: string; link?: string }[];
    cardsWithUnreadMessages: {
      card: { _id: string; title: string; project: { _id: string; name: string } };
      lastComment: { content: string; author: { name: string }; createdAt: string };
    }[];
    cardsMovedAssignedToYou: {
      card: DashboardCard;
      activity: { action: string; user: { name: string }; createdAt: string };
    }[];
  };
}

interface RecentProjectVisit {
  _id: string;
  name: string;
  workspaceName: string;
  visitedAt: string;
}

interface OnlineMember {
  userId: string;
  userName: string;
  avatar: string | null;
}

interface ProjectOption {
  _id: string;
  name: string;
}

interface WorkspaceOption {
  _id: string;
  name: string;
  projects: ProjectOption[];
}

type WorkTab = "assigned" | "urgent" | "recent";
type OverviewTab = "workspaces" | "projects";

const readDashboardStorage = <T,>(key: string, fallback: T): T => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) as T : fallback;
  } catch (error) {
    console.error(`Could not read ${key} from local storage:`, error);
    return fallback;
  }
};

const priorityLabel: Record<string, string> = {
  urgent: "Urgent",
  high: "High",
  medium: "Medium",
  low: "Low",
};

const Modal = ({
  isOpen,
  onClose,
  title,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) => {
  if (!isOpen) return null;
  return (
    <div className="ship-modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="ship-modal" role="dialog" aria-modal="true" aria-labelledby="ship-modal-title">
        <div className="ship-modal-heading">
          <h2 id="ship-modal-title">{title}</h2>
          <button type="button" className="ship-icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={17} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
};

const Section = ({
  title,
  icon: Icon,
  action,
  className = "",
  children,
}: {
  title: string;
  icon: typeof Layers3;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <section className={`dash-panel ${className}`}>
    <div className="dash-panel-header">
      <h2><Icon size={16} aria-hidden="true" />{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

const EmptyState = ({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) => (
  <div className="dash-empty">
    <div className="dash-empty-mark"><Check size={16} aria-hidden="true" /></div>
    <p className="dash-empty-title">{title}</p>
    <p className="dash-empty-description">{description}</p>
    {action}
  </div>
);

const Dashboard = () => {
  const navigate = useNavigate();
  const { refreshWorkspaces } = useOutletContext<OutletContext>();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [onlineByWorkspace, setOnlineByWorkspace] = useState<Record<string, OnlineMember[]>>({});
  const [visitedProjects] = useState<RecentProjectVisit[]>(
    () => readDashboardStorage<RecentProjectVisit[]>("recentProjects", [])
  );
  const [cardModalOpen, setCardModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>(
    () => readDashboardStorage<WorkspaceOption[]>("workspaces", [])
  );
  const [newCardTitle, setNewCardTitle] = useState("");
  const [newCardWorkspace, setNewCardWorkspace] = useState("");
  const [newCardProject, setNewCardProject] = useState("");
  const [newCardColumn, setNewCardColumn] = useState("");
  const [columns, setColumns] = useState<{ _id: string; title: string }[]>([]);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectWorkspace, setNewProjectWorkspace] = useState("");
  const [workTab, setWorkTab] = useState<WorkTab>("assigned");
  const [overviewTab, setOverviewTab] = useState<OverviewTab>("workspaces");
  const [creating, setCreating] = useState(false);

  let userData: { _id?: string; name?: string; avatar?: string } = {};
  try {
    userData = JSON.parse(localStorage.getItem("userData") || "{}");
  } catch (parseError) {
    console.error("Could not read the cached user profile:", parseError);
  }

  const loadWorkspacesWithProjects = useCallback(async () => {
    const wsRes = await api.get("/api/workspace/get-all");
    const withProjects = await Promise.all(
      wsRes.data.map(async (ws: { _id: string }) => {
        try {
          const projectRes = await api.get(`/api/project/getAll/${ws._id}`);
          return { ...ws, projects: projectRes.data };
        } catch (loadError) {
          console.error(`Could not load projects for workspace ${ws._id}:`, loadError);
          return { ...ws, projects: [] };
        }
      })
    );
    setWorkspaces(withProjects);
    localStorage.setItem("workspaces", JSON.stringify(withProjects));
    return withProjects;
  }, []);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get("/api/dashboard");
      setData(res.data);
    } catch (fetchError: unknown) {
      console.error("Error fetching dashboard:", fetchError);
      const responseMessage =
        typeof fetchError === "object" && fetchError !== null && "response" in fetchError
          ? (fetchError as { response?: { data?: { error?: string } } }).response?.data?.error
          : undefined;
      setError(responseMessage || "Failed to load dashboard data");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(fetchDashboard);
    if (!readDashboardStorage<WorkspaceOption[]>("workspaces", []).length) {
      void Promise.resolve()
        .then(loadWorkspacesWithProjects)
        .catch((loadError) => console.error("Could not load workspaces:", loadError));
    }
  }, [fetchDashboard, loadWorkspacesWithProjects]);

  useEffect(() => {
    if (!data?.workspaces.length || !userData._id) return;

    const handleOnlineMembers = (payload: { workspaceId: string; members: OnlineMember[] }) => {
      setOnlineByWorkspace((previous) => ({ ...previous, [payload.workspaceId]: payload.members }));
    };

    socket.on("online-members", handleOnlineMembers);
    data.workspaces.forEach((workspace) => {
      socket.emit("join-workspace", {
        workspaceId: workspace._id,
        userId: userData._id,
        userName: userData.name,
        avatar: userData.avatar,
      });
    });

    return () => {
      socket.off("online-members", handleOnlineMembers);
      data.workspaces.forEach((workspace) => socket.emit("leave-workspace", { workspaceId: workspace._id }));
    };
  }, [data?.workspaces, userData._id, userData.name, userData.avatar]);

  useEffect(() => {
    if (!newCardProject) {
      return;
    }
    api.get(`/api/column/${newCardProject}`).then((res) => {
      setColumns(res.data);
      setNewCardColumn(res.data[0]?._id || "");
    }).catch((loadError) => {
      console.error("Could not load project columns:", loadError);
      setColumns([]);
      setNewCardColumn("");
    });
  }, [newCardProject]);

  const goToCard = (card: DashboardCard) => {
    if (card.project?._id) navigate(`/projects/${card.project._id}`);
  };

  const handleCreateCard = async (event: FormEvent) => {
    event.preventDefault();
    if (!newCardTitle.trim() || !newCardProject || !newCardColumn) return;
    setCreating(true);
    try {
      await api.post(`/api/projects/${newCardProject}/columns/${newCardColumn}/cards`, {
        title: newCardTitle,
        assignees: userData._id ? [userData._id] : [],
      });
      setNewCardTitle("");
      setCardModalOpen(false);
      await fetchDashboard();
    } catch (createError) {
      console.error("Failed to create card:", createError);
      alert("Failed to create card");
    } finally {
      setCreating(false);
    }
  };

  const handleCreateProject = async (event: FormEvent) => {
    event.preventDefault();
    if (!newProjectName.trim() || !newProjectWorkspace) return;
    setCreating(true);
    try {
      await api.post(`/api/project/create/${newProjectWorkspace}`, { name: newProjectName });
      setNewProjectName("");
      setNewProjectWorkspace("");
      setProjectModalOpen(false);
      await loadWorkspacesWithProjects();
      await refreshWorkspaces();
      await fetchDashboard();
    } catch (createError) {
      console.error("Failed to create project:", createError);
      alert("Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRequest = async (notificationId: string, workspaceId: string, userId: string, status: "accepted" | "rejected") => {
    try {
      const endpoint = status === "accepted" ? "accept" : "reject";
      await api.put(`/api/workspace/join-request/${workspaceId}/${endpoint}`, { notificationId, userId });
      await fetchDashboard();
    } catch (requestError: unknown) {
      console.error("Failed to process join request:", requestError);
      const message = typeof requestError === "object" && requestError !== null && "response" in requestError
        ? (requestError as { response?: { data?: { error?: string } } }).response?.data?.error
        : undefined;
      alert(message || "Failed to process request");
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch("/api/notification/read-all");
      await fetchDashboard();
    } catch (readError) {
      console.error("Failed to mark notifications as read:", readError);
    }
  };

  const recentProjects = (() => {
    const unique = new Map<string, { _id: string; name: string; workspaceName: string; visitedAt?: string }>();
    visitedProjects.slice(0, 4).forEach((project) => unique.set(project._id, project));
    (data?.recentProjects || []).forEach((project) => {
      if (!unique.has(project._id) && unique.size < 6) {
        unique.set(project._id, {
          _id: project._id,
          name: project.name,
          workspaceName: project.workspaceName,
          visitedAt: project.lastActivity,
        });
      }
    });
    return [...unique.values()];
  })();

  const onlineMembers = Array.from(
    new Map(Object.values(onlineByWorkspace).flat().map((member) => [member.userId, member])).values()
  );
  const firstName = userData.name?.trim().split(/\s+/)[0] || "there";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const workItems = {
    assigned: data?.personal.assignedCards || [],
    urgent: data?.personal.urgentCards || [],
    recent: data?.personal.recentlyTouchedCards || [],
  };
  const currentCards = workItems[workTab];
  const currentTabDescription: Record<WorkTab, string> = {
    assigned: "Cards currently assigned to you.",
    urgent: "High and urgent priority cards across your workspaces.",
    recent: "Cards you have worked on recently.",
  };
  const handleWorkTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, current: WorkTab) => {
    const tabs: WorkTab[] = ["assigned", "urgent", "recent"];
    const currentIndex = tabs.indexOf(current);
    const nextIndex = event.key === "ArrowRight"
      ? (currentIndex + 1) % tabs.length
      : event.key === "ArrowLeft"
        ? (currentIndex + tabs.length - 1) % tabs.length
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? tabs.length - 1
            : -1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setWorkTab(nextTab);
    document.getElementById(`my-work-tab-${nextTab}`)?.focus();
  };
  const handleOverviewTabKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, current: OverviewTab) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextTab = current === "workspaces" ? "projects" : "workspaces";
    setOverviewTab(nextTab);
    document.getElementById(`overview-tab-${nextTab}`)?.focus();
  };
  const attentionCount =
    (data?.notifications.unread.length || 0) +
    (data?.notifications.cardsWithUnreadMessages.length || 0) +
    (data?.notifications.cardsMovedAssignedToYou.length || 0);

  const relativeTime = (date: string) => {
    const timestamp = new Date(date).getTime();
    if (Number.isNaN(timestamp)) return "";
    const minutes = Math.max(0, Math.floor((new Date().getTime() - timestamp) / 60_000));
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    if (hours < 48) return "Yesterday";
    return new Date(timestamp).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      ...(new Date(timestamp).getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}),
    });
  };

  if (loading) {
    return (
      <div className="dash-page">
        <div className="dash-skeleton-heading">
          <span className="dash-skeleton dash-skeleton-title" />
          <span className="dash-skeleton dash-skeleton-copy" />
        </div>
        <div className="dash-skeleton-metrics">
          {[0, 1, 2, 3].map((item) => <span className="dash-skeleton" key={item} />)}
        </div>
        <div className="dash-skeleton-grid">
          {[0, 1, 2, 3].map((item) => <span className="dash-skeleton dash-skeleton-panel" key={item} />)}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="dash-page dash-error-wrap">
        <div className="dash-error">
          <AlertTriangle size={20} aria-hidden="true" />
          <div>
            <h1>Could not load dashboard</h1>
            <p>{error || "Dashboard data is not available."}</p>
          </div>
          <button className="dash-button dash-button-secondary" onClick={fetchDashboard}>
            <RotateCw size={14} /> Try again
          </button>
        </div>
      </div>
    );
  }

  const metrics = [
    { label: "Assigned to me", value: data.personal.assignedCards.length, icon: Layers3, tone: "neutral" },
    { label: "High urgency", value: data.personal.urgentCards.length, icon: AlertCircle, tone: data.personal.urgentCards.length ? "danger" : "neutral" },
    { label: "Notifications", value: data.notifications.unreadCount, icon: Bell, tone: data.notifications.unreadCount ? "accent" : "neutral" },
    { label: "My activity", value: data.personal.activityCount, icon: Activity, tone: "neutral" },
  ];

  const statusItems = [
    { label: "To do", value: data.boardHealth.byStatus.todo, color: "todo" },
    { label: "In progress", value: data.boardHealth.byStatus.inProgress, color: "progress" },
    { label: "Done", value: data.boardHealth.byStatus.done, color: "done" },
    ...(data.boardHealth.byStatus.other > 0
      ? [{ label: "Other", value: data.boardHealth.byStatus.other, color: "other" }]
      : []),
  ];

  const activityDescription = (action: string) => {
    const moved = action.match(/^Card titled:\s*(.+?)\s+moved from\s+\((.*?)\)\s+to\s+\((.*?)\)/i);
    if (moved) return `moved ${moved[1]} from ${moved[2]} to ${moved[3]}`;
    const created = action.match(/^Card titled:\s*(.+?)\s+created by/i);
    if (created) return `created ${created[1]}`;
    const deleted = action.match(/^Card titled:\s*\(?(.+?)\)?\s+deleted by/i);
    if (deleted) return `deleted ${deleted[1]}`;
    return action.replace(/^Card titled:\s*/, "").replace(/\s+with email:.*$/, "");
  };

  const formatDueDate = (date: string) => {
    const due = new Date(date);
    if (Number.isNaN(due.getTime())) return null;
    return due.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };

  const isOverdue = (date: string) => {
    const due = new Date(date);
    if (Number.isNaN(due.getTime())) return false;
    due.setHours(23, 59, 59, 999);
    return due.getTime() < new Date().getTime();
  };

  const notificationRoute = (link?: string) => {
    if (!link) return undefined;
    const projectId = link.match(/\/projects?\/([^/]+)/)?.[1];
    if (projectId) return `/projects/${projectId}`;
    const workspaceId = link.match(/\/workspaces?\/([^/]+)/)?.[1];
    return workspaceId ? `/workspace/${workspaceId}` : undefined;
  };

  return (
    <div className="dash-page">
      <header className="dash-page-heading">
        <div>
          <h1>{greeting}, {firstName}</h1>
          <p>Here’s what’s happening across your workspaces.</p>
        </div>
        <div className="dash-page-actions">
          {workspaces.some((workspace) => workspace.projects.length > 0) && (
            <button className="dash-button dash-button-primary" onClick={() => setCardModalOpen(true)}>
              <Plus size={15} /> New card
            </button>
          )}
          {workspaces.length > 0 && (
            <button className="dash-button dash-button-secondary" onClick={() => setProjectModalOpen(true)}>
              <FolderKanban size={15} /> New project
            </button>
          )}
        </div>
      </header>

      <section className="dash-metrics" aria-label="Your dashboard metrics">
        {metrics.map(({ label, value, icon: Icon, tone }) => (
          <div className="dash-metric" key={label}>
            <div className={`dash-metric-icon ${tone}`}><Icon size={15} aria-hidden="true" /></div>
            <div className="dash-metric-copy">
              <span className="dash-metric-label">{label}</span>
              <strong>{value.toLocaleString()}</strong>
            </div>
          </div>
        ))}
      </section>

      <div className="dash-layout">
        <div className="dash-primary-column">
          <Section title="My work" icon={Layers3} className="dash-my-work">
            <div className="dash-tabs" role="tablist" aria-label="My work filters">
              {([
                ["assigned", "Assigned to me"],
                ["urgent", "High urgency"],
                ["recent", "Recently touched"],
              ] as const).map(([id, label]) => (
                <button
                  type="button"
                  role="tab"
                  id={`my-work-tab-${id}`}
                  aria-selected={workTab === id}
                  aria-controls="my-work-panel"
                  tabIndex={workTab === id ? 0 : -1}
                  className={workTab === id ? "dash-tab active" : "dash-tab"}
                  onClick={() => setWorkTab(id)}
                  onKeyDown={(event) => handleWorkTabKeyDown(event, id)}
                  key={id}
                >
                  {label}<span>{workItems[id].length}</span>
                </button>
              ))}
            </div>
            <div id="my-work-panel" role="tabpanel" aria-labelledby={`my-work-tab-${workTab}`} className="dash-task-list">
              {currentCards.length ? currentCards.map((card) => (
                <button key={card._id} className="dash-task-row" onClick={() => goToCard(card)}>
                  <Circle size={16} className="dash-task-status" aria-hidden="true" />
                  <span className="dash-task-main">
                    <span className="dash-task-title" title={card.title}>{card.title}</span>
                    <span className="dash-task-context">
                      {card.project?.name || "Project"}
                      {card.column?.title ? ` · ${card.column.title}` : ""}
                    </span>
                  </span>
                  <span className={`dash-priority priority-${card.priority || "medium"}`}>{priorityLabel[card.priority] || "Medium"}</span>
                  {card.dueDate && formatDueDate(card.dueDate) && (
                    <span className={`dash-task-date${isOverdue(card.dueDate) ? " is-overdue" : ""}`}>
                      <Clock3 size={12} />{formatDueDate(card.dueDate)}
                    </span>
                  )}
                  <ChevronRight className="dash-task-chevron" size={15} aria-hidden="true" />
                </button>
              )) : (
                <EmptyState
                  title={workTab === "urgent" ? "No urgent cards" : "You’re all caught up"}
                  description={currentTabDescription[workTab]}
                  action={workspaces.some((workspace) => workspace.projects.length > 0) ? (
                    <button className="dash-text-action" onClick={() => setCardModalOpen(true)}><Plus size={13} /> Create a card</button>
                  ) : undefined}
                />
              )}
            </div>
          </Section>

          <Section
            title={overviewTab === "workspaces" ? "Workspaces" : "Recent projects"}
            icon={overviewTab === "workspaces" ? Users : FolderKanban}
            className="dash-overview"
            action={(
              <div className="dash-panel-actions">
                {onlineMembers.length > 0 && (
                  <span className="dash-presence" title={`${onlineMembers.length} members online`}>
                    <span className="dash-online-indicator" />{onlineMembers.length} online
                  </span>
                )}
                <div className="dash-mini-tabs" role="tablist" aria-label="Workspace overview">
                  <button
                    type="button"
                    id="overview-tab-workspaces"
                    role="tab"
                    tabIndex={overviewTab === "workspaces" ? 0 : -1}
                    aria-selected={overviewTab === "workspaces"}
                    aria-controls="overview-panel"
                    onClick={() => setOverviewTab("workspaces")}
                    onKeyDown={(event) => handleOverviewTabKeyDown(event, "workspaces")}
                  >Workspaces</button>
                  <button
                    type="button"
                    id="overview-tab-projects"
                    role="tab"
                    tabIndex={overviewTab === "projects" ? 0 : -1}
                    aria-selected={overviewTab === "projects"}
                    aria-controls="overview-panel"
                    onClick={() => setOverviewTab("projects")}
                    onKeyDown={(event) => handleOverviewTabKeyDown(event, "projects")}
                  >Projects</button>
                </div>
              </div>
            )}
          >
            <div id="overview-panel" role="tabpanel" aria-labelledby={`overview-tab-${overviewTab}`}>
            {overviewTab === "workspaces" ? (
              data.workspaces.length ? (
                <div className="dash-rows">
                  {data.workspaces.map((workspace) => (
                    <Link to={`/workspace/${workspace._id}`} className="dash-overview-row" key={workspace._id}>
                      <span className="dash-workspace-avatar">{workspace.name.trim().charAt(0).toUpperCase() || "W"}</span>
                      <span className="dash-overview-main">
                        <span className="dash-overview-name" title={workspace.name}>{workspace.name}</span>
                        <span className="dash-overview-meta">
                          {workspace.memberCount} {workspace.memberCount === 1 ? "member" : "members"} · {workspace.projectCount} {workspace.projectCount === 1 ? "project" : "projects"}
                        </span>
                      </span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              ) : (
                <EmptyState title="No workspaces yet" description="Create a workspace to bring your projects together." />
              )
            ) : recentProjects.length ? (
              <div className="dash-rows">
                {recentProjects.map((project) => (
                  <button key={project._id} className="dash-overview-row" onClick={() => navigate(`/projects/${project._id}`)}>
                    <span className="dash-project-icon"><FolderKanban size={15} /></span>
                    <span className="dash-overview-main">
                      <span className="dash-overview-name" title={project.name}>{project.name}</span>
                      <span className="dash-overview-meta">{project.workspaceName || "Workspace"}</span>
                    </span>
                    <span className="dash-project-updated">{project.visitedAt ? relativeTime(project.visitedAt) : ""}</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState title="No recent projects" description="Projects you visit will appear here." />
            )}
            </div>
          </Section>
        </div>

        <div className="dash-secondary-column">
          <Section title="Board overview" icon={Layers3}>
            <div className="dash-board-summary">
              <p><strong>{data.boardHealth.totalCards}</strong> {data.boardHealth.totalCards === 1 ? "card" : "cards"} across your workspaces</p>
              <div className="dash-status-bar" role="img" aria-label={`Card statuses: ${statusItems.map((item) => `${item.label} ${item.value}`).join(", ")}`}>
                {statusItems.map((item) => (
                  <span key={item.label} className={`dash-status-segment ${item.color}`} style={{ width: `${data.boardHealth.totalCards ? (item.value / data.boardHealth.totalCards) * 100 : 0}%` }} />
                ))}
              </div>
              <div className="dash-status-list">
                {statusItems.map((item) => (
                  <div className="dash-status-row" key={item.label}>
                    <span className={`dash-status-dot ${item.color}`} />
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
              <div className="dash-board-foot">
                <span>Unassigned <strong>{data.boardHealth.unassignedCount}</strong></span>
                <span>Overdue <strong className={data.boardHealth.overdueCount ? "is-danger" : ""}>{data.boardHealth.overdueCount}</strong></span>
              </div>
            </div>
          </Section>

          <Section
            title="Needs attention"
            icon={Bell}
            action={data.notifications.unreadCount > 0 ? (
              <button className="dash-text-action" onClick={handleMarkAllRead}>Mark all read</button>
            ) : undefined}
          >
            {attentionCount ? (
              <div className="dash-attention-list">
                {data.notifications.unread.slice(0, 3).map((notification) => {
                  const target = notificationRoute(notification.link);
                  const content = (
                    <>
                      <span className="dash-attention-dot" />
                      <span className="dash-attention-copy">
                        <span>{notification.message}</span>
                        <small>{relativeTime(notification.createdAt)}</small>
                      </span>
                      {target && <ArrowUpRight size={14} />}
                    </>
                  );
                  return target ? (
                    <button className="dash-attention-row" key={notification._id} onClick={() => navigate(target)}>{content}</button>
                  ) : (
                    <div className="dash-attention-row is-static" key={notification._id}>{content}</div>
                  );
                })}
                {data.notifications.cardsWithUnreadMessages.slice(0, 2).map((item) => (
                  <button
                    className="dash-attention-row"
                    key={`message-${item.card._id}`}
                    onClick={() => item.card.project?._id && navigate(`/projects/${item.card.project._id}`)}
                  >
                    <MessageSquare size={14} className="dash-attention-icon" />
                    <span className="dash-attention-copy">
                      <span>New comment on <strong>{item.card.title}</strong></span>
                      <small>{item.lastComment.author?.name || "A teammate"} · {relativeTime(item.lastComment.createdAt)}</small>
                    </span>
                    <ChevronRight size={14} />
                  </button>
                ))}
                {data.notifications.cardsMovedAssignedToYou.slice(0, 2).map((item) => (
                  <button className="dash-attention-row" key={`moved-${item.card._id}`} onClick={() => goToCard(item.card)}>
                    <Activity size={14} className="dash-attention-icon" />
                    <span className="dash-attention-copy">
                      <span><strong>{item.card.title}</strong> was moved</span>
                      <small>{item.activity.user?.name || "A teammate"} · {relativeTime(item.activity.createdAt)}</small>
                    </span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            ) : (
              <p className="dash-caught-up"><Check size={14} /> You’re all caught up.</p>
            )}
          </Section>

          <Section title="Recent activity" icon={Activity}>
            {data.activityFeed.length ? (
              <div className="dash-activity-list">
                {data.activityFeed.slice(0, 6).map((activity) => (
                  <div className="dash-activity-row" key={activity._id}>
                    <span className="dash-activity-avatar">
                      {activity.user?.name?.trim().charAt(0).toUpperCase() || "?"}
                    </span>
                    <div className="dash-activity-copy">
                      <p><strong>{activity.user?.name || "A teammate"}</strong> {activityDescription(activity.action)}</p>
                      <span>
                        {activity.project?.name ? `${activity.project.name} · ` : ""}
                        {relativeTime(activity.createdAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="dash-muted-empty">No recent activity to show.</p>
            )}
          </Section>

          {data.pendingJoinRequests.length > 0 && (
            <Section title="Join requests" icon={Users}>
              <div className="dash-join-list">
                {data.pendingJoinRequests.map((request) => (
                  <div className="dash-join-item" key={request._id}>
                    <p>{request.message}</p>
                    <div>
                      <button onClick={() => handleJoinRequest(request._id, request.workspace, request.sender._id, "accepted")}><Check size={13} /> Accept</button>
                      <button onClick={() => handleJoinRequest(request._id, request.workspace, request.sender._id, "rejected")}>Reject</button>
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>
      </div>

      <Modal isOpen={cardModalOpen} onClose={() => setCardModalOpen(false)} title="Create a card">
        <form onSubmit={handleCreateCard} className="dash-form">
          <label>Title
            <input value={newCardTitle} onChange={(event) => setNewCardTitle(event.target.value)} placeholder="What needs to be done?" required autoFocus />
          </label>
          <label>Workspace
            <select value={newCardWorkspace}             onChange={(event) => {
              setNewCardWorkspace(event.target.value);
              setNewCardProject("");
              setColumns([]);
              setNewCardColumn("");
            }} required>
              <option value="" disabled>Select workspace</option>
              {workspaces.map((workspace) => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}
            </select>
          </label>
          <label>Project
            <select value={newCardProject} onChange={(event) => {
              setNewCardProject(event.target.value);
              setColumns([]);
              setNewCardColumn("");
            }} required disabled={!newCardWorkspace}>
              <option value="" disabled>Select project</option>
              {workspaces.find((workspace) => workspace._id === newCardWorkspace)?.projects.map((project) => (
                <option key={project._id} value={project._id}>{project.name}</option>
              ))}
            </select>
          </label>
          <label>Column
            <select value={newCardColumn} onChange={(event) => setNewCardColumn(event.target.value)} required disabled={!columns.length}>
              <option value="" disabled>Select column</option>
              {columns.map((column) => <option key={column._id} value={column._id}>{column.title}</option>)}
            </select>
          </label>
          <div className="dash-form-actions">
            <button type="button" className="dash-button dash-button-secondary" onClick={() => setCardModalOpen(false)}>Cancel</button>
            <button type="submit" className="dash-button dash-button-primary" disabled={creating || !columns.length}>
              {creating ? <Loader2 size={15} className="dash-spin" /> : <Plus size={15} />} Create card
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={projectModalOpen} onClose={() => setProjectModalOpen(false)} title="Create a project">
        <form onSubmit={handleCreateProject} className="dash-form">
          <label>Workspace
            <select value={newProjectWorkspace} onChange={(event) => setNewProjectWorkspace(event.target.value)} required>
              <option value="" disabled>Select workspace</option>
              {workspaces.map((workspace) => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}
            </select>
          </label>
          <label>Project name
            <input value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} placeholder="e.g. Q4 Marketing" required autoFocus />
          </label>
          <div className="dash-form-actions">
            <button type="button" className="dash-button dash-button-secondary" onClick={() => setProjectModalOpen(false)}>Cancel</button>
            <button type="submit" className="dash-button dash-button-primary" disabled={creating}>
              {creating ? <Loader2 size={15} className="dash-spin" /> : <Plus size={15} />} Create project
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default Dashboard;
