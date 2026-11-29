import { useEffect, useState } from "react";
import {
  LockKeyhole,
  LockKeyholeOpen,
  AlertTriangle,
  X,
  RefreshCw,
} from "lucide-react";

import "../styles/AdminUsersPage.css";

const API = "http://localhost:5000/api";

const emptyForm = {
  fullName: "",
  username: "",
  institutionalEmail: "",
  personalEmail: "",
  phone: "",
  institutionalCode: "",
  unitId: "",
  roleCode: "",
};

const statusLabels = {
  ACTIVE: "Hoạt động",
  PENDING: "Chờ kích hoạt / duyệt",
  SUSPENDED: "Đã khóa",
  REJECTED: "Đã từ chối",
};

export default function AdminUsersPage({
  token,
  onBack,
  onLogout,
  onOpenReviews,
}) {
  const [form, setForm] = useState(emptyForm);

  const [units, setUnits] = useState([]);
  const [roles, setRoles] = useState([]);
  const [users, setUsers] = useState([]);

  const [loading, setLoading] = useState(false);
  const [listLoading, setListLoading] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [activationUrl, setActivationUrl] = useState("");
  const [search, setSearch] = useState("");

  // Hộp xác nhận khóa / mở khóa
  const [selectedUser, setSelectedUser] = useState(null);
  const [action, setAction] = useState("");
  const [processing, setProcessing] = useState(false);

  async function request(url, options = {}) {
    const response = await fetch(`${API}${url}`, {
      ...options,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error("Backend trả về dữ liệu không hợp lệ.");
    }

    if (response.status === 401) {
      onLogout();
      throw new Error("Phiên đăng nhập đã hết hạn.");
    }

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Yêu cầu không thành công.");
    }

    return data;
  }

  async function loadData() {
    setListLoading(true);

    try {
      const [options, list] = await Promise.all([
        request("/admin/options"),
        request("/admin/users"),
      ]);

      setUnits(options.units || []);
      setRoles(options.roles || []);
      setUsers(list.users || []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setListLoading(false);
    }
  }

  useEffect(() => {
    loadData();

    // Chỉ tải khi trang được mở.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function update(field, value) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  // ========================================
  // TẠO TÀI KHOẢN VÀ LINK KÍCH HOẠT
  // ========================================

  async function handleSubmit(event) {
    event.preventDefault();

    setLoading(true);
    setError("");
    setMessage("");
    setActivationUrl("");

    try {
      const data = await request("/admin/users", {
        method: "POST",
        body: JSON.stringify(form),
      });

      setMessage(data.message);
      setActivationUrl(data.activationUrl || "");
      setForm(emptyForm);

      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(activationUrl);
      setMessage("Đã sao chép liên kết kích hoạt.");
    } catch {
      setError(
        "Không thể tự động sao chép. " + "Hãy chọn và sao chép liên kết.",
      );
    }
  }

  // ========================================
  // KHÓA / MỞ KHÓA TÀI KHOẢN
  // ========================================

  function openConfirm(user, nextAction) {
    setError("");
    setMessage("");

    setSelectedUser(user);
    setAction(nextAction);
  }

  function closeConfirm() {
    if (processing) return;

    setSelectedUser(null);
    setAction("");
  }

  async function confirmStatusChange() {
    if (!selectedUser || processing) return;

    const userId = selectedUser.id;
    const username = selectedUser.username;

    const endpoint =
      action === "suspend"
        ? `/admin/users/${userId}/suspend`
        : `/admin/users/${userId}/unsuspend`;

    setProcessing(true);
    setError("");
    setMessage("");

    try {
      const data = await request(endpoint, {
        method: "PATCH",
      });

      setSelectedUser(null);
      setAction("");

      // Cập nhật ngay trong bảng.
      // Sau đó đồng bộ lại bằng API.
      setUsers((previous) =>
        previous.map((user) =>
          String(user.id) === String(userId)
            ? {
                ...user,
                status: action === "suspend" ? "SUSPENDED" : "ACTIVE",
              }
            : user,
        ),
      );

      setMessage(
        data.message ||
          (action === "suspend"
            ? `Đã khóa tài khoản ${username}.`
            : `Đã mở khóa tài khoản ${username}.`),
      );

      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  }

  // ========================================
  // DANH SÁCH VÀ TÌM KIẾM
  // ========================================

  const filteredUsers = users.filter((user) => {
    const keyword = search.trim().toLowerCase();

    return [
      user.fullName,
      user.username,
      user.institutionalEmail,
      user.personalEmail,
      user.unitName,
      user.status,
      ...(user.roles || []).map((role) => role.name),
    ].some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(keyword),
    );
  });

  function isAdminAccount(user) {
    return (user.roles || []).some((role) => role.code === "ADMIN");
  }

  function renderActions(user) {
    const adminAccount = isAdminAccount(user);

    if (adminAccount) {
      return (
        <span style={{ color: "#64748b", fontSize: 13 }}>Tài khoản Admin</span>
      );
    }

    if (user.status === "ACTIVE") {
      return (
        <button
          type="button"
          onClick={() => openConfirm(user, "suspend")}
          disabled={processing}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 11px",
            background: "#fff7ed",
            color: "#c2410c",
            border: "1px solid #fed7aa",
            borderRadius: 7,
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <LockKeyhole size={15} />
          Khóa
        </button>
      );
    }

    if (user.status === "SUSPENDED") {
      return (
        <button
          type="button"
          onClick={() => openConfirm(user, "unsuspend")}
          disabled={processing}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "8px 11px",
            background: "#ecfdf5",
            color: "#15803d",
            border: "1px solid #bbf7d0",
            borderRadius: 7,
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <LockKeyholeOpen size={15} />
          Mở khóa
        </button>
      );
    }

    return (
      <span style={{ color: "#94a3b8", fontSize: 13 }}>Không áp dụng</span>
    );
  }

  return (
    <div className="admin-users-page">
      <div className="admin-users-container">
        {/* TIÊU ĐỀ TRANG */}
        <div className="admin-users-top">
          <div>
            <button
              type="button"
              className="admin-back-button"
              onClick={onBack}
            >
              ← Trở về tổng quan
            </button>

            <h1>Quản lý tài khoản</h1>

            <p>Tạo tài khoản, cấp vai trò và quản lý người sử dụng hệ thống.</p>
          </div>
        </div>

        {/* TẠO TÀI KHOẢN */}
        <section className="admin-users-card">
          <h2>Tạo tài khoản mới</h2>

          <p className="admin-users-description">
            Tài khoản được tạo ở trạng thái chờ kích hoạt. Người dùng sẽ tự đặt
            mật khẩu thông qua liên kết.
          </p>

          <form onSubmit={handleSubmit}>
            <div className="admin-users-grid">
              <div className="admin-form-field">
                <label>Họ và tên *</label>
                <input
                  value={form.fullName}
                  onChange={(e) => update("fullName", e.target.value)}
                  placeholder="Nguyễn Văn A"
                  required
                />
              </div>

              <div className="admin-form-field">
                <label>Tên đăng nhập *</label>
                <input
                  value={form.username}
                  onChange={(e) => update("username", e.target.value)}
                  placeholder="nguyenvana"
                  autoComplete="off"
                  required
                />
              </div>

              <div className="admin-form-field">
                <label>Email trường / đơn vị *</label>
                <input
                  type="email"
                  value={form.institutionalEmail}
                  onChange={(e) => update("institutionalEmail", e.target.value)}
                  placeholder="Email công việc hoặc học tập"
                  required
                />
              </div>

              <div className="admin-form-field">
                <label>Email cá nhân *</label>
                <input
                  type="email"
                  value={form.personalEmail}
                  onChange={(e) => update("personalEmail", e.target.value)}
                  placeholder="Email cá nhân"
                  required
                />
              </div>

              <div className="admin-form-field">
                <label>Số điện thoại *</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => update("phone", e.target.value)}
                  placeholder="Số điện thoại liên hệ"
                  required
                />
              </div>

              <div className="admin-form-field">
                <label>Mã cán bộ / Mã sinh viên</label>
                <input
                  value={form.institutionalCode}
                  onChange={(e) => update("institutionalCode", e.target.value)}
                  placeholder="Có thể để trống"
                />
              </div>

              <div className="admin-form-field">
                <label>Khoa / Phòng ban *</label>
                <select
                  value={form.unitId}
                  onChange={(e) => update("unitId", e.target.value)}
                  required
                >
                  <option value="">-- Chọn đơn vị --</option>

                  {units.map((unit) => (
                    <option key={unit.Id} value={unit.Id}>
                      {unit.Name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="admin-form-field">
                <label>Chức vụ / Nhóm quyền *</label>
                <select
                  value={form.roleCode}
                  onChange={(e) => update("roleCode", e.target.value)}
                  required
                >
                  <option value="">-- Chọn vai trò --</option>

                  {roles.map((role) => (
                    <option key={role.Code} value={role.Code}>
                      {role.Name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              className="admin-create-button"
              disabled={loading}
            >
              {loading ? "Đang tạo tài khoản..." : "Tạo tài khoản"}
            </button>
          </form>

          {error && (
            <p className="admin-error" role="alert">
              {error}
            </p>
          )}

          {message && (
            <p className="admin-success" role="status">
              {message}
            </p>
          )}

          {activationUrl && (
            <div className="admin-activation-box">
              <h3>Liên kết kích hoạt thử nghiệm</h3>

              <p>
                Liên kết có hiệu lực 24 giờ, chỉ sử dụng một lần. Chưa tự động
                gửi email.
              </p>

              <input
                value={activationUrl}
                readOnly
                aria-label="Liên kết kích hoạt"
              />

              <button
                type="button"
                onClick={copyLink}
                className="admin-copy-button"
              >
                Sao chép liên kết
              </button>

              <button
                type="button"
                onClick={onOpenReviews}
                style={{
                  background: "#07529a",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  padding: "12px 18px",
                  fontWeight: 600,
                  cursor: "pointer",
                  marginBottom: "20px",
                }}
              >
                Hồ sơ đăng ký chờ xét duyệt
              </button>
            </div>
          )}
        </section>

        {/* DANH SÁCH TÀI KHOẢN */}
        <section className="admin-users-card">
          <div className="admin-list-header">
            <h2>Danh sách tài khoản ({users.length})</h2>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên, email, đơn vị..."
              />

              <button
                type="button"
                onClick={loadData}
                disabled={listLoading || processing}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "10px 12px",
                  border: "1px solid #cbd5e1",
                  borderRadius: 8,
                  color: "#07529a",
                  background: "#fff",
                  cursor: "pointer",
                }}
              >
                <RefreshCw size={17} />
                Làm mới
              </button>
            </div>
          </div>

          <div className="admin-table-scroll">
            <table className="admin-users-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Họ tên</th>
                  <th>Tên đăng nhập</th>
                  <th>Đơn vị</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>

              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td>{user.id}</td>

                    <td>
                      <strong>{user.fullName}</strong>
                      <small>{user.institutionalEmail}</small>
                    </td>

                    <td>{user.username || "—"}</td>

                    <td>{user.unitName || "—"}</td>

                    <td>
                      {(user.roles || []).map((role) => role.name).join(", ") ||
                        "—"}
                    </td>

                    <td>
                      <span
                        className={
                          user.status === "ACTIVE"
                            ? "account-active"
                            : "account-pending"
                        }
                        style={
                          user.status === "SUSPENDED"
                            ? {
                                background: "#fee2e2",
                                color: "#b91c1c",
                              }
                            : undefined
                        }
                      >
                        {statusLabels[user.status] || user.status}
                      </span>
                    </td>

                    <td>{renderActions(user)}</td>
                  </tr>
                ))}

                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan="7" className="admin-empty">
                      Không tìm thấy tài khoản
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* HỘP XÁC NHẬN KHÓA / MỞ KHÓA */}
      {selectedUser && (
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.6)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 1000,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Xác nhận thay đổi trạng thái"
            style={{
              width: "min(460px, 100%)",
              background: "#ffffff",
              borderRadius: 12,
              padding: 25,
              boxShadow: "0 12px 45px rgba(0, 0, 0, 0.2)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <h3
                style={{
                  margin: 0,
                  color: "#07529a",
                  fontSize: 20,
                }}
              >
                {action === "suspend"
                  ? "Xác nhận khóa tài khoản"
                  : "Xác nhận mở khóa tài khoản"}
              </h3>

              <button
                type="button"
                onClick={closeConfirm}
                disabled={processing}
                aria-label="Đóng"
                style={{
                  background: "#f1f5f9",
                  border: 0,
                  borderRadius: 8,
                  padding: 8,
                  cursor: "pointer",
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div
              style={{
                marginTop: 20,
                padding: 15,
                background: "#f8fafc",
                borderRadius: 8,
                lineHeight: 1.8,
              }}
            >
              <div>
                <strong>Họ tên:</strong> {selectedUser.fullName}
              </div>

              <div>
                <strong>Tên đăng nhập:</strong> {selectedUser.username}
              </div>

              <div>
                <strong>Đơn vị:</strong> {selectedUser.unitName || "—"}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                gap: 10,
                alignItems: "flex-start",
                marginTop: 18,
                padding: 12,
                borderRadius: 8,
                background: action === "suspend" ? "#fff7ed" : "#ecfdf5",
                color: action === "suspend" ? "#9a3412" : "#166534",
                lineHeight: 1.6,
              }}
            >
              <AlertTriangle size={21} style={{ flexShrink: 0 }} />

              <span>
                {action === "suspend"
                  ? "Tài khoản này sẽ không thể đăng nhập hoặc tiếp tục sử dụng API bằng phiên đăng nhập cũ. Dữ liệu và công văn của tài khoản vẫn được giữ nguyên."
                  : "Tài khoản sẽ được phép đăng nhập và sử dụng hệ thống trở lại theo các quyền đã được cấp."}
              </span>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                marginTop: 24,
              }}
            >
              <button
                type="button"
                onClick={closeConfirm}
                disabled={processing}
                style={{
                  padding: "11px 17px",
                  background: "#fff",
                  border: "1px solid #cbd5e1",
                  borderRadius: 8,
                  color: "#334155",
                  cursor: "pointer",
                }}
              >
                Hủy
              </button>

              <button
                type="button"
                onClick={confirmStatusChange}
                disabled={processing}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "11px 17px",
                  border: 0,
                  borderRadius: 8,
                  background: action === "suspend" ? "#c2410c" : "#15803d",
                  color: "#fff",
                  fontWeight: 600,
                  cursor: processing ? "wait" : "pointer",
                }}
              >
                {action === "suspend" ? (
                  <LockKeyhole size={17} />
                ) : (
                  <LockKeyholeOpen size={17} />
                )}

                {processing
                  ? "Đang xử lý..."
                  : action === "suspend"
                    ? "Xác nhận khóa"
                    : "Xác nhận mở khóa"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
