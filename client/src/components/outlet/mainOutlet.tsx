import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  LayoutDashboard,
  Loader2,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  X,
} from "lucide-react";
import { api } from "../../axios";
import socket from "../../../socket";
import "./mainOutlet.css";

interface Project {
  _id: string;
  name: string;
}

interface Workspace {
  _id: string;
  name: string;
  slug: string;
  owner: string;
  avatar?: string;
  members: { user?: { _id: string; name: string }; role?: string }[];
  projects: Project[];
}

interface UserData {
  name: string;
  email: string;
  _id: string;
  avatar: string;
  username: string;
  googleId?: string;
}

interface Notification {
  _id: string;
  message: string;
  createdAt: string;
  read: boolean;
  status: string;
  type: string;
  workspace: string;
  sender: string;
}

const readStoredValue = <T,>(key: string, fallback: T): T => {
  try {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored) as T : fallback;
  } catch (error) {
    console.error(`Could not read ${key} from local storage:`, error);
    return fallback;
  }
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
    <div
      className="app-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <section className="app-modal" role="dialog" aria-modal="true" aria-labelledby="app-modal-title">
        <div className="app-modal-heading">
          <h2 id="app-modal-title">{title}</h2>
          <button type="button" className="app-icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={17} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
};

const MainOutlet = () => {
  const [isSidebarOpen, setSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => localStorage.getItem("shipit-sidebar-collapsed") === "true");
  const [collapsedWorkspaces, setCollapsedWorkspaces] = useState<string[]>(
    () => readStoredValue("shipit-collapsed-workspaces", [])
  );
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [userData, setUserData] = useState<UserData | null>(() => readStoredValue<UserData | null>("userData", null));
  const [workspaces, setWorkspaces] = useState<Workspace[]>(
    () => readStoredValue<Workspace[]>("workspaces", [])
  );
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDescription, setNewProjectDescription] = useState("");
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [showDeleteProjectModal, setShowDeleteProjectModal] = useState(false);
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [loading, setLoading] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const mobileMenuRef = useRef<HTMLButtonElement>(null);
  const closeSidebarRef = useRef<HTMLButtonElement>(null);
  const wasSidebarOpen = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();

  const getWorkspace = async () => {
    try {
      const response = await api.get("/api/workspace/get-all");
      const workspacesWithProjects = await Promise.all(
        response.data.map(async (workspace: Workspace) => {
          try {
            const projectResponse = await api.get(`/api/project/getAll/${workspace._id}`);
            return { ...workspace, projects: projectResponse.data };
          } catch (error) {
            console.error(`Could not load projects for workspace ${workspace._id}:`, error);
            return { ...workspace, projects: [] };
          }
        })
      );
      setWorkspaces(workspacesWithProjects);
      return workspacesWithProjects;
    } catch (error) {
      console.error("Could not load workspaces:", error);
      return [];
    }
  };

  const refreshUserData = async () => {
    try {
      const response = await api.get("/api/auth/user-info");
      setUserData(response.data);
      localStorage.setItem("userData", JSON.stringify(response.data));
      localStorage.setItem("userProfile", response.data.avatar || "");
    } catch (error) {
      console.error("Could not refresh user profile:", error);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => {
      refreshUserData();
      getWorkspace();
    });
  }, []);

  useEffect(() => {
    localStorage.setItem("workspaces", JSON.stringify(workspaces));
  }, [workspaces]);

  const handleDeleteProject = async (event: FormEvent) => {
    event.preventDefault();
    if (!projectToDelete || deleteConfirmName !== projectToDelete.name) return;
    try {
      await api.delete(`/api/project/delete/${projectToDelete._id}`);
      setShowDeleteProjectModal(false);
      setProjectToDelete(null);
      setDeleteConfirmName("");
      await getWorkspace();
      navigate("/");
    } catch (error) {
      console.error("Error deleting project:", error);
    }
  };

  const handleCreateWorkspace = async (event: FormEvent) => {
    event.preventDefault();
    if (!newWorkspaceName.trim()) return;
    setLoading(true);
    try {
      const slug = newWorkspaceName.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const response = await api.post("/api/workspace/create", { name: newWorkspaceName, slug });
      setNewWorkspaceName("");
      if (response.status === 201) {
        setWorkspaces((previous) => [...previous, { ...response.data, projects: [] }]);
        navigate(`/workspace/${response.data._id}`);
      }
      setWorkspaceModalOpen(false);
    } catch (error) {
      console.error("Error creating workspace:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async (event: FormEvent) => {
    event.preventDefault();
    if (!newProjectName.trim() || !selectedWorkspaceId) return;
    setLoading(true);
    try {
      const workspaceId = selectedWorkspaceId;
      const response = await api.post(`/api/project/create/${workspaceId}`, {
        name: newProjectName,
        description: newProjectDescription,
      });
      setNewProjectName("");
      setNewProjectDescription("");
      setSelectedWorkspaceId("");
      if (response.status === 201) {
        setWorkspaces((previous) => previous.map((workspace) =>
          workspace._id === workspaceId
            ? { ...workspace, projects: [...workspace.projects, response.data] }
            : workspace
        ));
        navigate(`/projects/${response.data._id}`);
      }
      setProjectModalOpen(false);
    } catch (error) {
      console.error("Error creating project:", error);
    } finally {
      setLoading(false);
    }
  };

  const toggleSidebar = () => setSidebarOpen((open) => !open);
  const toggleCollapsed = () => {
    setIsCollapsed((previous) => {
      localStorage.setItem("shipit-sidebar-collapsed", String(!previous));
      return !previous;
    });
  };
  const toggleWorkspace = (workspaceId: string) => {
    setCollapsedWorkspaces((previous) => {
      const updated = previous.includes(workspaceId)
        ? previous.filter((id) => id !== workspaceId)
        : [...previous, workspaceId];
      localStorage.setItem("shipit-collapsed-workspaces", JSON.stringify(updated));
      return updated;
    });
  };

  useEffect(() => {
    if (isSidebarOpen) closeSidebarRef.current?.focus();
    else if (wasSidebarOpen.current) mobileMenuRef.current?.focus();
    wasSidebarOpen.current = isSidebarOpen;
  }, [isSidebarOpen]);

  useEffect(() => {
    if (!isSidebarOpen && !showNotifications) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (showNotifications) setShowNotifications(false);
      else setSidebarOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isSidebarOpen, showNotifications]);

  const handleSidebarKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!isSidebarOpen || event.key !== "Tab") return;
    const focusable = event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const fetchNotifications = async () => {
    try {
      const response = await api.get("/api/notification");
      setNotifications(response.data);
    } catch (error) {
      console.error("Error fetching notifications:", error);
    }
  };

  const fetchUnreadCount = async () => {
    try {
      const response = await api.get("/api/notification/unread-count");
      setUnreadCount(response.data.unreadCount);
    } catch (error) {
      console.error("Error fetching unread count:", error);
    }
  };

  useEffect(() => {
    void Promise.resolve().then(fetchNotifications);
  }, [showNotifications]);

  useEffect(() => {
    void Promise.resolve().then(fetchUnreadCount);
  }, []);

  const updateNotificationsSeenData = async () => {
    try {
      await api.put("/api/notification/update-seen");
    } catch (error) {
      console.error("Error updating notification seen data:", error);
    }
  };

  const openNotifications = () => {
    setShowNotifications(true);
    updateNotificationsSeenData().then(fetchUnreadCount);
  };

  const handleJoinRequest = async (
    notificationId: string,
    workspaceId: string,
    userId: string,
    status: "accepted" | "rejected"
  ) => {
    try {
      const endpoint = status === "accepted" ? "accept" : "reject";
      const response = await api.put(`/api/workspace/join-request/${workspaceId}/${endpoint}`, {
        userId,
        notificationId,
      });
      if (response.status === 200) {
        if (status === "accepted") await getWorkspace();
        setNotifications((previous) => previous.filter((notification) => notification._id !== notificationId));
        alert(`Join request ${status} successfully`);
      }
    } catch (error: unknown) {
      console.error("Could not process join request:", error);
      const message = typeof error === "object" && error !== null && "response" in error
        ? (error as { response?: { data?: { error?: string } } }).response?.data?.error
        : undefined;
      alert(message || "An error occurred");
    }
  };

  useEffect(() => {
    if (userData?._id) socket.emit("join-personal-room", userData._id);
    return () => {
      if (userData?._id) socket.off("join-personal-room");
    };
  }, [userData?._id]);

  useEffect(() => {
    const onNewNotification = (notification: Notification) => {
      setNotifications((previous) => [notification, ...previous]);
      setUnreadCount((previous) => previous + 1);
    };
    socket.on("newNotification", onNewNotification);
    return () => {
      socket.off("newNotification", onNewNotification);
    };
  }, []);

  const currentPageTitle = (() => {
    if (location.pathname === "/") return "Dashboard";
    if (location.pathname === "/search") return "Search";
    if (location.pathname === "/settings") return "Settings";
    const workspaceMatch = location.pathname.match(/^\/workspace\/([^/]+)/);
    if (workspaceMatch) return workspaces.find((workspace) => workspace._id === workspaceMatch[1])?.name || "Workspace";
    const projectMatch = location.pathname.match(/^\/projects\/([^/]+)/);
    if (projectMatch) {
      return workspaces.flatMap((workspace) => workspace.projects)
        .find((project) => project._id === projectMatch[1])?.name || "Project";
    }
    return "ShipIt";
  })();

  const sidebarClasses = [
    "app-sidebar",
    isCollapsed ? "is-collapsed" : "",
    isSidebarOpen ? "is-mobile-open" : "",
  ].filter(Boolean).join(" ");

  return (
    <div className="app-shell">
      {isSidebarOpen && <button className="app-sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}

      <aside id="app-sidebar" className={sidebarClasses} aria-label="Main navigation" onKeyDown={handleSidebarKeyDown}>
        <div className="app-sidebar-brand">
          <NavLink to="/" className="app-brand" onClick={() => setSidebarOpen(false)} aria-label="ShipIt dashboard">
            <span className="app-brand-mark">S</span>
            <span className="app-brand-name">Ship<span>It</span></span>
          </NavLink>
          <button
            className="app-icon-button app-collapse-button"
            onClick={toggleCollapsed}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {isCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
          <button ref={closeSidebarRef} className="app-icon-button app-close-mobile" onClick={() => setSidebarOpen(false)} aria-label="Close navigation">
            <X size={17} />
          </button>
        </div>

        <div className="app-sidebar-scroll">
          <nav className="app-main-nav" aria-label="Primary">
            <NavLink to="/" end title="Dashboard" onClick={() => setSidebarOpen(false)} className={({ isActive }) => `app-nav-link${isActive ? " is-active" : ""}`}>
              <LayoutDashboard size={17} /><span>Dashboard</span>
            </NavLink>
            <NavLink to="/search" title="Search workspaces" onClick={() => setSidebarOpen(false)} className={({ isActive }) => `app-nav-link${isActive ? " is-active" : ""}`}>
              <Search size={17} /><span>Search</span>
            </NavLink>
          </nav>

          <section className="app-workspace-section">
            <div className="app-section-label">
              <span>Workspaces</span>
              <div className="app-section-actions">
                <button
                  type="button"
                  className="app-icon-button"
                  title="Create project"
                  aria-label="Create project"
                  onClick={() => setProjectModalOpen(true)}
                  disabled={!workspaces.length}
                >
                  <FolderKanban size={15} />
                </button>
                <button
                  type="button"
                  className="app-icon-button"
                  title="Create workspace"
                  aria-label="Create workspace"
                  onClick={() => setWorkspaceModalOpen(true)}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="app-workspace-list">
              {workspaces.map((workspace) => {
                const isExpanded = !collapsedWorkspaces.includes(workspace._id);
                return (
                  <div className="app-workspace-group" key={workspace._id}>
                    <div className="app-workspace-row">
                      <NavLink
                        to={`/workspace/${workspace._id}`}
                        title={workspace.name}
                        aria-label={`Workspace: ${workspace.name}`}
                        onClick={() => setSidebarOpen(false)}
                        className={({ isActive }) => `app-workspace-link${isActive ? " is-active" : ""}`}
                      >
                        {workspace.avatar
                          ? <img src={workspace.avatar} alt="" className="app-workspace-avatar" />
                          : <span className="app-workspace-avatar app-workspace-initial">{workspace.name.trim().charAt(0).toUpperCase() || "W"}</span>}
                        <span className="app-nav-label">{workspace.name}</span>
                      </NavLink>
                      <button
                        className="app-workspace-toggle"
                        type="button"
                        aria-label={`${isExpanded ? "Collapse" : "Expand"} ${workspace.name}`}
                        aria-expanded={isExpanded}
                        title={`${isExpanded ? "Collapse" : "Expand"} ${workspace.name}`}
                        onClick={() => toggleWorkspace(workspace._id)}
                      >
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                    </div>
                    {isExpanded && workspace.projects.length > 0 && (
                      <div className="app-project-list">
                        {workspace.projects.map((project) => (
                          <NavLink
                            key={project._id}
                            to={`/projects/${project._id}`}
                            title={project.name}
                            aria-label={`Project: ${project.name}`}
                            onClick={() => setSidebarOpen(false)}
                            className={({ isActive }) => `app-project-link${isActive ? " is-active" : ""}`}
                          >
                            <FolderKanban size={15} />
                            <span className="app-nav-label">{project.name}</span>
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {workspaces.length === 0 && <p className="app-workspace-empty">No workspaces yet</p>}
            </div>
          </section>
        </div>

        <div className="app-sidebar-footer">
          <NavLink to="/settings" title="Settings" onClick={() => setSidebarOpen(false)} className={({ isActive }) => `app-nav-link app-settings-link${isActive ? " is-active" : ""}`}>
            <Settings size={17} /><span>Settings</span>
          </NavLink>
          <button className="app-account-button" onClick={() => { navigate("/settings"); setSidebarOpen(false); }} title={userData?.name || "Account settings"}>
            {userData?.avatar
              ? <img className="app-user-avatar" src={userData.avatar} alt="" />
              : <span className="app-user-avatar app-user-initial">{userData?.name?.trim().charAt(0).toUpperCase() || "U"}</span>}
            <span className="app-account-copy">
              <strong>{userData?.name || "Your account"}</strong>
              <small>{userData?.username || userData?.email || ""}</small>
            </span>
            <ChevronDown className="app-account-chevron" size={15} />
          </button>
        </div>
      </aside>

      <main className="app-main">
        <header className="app-topbar">
          <button
            ref={mobileMenuRef}
            className="app-icon-button app-mobile-menu"
            onClick={toggleSidebar}
            aria-label="Open navigation"
            aria-expanded={isSidebarOpen}
            aria-controls="app-sidebar"
          >
            <Menu size={18} />
          </button>
          <h1 title={currentPageTitle}>{currentPageTitle}</h1>
          <button className="app-icon-button app-notification-button" onClick={openNotifications} aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} title="Notifications">
            <Bell size={17} />
            {unreadCount > 0 && <span className="app-notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}
          </button>
        </header>
        <div className="app-content custom-scrollbar">
          <Outlet context={{ workspaces, refreshWorkspaces: getWorkspace, refreshUserData }} />
        </div>
      </main>

      <Modal isOpen={workspaceModalOpen} onClose={() => setWorkspaceModalOpen(false)} title="Create workspace">
        <form className="app-form" onSubmit={handleCreateWorkspace}>
          <label>Workspace name
            <input type="text" value={newWorkspaceName} onChange={(event) => setNewWorkspaceName(event.target.value)} placeholder="e.g. Acme Corp" autoFocus required />
          </label>
          <div className="app-form-actions">
            <button type="button" className="app-button app-button-secondary" onClick={() => setWorkspaceModalOpen(false)}>Cancel</button>
            <button type="submit" className="app-button app-button-primary" disabled={loading}>
              {loading ? <Loader2 className="app-spinner" size={15} /> : <Plus size={15} />} Create workspace
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={projectModalOpen} onClose={() => setProjectModalOpen(false)} title="Create project">
        <form className="app-form" onSubmit={handleCreateProject}>
          <label>Workspace
            <select value={selectedWorkspaceId} onChange={(event) => setSelectedWorkspaceId(event.target.value)} required>
              <option value="" disabled>Select a workspace</option>
              {workspaces.map((workspace) => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}
            </select>
          </label>
          <label>Project name
            <input type="text" value={newProjectName} onChange={(event) => setNewProjectName(event.target.value)} placeholder="e.g. Q4 Marketing" autoFocus required />
          </label>
          <label>Description
            <textarea value={newProjectDescription} onChange={(event) => setNewProjectDescription(event.target.value)} placeholder="Short description (optional)" rows={3} />
          </label>
          <div className="app-form-actions">
            <button type="button" className="app-button app-button-secondary" onClick={() => setProjectModalOpen(false)}>Cancel</button>
            <button type="submit" className="app-button app-button-primary" disabled={loading}>
              {loading ? <Loader2 className="app-spinner" size={15} /> : <Plus size={15} />} Create project
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={showDeleteProjectModal} onClose={() => setShowDeleteProjectModal(false)} title="Delete project">
        <form className="app-form" onSubmit={handleDeleteProject}>
          <p className="app-delete-copy">This permanently deletes <strong>{projectToDelete?.name}</strong> and all of its cards.</p>
          <label>Type “{projectToDelete?.name}” to confirm
            <input type="text" value={deleteConfirmName} onChange={(event) => setDeleteConfirmName(event.target.value)} required />
          </label>
          <div className="app-form-actions">
            <button type="button" className="app-button app-button-secondary" onClick={() => setShowDeleteProjectModal(false)}>Cancel</button>
            <button type="submit" className="app-button app-button-danger" disabled={deleteConfirmName !== projectToDelete?.name}>Delete project</button>
          </div>
        </form>
      </Modal>

      {showNotifications && (
        <div className="app-modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowNotifications(false);
        }}>
          <section className="app-notification-dialog" role="dialog" aria-modal="true" aria-labelledby="app-notification-title">
            <div className="app-modal-heading">
              <h2 id="app-notification-title"><Bell size={16} /> Notifications</h2>
              <button type="button" className="app-icon-button" onClick={() => setShowNotifications(false)} aria-label="Close notifications" autoFocus>
                <X size={17} />
              </button>
            </div>
            <div className="app-notification-list">
              {notifications.length === 0 ? (
                <div className="app-notification-empty">
                  <span className="app-notification-empty-icon"><Bell size={16} /></span>
                  <strong>You’re all caught up.</strong>
                  <span>No new notifications.</span>
                </div>
              ) : notifications.map((notification) => (
                <article className={`app-notification-item${!notification.read ? " is-unread" : ""}`} key={notification._id}>
                  <span className="app-notification-indicator" />
                  <div className="app-notification-copy">
                    <p>{notification.message}</p>
                    <time>{new Date(notification.createdAt).toLocaleDateString()} · {new Date(notification.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
                    {((notification.type === "join_request" || notification.type === "invitation") && notification.status === "pending") && (
                      <div className="app-notification-actions">
                        <button onClick={() => handleJoinRequest(notification._id, notification.workspace, notification.sender, "accepted")}>Accept</button>
                        <button onClick={() => handleJoinRequest(notification._id, notification.workspace, notification.sender, "rejected")}>Reject</button>
                      </div>
                    )}
                    {notification.type === "join_request" && notification.status !== "pending" && (
                      <span className={`app-notification-status ${notification.status}`}>{notification.status}</span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default MainOutlet;
