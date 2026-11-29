import { useCallback, useEffect, useState } from "react";

import {
  Bell,
  UserRound,
  LogOut,
  LayoutDashboard,
  Inbox,
  Send,
  ClipboardList,
  FileWarning,
  Users,
  ClipboardCheck,
  ShieldCheck,
  RefreshCw,
  ChevronRight,
  CheckCheck,
} from "lucide-react";

import logoQNU from "../assets/logoQNU.jpg";
import "../styles/DashboardPage.css";

const API_URL = "http://localhost:5000/api";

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

function formatNotificationTime(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleString("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

export default function DashboardPage({
  user,
  token,
  onLogout,
  onOpenUsers,
  onOpenReviews,
  onOpenIncoming,
  onOpenOutgoing,
  onOpenAssignments,
  onOpenWorkflow,
}) {
  const isAdmin = hasRole(user, "ADMIN");

  const canOpenAssignments = [
    "ADMIN",
    "LANH_DAO",
    "TRUONG_DON_VI",
    "VAN_THU",
    "GIANG_VIEN",
    "NHAN_VIEN",
  ].some((role) => hasRole(user, role));

  const [pendingCount, setPendingCount] = useState(0);
  const [stats, setStats] = useState({
    IncomingTotal: 0,
    OutgoingTotal: 0,
    MyPendingTasks: 0,
    UrgentTotal: 0,
  });

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [bellOpen, setBellOpen] = useState(false);
  const [notificationError, setNotificationError] = useState("");

  const [checkingRole, setCheckingRole] = useState(false);
  const [roleMessage, setRoleMessage] = useState("");

  const fullName =
    user?.FullName ||
    user?.fullName ||
    user?.Username ||
    user?.username ||
    "Người dùng";

  const username = user?.Username || user?.username || "";

  const loadStats = useCallback(async () => {
    if (!token) return;
    try {
      const response = await fetch(`${API_URL}/dashboard/stats`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = await response.json();
      if (data.success && data.stats) {
        setStats(data.stats);
      }
    } catch (error) {
      console.error("Dashboard stats:", error);
    }
  }, [token]);

  const loadPendingCount = useCallback(async () => {
    if (!isAdmin || !token) return;

    try {
      const response = await fetch(`${API_URL}/admin/registration-reviews`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });

      if (!response.ok) return;

      const data = await response.json();

      if (data.success) {
        setPendingCount(
          Number.isFinite(Number(data.count))
            ? Number(data.count)
            : (data.registrations || []).length,
        );
      }
    } catch (error) {
      console.error("Pending registrations:", error);
    }
  }, [isAdmin, token]);

  const loadNotifications = useCallback(async () => {
    if (!token) return;

    try {
      const response = await fetch(`${API_URL}/notifications`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error("Không thể tải thông báo");
      }

      const data = await response.json();

      if (!data.success) {
        throw new Error("API thông báo trả về lỗi");
      }

      setNotifications(data.notifications || []);
      setUnreadCount(Number(data.unreadCount) || 0);
      setNotificationError("");
    } catch (error) {
      console.error("Load notifications:", error);
      setNotificationError("Không thể cập nhật thông báo.");
    }
  }, [token]);

  useEffect(() => {
    loadNotifications();
    loadStats();

    if (isAdmin) {
      loadPendingCount();
    }

    const interval = setInterval(() => {
      loadNotifications();
      loadStats();
      if (isAdmin) {
        loadPendingCount();
      }
    }, 15000);

    return () => clearInterval(interval);
  }, [isAdmin, loadNotifications, loadPendingCount, loadStats]);

  async function markAsRead(notification) {
    try {
      const response = await fetch(
        `${API_URL}/notifications/${notification.Id}/read`,
        {
          method: "PATCH",
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      if (!response.ok) {
        throw new Error("Không thể đánh dấu đã đọc");
      }

      await loadNotifications();

      if (
        isAdmin &&
        notification.RelatedType === "USER" &&
        typeof onOpenReviews === "function"
      ) {
        onOpenReviews();
      }
    } catch {
      setNotificationError("Không thể cập nhật trạng thái thông báo.");
    }
  }

  async function markAllAsRead() {
    try {
      const response = await fetch(`${API_URL}/notifications/read-all`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        throw new Error("Không thể cập nhật");
      }

      await loadNotifications();
    } catch {
      setNotificationError("Không thể đánh dấu tất cả đã đọc.");
    }
  }

  async function checkAdminPermission() {
    setCheckingRole(true);
    setRoleMessage("");

    try {
      const response = await fetch(`${API_URL}/auth/admin-check`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();

      setRoleMessage(
        response.ok
          ? data.message || "Quyền Admin hợp lệ."
          : data.message || "Không có quyền Admin.",
      );
    } catch {
      setRoleMessage("Không thể kết nối Backend.");
    } finally {
      setCheckingRole(false);
    }
  }

  const summaryCards = [
    {
      label: "Công văn đến",
      value: stats.IncomingTotal ?? 0,
      icon: Inbox,
      description: "Xem công văn đến theo phân quyền",
      onClick: onOpenIncoming,
    },
    {
      label: "Công văn đi",
      value: stats.OutgoingTotal ?? 0,
      icon: Send,
      description: "Xem công văn đi theo phân quyền",
      onClick: onOpenOutgoing,
    },
    {
      label: "Công việc cần xử lý",
      value: stats.MyPendingTasks ?? 0,
      icon: ClipboardList,
      description: "Công văn giao cho bạn chưa xong",
      onClick: canOpenAssignments ? onOpenAssignments : undefined,
    },
    {
      label: "Công văn khẩn",
      value: stats.UrgentTotal ?? 0,
      icon: FileWarning,
      description: "Văn bản Khẩn / Thượng khẩn / Hỏa tốc",
      onClick: onOpenWorkflow,
    },
  ];

  return (
    <div className="qnu-dashboard">
      {/* HEADER */}
      <header className="qnu-topbar">
        <div className="qnu-brand">
          <img
            className="qnu-brand-logo"
            src={logoQNU}
            alt="Logo Trường Đại học Quy Nhơn"
          />

          <div className="qnu-brand-text">
            <h1>TRƯỜNG ĐẠI HỌC QUY NHƠN</h1>
            <p>HỆ THỐNG QUẢN LÝ CÔNG VĂN</p>
          </div>
        </div>

        <div className="qnu-top-actions">
          {/* CHUÔNG THÔNG BÁO */}
          <div className="qnu-bell-container">
            <button
              type="button"
              className="qnu-bell-button"
              aria-label={`Thông báo, ${unreadCount} chưa đọc`}
              aria-expanded={bellOpen}
              onClick={() => {
                setBellOpen((current) => !current);
                loadNotifications();
              }}
            >
              <Bell size={23} strokeWidth={2} />

              {unreadCount > 0 && (
                <span className="qnu-bell-count">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div
                className="qnu-notification-panel"
                style={{ maxHeight: "min(70vh, 540px)", overflowY: "auto" }}
              >
                <div
                  className="qnu-notification-title"
                  style={{ justifyContent: "space-between" }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 9 }}
                  >
                    <Bell size={19} />
                    <h3>Thông báo</h3>
                  </div>

                  <span style={{ fontSize: 12, color: "#64748b" }}>
                    {unreadCount} chưa đọc
                  </span>
                </div>

                {notificationError && (
                  <p className="qnu-notice-error">{notificationError}</p>
                )}

                {notifications.length === 0 ? (
                  <p
                    style={{
                      padding: "16px 0",
                      color: "#64748b",
                      fontSize: 14,
                    }}
                  >
                    Hiện chưa có thông báo.
                  </p>
                ) : (
                  <>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllAsRead}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 7,
                          width: "100%",
                          padding: 9,
                          marginBottom: 10,
                          background: "#e9f2fd",
                          color: "#07529a",
                          border: 0,
                          borderRadius: 8,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        <CheckCheck size={16} />
                        Đánh dấu tất cả đã đọc
                      </button>
                    )}

                    {notifications.map((notification) => {
                      const isRead = Boolean(notification.IsRead);

                      return (
                        <button
                          key={notification.Id}
                          type="button"
                          onClick={() => markAsRead(notification)}
                          style={{
                            display: "block",
                            width: "100%",
                            padding: "13px 11px",
                            border: 0,
                            borderBottom: "1px solid #e2e8f0",
                            borderRadius: 0,
                            textAlign: "left",
                            background: isRead ? "#ffffff" : "#eff6ff",
                            color: "#263447",
                            cursor: "pointer",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                            }}
                          >
                            <strong
                              style={{
                                fontSize: 14,
                                fontWeight: isRead ? 500 : 700,
                              }}
                            >
                              {notification.Title}
                            </strong>

                            {!isRead && (
                              <span
                                style={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: "50%",
                                  background: "#07529a",
                                  flexShrink: 0,
                                }}
                              />
                            )}
                          </div>

                          <p
                            style={{
                              margin: "6px 0",
                              fontSize: 13,
                              color: "#475569",
                              lineHeight: 1.5,
                            }}
                          >
                            {notification.Message}
                          </p>

                          <span style={{ color: "#94a3b8", fontSize: 12 }}>
                            {formatNotificationTime(notification.CreatedAt)}
                          </span>
                        </button>
                      );
                    })}
                  </>
                )}

                {isAdmin && pendingCount > 0 && (
                  <button
                    type="button"
                    className="qnu-notification-link"
                    onClick={onOpenReviews}
                  >
                    {pendingCount} hồ sơ đang chờ duyệt
                    <ChevronRight size={17} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="qnu-user-display">
            <UserRound size={20} />
            <span>{fullName}</span>
          </div>

          <button className="qnu-logout" type="button" onClick={onLogout}>
            <LogOut size={17} />
            Đăng xuất
          </button>
        </div>
      </header>

      {/* MENU + NỘI DUNG */}
      <div className="qnu-main-layout">
        <aside className="qnu-sidebar">
          <div className="qnu-sidebar-title">MENU CHỨC NĂNG</div>

          <button type="button" className="qnu-nav-item active">
            <LayoutDashboard size={19} />
            <span>Trang tổng quan</span>
          </button>

          <div className="qnu-sidebar-section">NGHIỆP VỤ CÔNG VĂN</div>

          {/* CÔNG VĂN ĐẾN */}
          <button
            type="button"
            className="qnu-nav-item"
            onClick={onOpenIncoming}
          >
            <Inbox size={19} />
            <span>Công văn đến</span>
            <ChevronRight size={16} />
          </button>

          {/* CÔNG VĂN ĐI */}
          <button
            type="button"
            className="qnu-nav-item"
            onClick={onOpenOutgoing}
          >
            <Send size={19} />
            <span>Công văn đi</span>
            <ChevronRight size={16} />
          </button>

          {/* CÔNG VĂN ĐƯỢC GIAO */}
          {canOpenAssignments && (
            <button
              type="button"
              className="qnu-nav-item"
              onClick={onOpenAssignments}
            >
              <ClipboardList size={19} />
              <span>Công văn được giao</span>
              <ChevronRight size={16} />
            </button>
          )}

          {/* QUY TRÌNH XỬ LÝ */}
          <button
            type="button"
            className="qnu-nav-item"
            onClick={onOpenWorkflow}
          >
            <ClipboardList size={19} />
            <span>Quy trình xử lý</span>
            <ChevronRight size={16} />
          </button>

          {/* QUẢN TRỊ HỆ THỐNG */}
          {isAdmin && (
            <>
              <div className="qnu-sidebar-section">QUẢN TRỊ HỆ THỐNG</div>

              <button
                type="button"
                className="qnu-nav-item"
                onClick={onOpenUsers}
              >
                <Users size={19} />
                <span>Quản lý tài khoản</span>
              </button>

              <button
                type="button"
                className="qnu-nav-item"
                onClick={onOpenReviews}
              >
                <ClipboardCheck size={19} />
                <span>Hồ sơ chờ xét duyệt</span>

                {pendingCount > 0 && (
                  <span className="qnu-nav-count">{pendingCount}</span>
                )}
              </button>
            </>
          )}
        </aside>

        {/* TRANG TỔNG QUAN */}
        <main className="qnu-main-content">
          <div className="qnu-welcome">
            <h2>Trang tổng quan</h2>

            <p>
              Xin chào, <strong>{fullName}</strong>! Chào mừng đến với hệ thống
              quản lý công văn Trường Đại học Quy Nhơn.
            </p>
          </div>

          <div className="qnu-summary-grid">
            {summaryCards.map((card) => {
              const Icon = card.icon;

              return (
                <div
                  className="qnu-summary-card"
                  key={card.label}
                  onClick={card.onClick}
                  style={{ cursor: card.onClick ? "pointer" : "default" }}
                >
                  <div className="qnu-summary-heading">
                    <div className="qnu-summary-icon">
                      <Icon size={21} strokeWidth={1.9} />
                    </div>

                    <span>{card.label}</span>
                  </div>

                  <strong>{card.value}</strong>
                  <small>{card.description}</small>
                </div>
              );
            })}
          </div>

          {/* ADMIN */}
          {isAdmin && (
            <section className="qnu-admin-section">
              <div className="qnu-section-heading">
                <ShieldCheck size={22} />

                <div>
                  <h3>Quản trị hệ thống</h3>
                  <p>Quản lý tài khoản và xử lý hồ sơ đăng ký người dùng.</p>
                </div>
              </div>

              <div className="qnu-admin-buttons">
                <button type="button" onClick={onOpenUsers}>
                  <Users size={18} />
                  Quản lý tài khoản
                </button>

                <button type="button" onClick={onOpenReviews}>
                  <ClipboardCheck size={18} />
                  Hồ sơ chờ xét duyệt
                  {pendingCount > 0 && ` (${pendingCount})`}
                </button>

                <button
                  type="button"
                  className="qnu-refresh-button"
                  onClick={() => {
                    loadPendingCount();
                    loadNotifications();
                    loadStats();
                  }}
                  title="Cập nhật dữ liệu"
                >
                  <RefreshCw size={18} />
                </button>
              </div>
            </section>
          )}

          {/* TÀI KHOẢN */}
          <section className="qnu-account-section">
            <div className="qnu-section-heading">
              <UserRound size={22} />
              <h3>Thông tin tài khoản</h3>
            </div>

            <div className="qnu-account-grid">
              <p>
                <strong>Họ tên:</strong> {fullName}
              </p>

              <p>
                <strong>Tên đăng nhập:</strong> {username || "Chưa có"}
              </p>

              <p>
                <strong>Vai trò:</strong>{" "}
                {isAdmin ? "Quản trị viên" : "Người dùng hệ thống"}
              </p>
            </div>

            {isAdmin && (
              <>
                <button
                  type="button"
                  className="qnu-check-role"
                  onClick={checkAdminPermission}
                  disabled={checkingRole}
                >
                  <ShieldCheck size={17} />
                  {checkingRole ? "Đang kiểm tra..." : "Kiểm tra quyền Admin"}
                </button>

                {roleMessage && (
                  <p className="qnu-role-message">{roleMessage}</p>
                )}
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
