import { useEffect, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import axios from "axios";
import { api } from "../../axios";
import useAuth from "../../context/AuthContext";
import {
  User,
  Building2,
  Bell,
  Loader2,
  Shield,
  Mail,
  Lock,
  Image,
  Trash2,
  Users,
  Crown,
  UserIcon,
  AlertTriangle,
  ArrowRightLeft,
  MessageSquare,
  ShieldAlert,
  LogOut,
} from "lucide-react";
import "./settings.css";

type SettingsTab = "profile" | "workspace" | "notifications";

interface OutletContext {
  refreshUserData: () => Promise<void>;
  refreshWorkspaces: () => Promise<void>;
}

interface UserData {
  _id: string;
  name: string;
  email: string;
  avatar?: string;
  googleId?: string;
}

interface Member {
  role: string;
  user: { _id: string; name: string; email: string };
}

interface Workspace {
  _id: string;
  name: string;
  slug: string;
  avatar?: string;
  owner: string | { _id: string };
  members: Member[];
}

interface NotificationPrefs {
  cardMoves: boolean;
  messages: boolean;
  joinRequests: boolean;
}

const inputClass =
  "settings-input";

const cardClass = "settings-card";

const getInitials = (name: string) =>
  name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

const Toggle = ({
  enabled,
  onChange,
  label,
  description,
  icon: Icon,
}: {
  enabled: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description: string;
  icon: React.ElementType;
}) => (
  <div className="settings-toggle-row">
    <div className="settings-toggle-content">
      <div className="settings-toggle-icon">
        <Icon size={16} />
      </div>
      <div className="settings-toggle-copy">
        <p>{label}</p>
        <span>{description}</span>
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label={label}
      onClick={() => onChange(!enabled)}
      className={`settings-switch${enabled ? " is-enabled" : ""}`}
    >
      <span />
    </button>
  </div>
);

const Settings = () => {
  const navigate = useNavigate();
  const { refreshUserData, refreshWorkspaces } = useOutletContext<OutletContext>();
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [user, setUser] = useState<UserData | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>({
    cardMoves: true,
    messages: true,
    joinRequests: true,
  });

  const [name, setName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");

  const [wsName, setWsName] = useState("");
  const [wsAvatar, setWsAvatar] = useState("");
  const [isUploadingWsImage, setIsUploadingWsImage] = useState(false);
  const [deleteWsConfirm, setDeleteWsConfirm] = useState("");
  const {setIsLoggedIn}= useAuth()
  const adminWorkspaces = workspaces.filter((ws) =>
    ws.members?.some(
      (m) => m?.user?._id === user?._id && m?.role === "admin"
    )
  );

  const showToast = (type: "success" | "error", text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  };

  useEffect(() => {
    const fetchAll = async () => {
      try {
        setLoading(true);
        const [userRes, wsRes, prefsRes] = await Promise.all([
          api.get("/api/auth/user-info"),
          api.get("/api/workspace/get-all"),
          api.get("/api/auth/notification-preferences"),
        ]);
        setUser(userRes.data);
        setName(userRes.data.name);
        setNewEmail(userRes.data.email);
        setAvatarUrl(userRes.data.avatar || "");
        setWorkspaces(wsRes.data);
        setNotifPrefs(prefsRes.data);
        const adminWs = wsRes.data.filter((ws: Workspace) =>
          ws.members?.some(
            (m: Member) =>
              m?.user?._id === userRes.data._id && m?.role === "admin"
          )
        );
        if (adminWs.length > 0) {
          setSelectedWorkspaceId(adminWs[0]._id);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchAll();
  }, []);

  useEffect(() => {
    if (!selectedWorkspaceId) return;
    const fetchWs = async () => {
      try {
        const res = await api.get(`/api/workspace/${selectedWorkspaceId}`);
        setWorkspace(res.data);
        setWsName(res.data.name);
        setWsAvatar(res.data.avatar || "");
      } catch (err) {
        console.error(err);
      }
    };
    fetchWs();
  }, [selectedWorkspaceId]);

  const handleUpdateName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch("/api/auth/profile", { name });
      setUser(res.data);
      await refreshUserData();
      showToast("success", "Name updated successfully");
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to update name");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch("/api/auth/email", { email: newEmail, password: emailPassword });
      setUser(res.data);
      await refreshUserData();
      setEmailPassword("");
      showToast("success", "Email updated successfully");
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to update email");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      showToast("error", "Passwords do not match");
      return;
    }
    setSaving(true);
    try {
      await api.patch("/api/auth/password", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast("success", "Password updated successfully");
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to update password");
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingImage(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", "shipit_avatar");

    try {
      const response = await axios.post(
        "https://api.cloudinary.com/v1_1/dhxvrjcoc/image/upload",
        formData
      );
      const secureUrl = response.data.secure_url;
      setAvatarUrl(secureUrl);

      const res = await api.patch("/api/auth/avatar", { avatar: secureUrl });
      setUser(res.data);
      await refreshUserData();
      showToast("success", "Profile picture updated");
    } catch (error: any) {
      console.log(error.response?.data);
      showToast("error", "Failed to upload image. Please try again.");
    } finally {
      setIsUploadingImage(false);
      e.target.value = "";
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.confirm("Are you sure? This action cannot be undone.")) return;
    setSaving(true);
    try {
      await api.delete("/api/auth/account", { data: { password: deletePassword } });
      localStorage.clear();
      navigate("/login");
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to delete account");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateWorkspaceName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkspaceId) return;
    setSaving(true);
    try {
      const res = await api.put(`/api/workspace/update/${selectedWorkspaceId}`, { name: wsName });
      setWorkspace(res.data);
      setWorkspaces((prev) =>
        prev.map((ws) => (ws._id === selectedWorkspaceId ? { ...ws, name: wsName } : ws))
      );
      await refreshWorkspaces();
      showToast("success", "Workspace name updated");
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to update workspace");
    } finally {
      setSaving(false);
    }
  };

  const handleWsFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedWorkspaceId) return;

    setIsUploadingWsImage(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", "shipit_avatar");

    try {
      const response = await axios.post(
        "https://api.cloudinary.com/v1_1/dhxvrjcoc/image/upload",
        formData
      );
      const secureUrl = response.data.secure_url;
      setWsAvatar(secureUrl);

      const res = await api.put(`/api/workspace/update/${selectedWorkspaceId}`, {
        avatar: secureUrl,
      });
      setWorkspace(res.data);
      setWorkspaces((prev) =>
        prev.map((ws) => (ws._id === selectedWorkspaceId ? { ...ws, avatar: secureUrl } : ws))
      );
      await refreshWorkspaces();
      showToast("success", "Workspace icon updated");
    } catch (error: any) {
      console.log(error.response?.data);
      showToast("error", "Failed to upload image. Please try again.");
    } finally {
      setIsUploadingWsImage(false);
      e.target.value = "";
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!selectedWorkspaceId || !window.confirm("Remove this member from the workspace?")) return;
    try {
      const res = await api.delete(`/api/workspace/${selectedWorkspaceId}/members/${memberId}`);
      setWorkspace(res.data);
      showToast("success", "Member removed");
      await refreshWorkspaces();
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to remove member");
    }
  };

  const handleChangeRole = async (memberId: string, role: string) => {
    if (!selectedWorkspaceId) return;
    try {
      const res = await api.patch(`/api/workspace/${selectedWorkspaceId}/members/${memberId}/role`, { role });
      setWorkspace(res.data);
      showToast("success", "Role updated");
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to update role");
    }
  };
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 2500);
    return () => clearTimeout(timer);
  }, [armed]);

  const handleClick = () => {
    if (armed) {
      logoutHandler();
      setArmed(false);
    } else {
      setArmed(true);
    }
  };
  const logoutHandler= async()=>{
    try{
     const res= await api.post("/api/auth/logout")
     if(res.status===200){
      localStorage.clear()
      setIsLoggedIn(false)
     }
     
    }catch(err){
      console.log(err)
    }
  }
  const handleDeleteWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorkspaceId || deleteWsConfirm !== workspace?.name) return;
    if (!window.confirm("Delete this workspace permanently? All projects and data will be lost.")) return;
    setSaving(true);
    try {
      await api.delete(`/api/workspace/delete/${selectedWorkspaceId}`);
      setWorkspaces((prev) => prev.filter((ws) => ws._id !== selectedWorkspaceId));
      const remaining = adminWorkspaces.filter((ws) => ws._id !== selectedWorkspaceId);
      setSelectedWorkspaceId(remaining[0]?._id || "");
      setWorkspace(null);
      setDeleteWsConfirm("");
      showToast("success", "Workspace deleted");
      await refreshWorkspaces();
    } catch (err: any) {
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to delete workspace");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleNotif = async (key: keyof NotificationPrefs, value: boolean) => {
    const updated = { ...notifPrefs, [key]: value };
    setNotifPrefs(updated);
    try {
      await api.patch("/api/auth/notification-preferences", { [key]: value });
    } catch (err: any) {
      setNotifPrefs(notifPrefs);
      showToast("error", err.response?.data?.error || err.response?.data?.message || "Failed to update preference");
    }
  };

  const tabs: { id: SettingsTab; label: string; description: string; icon: React.ElementType }[] = [
    { id: "profile", label: "Profile", description: "Account and security", icon: User },
    ...(adminWorkspaces.length > 0
      ? [{ id: "workspace" as SettingsTab, label: "Workspace", description: "Members and access", icon: Building2 }]
      : []),
    { id: "notifications", label: "Notifications", description: "Your alert preferences", icon: Bell },
  ];

  if (loading) {
    return (
      <div className="settings-loading">
        <div>
          <Loader2 className="settings-spinner" />
          <p>Loading your settings…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="settings-page">
        {message && (
          <div
            className={`settings-toast${message.type === "error" ? " is-error" : ""}`}
            role={message.type === "error" ? "alert" : "status"}
            aria-live="polite"
          >
            {message.text}
          </div>
        )}

        <header className="settings-header">
          <div>
            <p className="settings-eyebrow">Preferences</p>
            <h1>Settings</h1>
            <p>Manage your account, workspace access, and notifications.</p>
          </div>
          {user && (
            <div className="settings-user-summary">
              <span>{user.avatar ? <img src={user.avatar} alt="" /> : getInitials(user.name)}</span>
              <div>
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </div>
            </div>
          )}
        </header>

        <div className="settings-layout">
          <nav className="settings-nav" aria-label="Settings sections">
            <p className="settings-nav-heading">Manage</p>
            {tabs.map(({ id, label, description, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={activeTab === id ? "page" : undefined}
                onClick={() => setActiveTab(id)}
                className={`settings-nav-item${activeTab === id ? " is-active" : ""}`}
              >
                <span className="settings-nav-icon"><Icon size={16} /></span>
                <span className="settings-nav-copy">
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
              </button>
            ))}
          </nav>

          <main className="settings-content">
        {activeTab === "profile" && (
          <div className="settings-section-stack">
            <div className="settings-card-grid settings-identity-grid">
            <div className={cardClass}>
              <h2 className="settings-card-title">
                <Image className="h-5 w-5 text-zinc-500" />
                Profile Picture
              </h2>
              <div className="settings-avatar-control">
                <div className="relative group cursor-pointer">
                  <div
                    className={`w-20 h-20 rounded-full border-2 border-dashed flex items-center justify-center overflow-hidden bg-[#2C2C2E] transition-all duration-300 border-zinc-700 group-hover:border-indigo-500/50`}
                  >
                    {isUploadingImage ? (
                      <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
                    ) : avatarUrl ? (
                      <img src={avatarUrl} alt="Profile" className="w-full h-full object-cover" />
                    ) : (
                      <div className="settings-avatar-placeholder">
                        {user ? getInitials(user.name) : "?"}
                      </div>
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                    aria-label="Upload a new profile picture"
                    onChange={handleFileChange}
                    disabled={isUploadingImage}
                  />
                </div>
                <p className="text-sm text-zinc-400">
                  {isUploadingImage ? "Uploading..." : "Click to upload a new profile picture"}
                </p>
            </div>
            </div>

            <div className={cardClass}>
              <h2 className="settings-card-title">
                <User className="h-5 w-5 text-zinc-500" />
                Update Name
              </h2>
              <form onSubmit={handleUpdateName} className="settings-form">
                <label className="settings-field-label" htmlFor="settings-profile-name">Your name</label>
                <input
                  id="settings-profile-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  placeholder="Your name"
                  required
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="settings-button settings-button-primary"
                >
                  Save Name
                </button>
              </form>
            </div>
            </div>

            <div className={`settings-card-grid settings-account-grid${user?.googleId ? " has-single-card" : ""}`}>
            <div className={cardClass}>
              <h2 className="settings-card-title">
                <Mail className="h-5 w-5 text-zinc-500" />
                Change Email
              </h2>
              <form onSubmit={handleUpdateEmail} className="settings-form">
                <label className="settings-field-label" htmlFor="settings-new-email">New email address</label>
                <input
                  id="settings-new-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className={inputClass}
                  placeholder="New email address"
                  required
                />
                <label className="settings-field-label" htmlFor="settings-email-password">Current password</label>
                <input
                  id="settings-email-password"
                  type="password"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Current password to confirm"
                  required
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="settings-button settings-button-primary"
                >
                  Update Email
                </button>
              </form>
            </div>
         { (!user?.googleId) &&
            (<div className={cardClass}>
              <h2 className="settings-card-title">
                <Lock className="h-5 w-5 text-zinc-500" />
                Change Password
              </h2>
              <form onSubmit={handleUpdatePassword} className="settings-form">
                <label className="settings-field-label" htmlFor="settings-current-password">Current password</label>
                <input
                  id="settings-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Current password"
                  required
                />
                <label className="settings-field-label" htmlFor="settings-new-password">New password</label>
                <input
                  id="settings-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                  placeholder="New password"
                  required
                  minLength={6}
                />
                <label className="settings-field-label" htmlFor="settings-confirm-password">Confirm new password</label>
                <input
                  id="settings-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Confirm new password"
                  required
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="settings-button settings-button-primary"
                >
                  Update Password
                </button>
              </form>
            </div>
             )}
            </div>
            <div className="settings-card settings-card-danger">
              <h2 className="settings-card-title">
                <AlertTriangle className="h-5 w-5" />
                Delete Account
              </h2>
              <p className="settings-card-description">
                Permanently delete your account and all associated data. This cannot be undone.
              </p>
              <form onSubmit={handleDeleteAccount} className="settings-form">
                <label className="settings-field-label" htmlFor="settings-delete-password">Password</label>
                <input
                  id="settings-delete-password"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="settings-input settings-input-danger"
                  placeholder="Enter your password to confirm"
                  required
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="settings-button settings-button-danger"
                >
                  Delete Account
                </button>
              </form>
            </div> 
            <div className="settings-logout-card">
      <button
        type="button"
        onClick={handleClick}
        className={`settings-button${armed ? " settings-button-danger" : " settings-button-secondary"}`}
      >
        {armed ? (
          <>
            <ShieldAlert size={16} className="animate-pulse" />
            Click to confirm
          </>
        ) : (
          <>
            <LogOut size={16} />
            Logout
          </>
        )}
      </button>
    </div>
          </div>
        )}

        {activeTab === "workspace" && adminWorkspaces.length > 0 && (
          <div className="settings-section-stack">
            <div className={`${cardClass} settings-workspace-picker`}>
              <label className="settings-field-label" htmlFor="settings-workspace-picker">
                Select Workspace
              </label>
              <select
                id="settings-workspace-picker"
                value={selectedWorkspaceId}
                onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                className={inputClass}
              >
                {adminWorkspaces.map((ws) => (
                  <option key={ws._id} value={ws._id}>
                    {ws.name}
                  </option>
                ))}
              </select>
              <p className="settings-field-hint">Only workspaces you administer are available here.</p>
            </div>

            {workspace && (
              <>
                <div className={cardClass}>
                  <h2 className="settings-card-title">
                    <Building2 className="h-5 w-5 text-zinc-500" />
                    Workspace Details
                  </h2>

                  <div className="settings-workspace-details-grid">
                    <div>
                    <label className="settings-field-label">Workspace icon</label>
                    <div className="settings-avatar-control">
                      <div className="relative group cursor-pointer">
                        <div
                          className={`w-20 h-20 rounded-xl border-2 border-dashed flex items-center justify-center overflow-hidden bg-[#2C2C2E] transition-all duration-300 border-zinc-700 group-hover:border-indigo-500/50`}
                        >
                          {isUploadingWsImage ? (
                            <Loader2 className="w-6 h-6 text-indigo-500 animate-spin" />
                          ) : wsAvatar ? (
                            <img src={wsAvatar} alt="Workspace icon" className="w-full h-full object-cover" />
                          ) : (
                            <div className="settings-avatar-placeholder settings-avatar-workspace">
                              {getInitials(wsName)}
                            </div>
                          )}
                        </div>
                        <input
                          type="file"
                          accept="image/*"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                          aria-label="Upload a new workspace icon"
                          onChange={handleWsFileChange}
                          disabled={isUploadingWsImage}
                        />
                      </div>
                      <p className="text-sm text-zinc-400">
                        {isUploadingWsImage ? "Uploading..." : "Click to upload a new workspace icon"}
                      </p>
                    </div>
                    </div>

                  <form onSubmit={handleUpdateWorkspaceName} className="settings-form">
                    <div>
                      <label className="settings-field-label" htmlFor="settings-workspace-name">Workspace name</label>
                      <input
                        id="settings-workspace-name"
                        type="text"
                        value={wsName}
                        onChange={(e) => setWsName(e.target.value)}
                        className={inputClass}
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={saving}
                      className="settings-button settings-button-primary"
                    >
                      Save Name
                    </button>
                  </form>
                  </div>
                </div>

                <div className={cardClass}>
                  <h2 className="settings-card-title">
                    <Users className="h-5 w-5 text-zinc-500" />
                    Members ({workspace.members.filter(Boolean).length})
                  </h2>
                  <p className="settings-card-description">Manage roles and access for people in this workspace.</p>
                  <ul className="settings-member-list">
                    {workspace.members.map((member) => {
                      if (!member?.user) return null;
                      const isAdmin = member.role === "admin";
                      const isOwner =
                        (typeof workspace.owner === "object"
                          ? workspace.owner._id
                          : workspace.owner) === member.user._id;
                      const isSelf = member.user._id === user?._id;

                      return (
                        <li
                          key={member.user._id}
                          className="settings-member-row"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="settings-member-avatar">
                              {getInitials(member.user.name)}
                            </div>
                            <div className="min-w-0">
                              <p className="settings-member-name">
                                {member.user.name}
                                {isOwner && <Crown className="h-3.5 w-3.5 text-amber-500 shrink-0" />}
                              </p>
                              <p className="settings-member-email">{member.user.email}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {!isOwner && !isSelf && (
                              <>
                                <select
                                  value={member.role}
                                  onChange={(e) => handleChangeRole(member.user._id, e.target.value)}
                                  className="settings-input settings-role-select"
                                  aria-label={`Role for ${member.user.name}`}
                                >
                                  <option value="admin">Admin</option>
                                  <option value="member">Member</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMember(member.user._id)}
                                  className="settings-remove-button"
                                  title="Remove member"
                                  aria-label={`Remove ${member.user.name} from workspace`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                            {(isOwner || isSelf) && (
                              <div
                                className={`settings-role-badge${isAdmin ? " is-admin" : ""}`}
                              >
                                {isAdmin ? <Shield className="h-3 w-3" /> : <UserIcon className="h-3 w-3" />}
                                <span className="capitalize">{member.role}</span>
                              </div>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="settings-card settings-card-danger">
                  <h2 className="settings-card-title">
                    <Trash2 className="h-5 w-5" />
                    Delete Workspace
                  </h2>
                  <p className="settings-card-description">
                    Permanently delete this workspace and all its projects. Type the workspace name to confirm.
                  </p>
                  <form onSubmit={handleDeleteWorkspace} className="settings-form">
                    <label className="settings-field-label" htmlFor="settings-delete-workspace">Workspace name</label>
                    <input
                      id="settings-delete-workspace"
                      type="text"
                      value={deleteWsConfirm}
                      onChange={(e) => setDeleteWsConfirm(e.target.value)}
                      className="settings-input settings-input-danger"
                      placeholder={workspace.name}
                    />
                    <button
                      type="submit"
                      disabled={saving || deleteWsConfirm !== workspace.name}
                      className="settings-button settings-button-danger"
                    >
                      Delete Workspace
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        )}

        {activeTab === "notifications" && (
          <div className={cardClass}>
            <h2 className="settings-card-title">
              <Bell className="h-5 w-5 text-zinc-500" />
              Notification Preferences
            </h2>
            <p className="settings-card-description">
              Choose which notifications you want to receive.
            </p>
            <Toggle
              enabled={notifPrefs.cardMoves}
              onChange={(v) => handleToggleNotif("cardMoves", v)}
              label="Card moves"
              description="Get notified when cards assigned to you are moved"
              icon={ArrowRightLeft}
            />
            <Toggle
              enabled={notifPrefs.messages}
              onChange={(v) => handleToggleNotif("messages", v)}
              label="Messages"
              description="Get notified about new messages on your cards"
              icon={MessageSquare}
            />
           {/*  <Toggle
              enabled={notifPrefs.joinRequests}
              onChange={(v) => handleToggleNotif("joinRequests", v)}
              label="Join requests"
              description="Get notified when someone requests to join your workspace"
              icon={UserPlus}
            /> */}
          </div>
        )}
          </main>
        </div>
    </div>
  );
};

export default Settings;
