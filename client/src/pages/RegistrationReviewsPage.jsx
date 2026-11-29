import { useCallback, useEffect, useState } from "react";

import {
  ArrowLeft,
  RefreshCw,
  FileText,
  Eye,
  Download,
  X,
  ClipboardCheck,
  UserRound,
  Building2,
  Mail,
  Phone,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  XCircle,
  LoaderCircle,
} from "lucide-react";

import logoQNU from "../assets/logoQNU.jpg";
import "../styles/RegistrationReviewsPage.css";

const API_URL = "http://localhost:5000/api";

const SENSITIVE_ROLES = ["VAN_THU", "TRUONG_DON_VI", "LANH_DAO"];

export default function RegistrationReviewsPage({ token, onBack, onLogout }) {
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Xem giấy tờ
  const [preview, setPreview] = useState(null);
  const [previewLoadingId, setPreviewLoadingId] = useState(null);

  // Xét duyệt
  const [selectedUser, setSelectedUser] = useState(null);
  const [action, setAction] = useState("");
  const [reason, setReason] = useState("");
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [processing, setProcessing] = useState(false);

  const loadRegistrations = useCallback(async () => {
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/admin/registration-reviews`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Không thể tải hồ sơ");
      }

      setRegistrations(data.registrations || []);
      setError("");
    } catch (err) {
      setError(err.message || "Không thể kết nối Backend");
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  // Thu hồi URL tạm của file
  useEffect(() => {
    if (!preview?.url) return;

    return () => {
      URL.revokeObjectURL(preview.url);
    };
  }, [preview?.url]);

  // Đóng cửa sổ xem tài liệu bằng Escape
  useEffect(() => {
    function handleEscape(event) {
      if (event.key === "Escape" && !processing) {
        setPreview(null);
        setSelectedUser(null);
        setAction("");
      }
    }

    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("keydown", handleEscape);
    };
  }, [processing]);

  async function handlePreview(user) {
    if (previewLoadingId !== null) return;

    setError("");
    setPreviewLoadingId(user.Id);

    try {
      const response = await fetch(
        `${API_URL}/admin/registration-reviews/${user.Id}/proof`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        },
      );

      if (response.status === 401) {
        onLogout();
        return;
      }

      if (!response.ok) {
        let message = "Không thể xem giấy tờ";

        try {
          const data = await response.json();
          message = data.message || message;
        } catch {
          // Phản hồi lỗi có thể không phải JSON
        }

        throw new Error(message);
      }

      const blob = await response.blob();

      const type = blob.type.split(";")[0].toLowerCase().trim();

      const isPdf = type === "application/pdf";
      const isImage = type === "image/jpeg" || type === "image/png";

      if (!isPdf && !isImage) {
        throw new Error("Chỉ hỗ trợ xem PDF, JPG hoặc PNG");
      }

      const url = URL.createObjectURL(blob);

      const disposition = response.headers.get("content-disposition") || "";

      let filename = `giay-to-${user.Id}`;

      const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/i);

      if (encoded) {
        try {
          filename = decodeURIComponent(encoded[1]);
        } catch {
          // Giữ tên dự phòng
        }
      } else {
        const plain = disposition.match(/filename="([^"]+)"/i);

        if (plain) filename = plain[1];
      }

      filename = filename.replace(/[\\/\x00-\x1f]/g, "_");

      setPreview({
        url,
        isPdf,
        isImage,
        filename,
        fullName: user.FullName,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setPreviewLoadingId(null);
    }
  }

  function openDecision(user, nextAction) {
    setError("");
    setSuccess("");
    setSelectedUser(user);
    setAction(nextAction);
    setReason("");
    setConfirmChecked(false);
  }

  function closeDecision() {
    if (processing) return;

    setSelectedUser(null);
    setAction("");
    setReason("");
    setConfirmChecked(false);
  }

  async function submitDecision() {
    if (!selectedUser || processing) return;

    if (!confirmChecked) {
      setError("Bạn cần xác nhận đã kiểm tra hồ sơ.");
      return;
    }

    if (
      action === "reject" &&
      (reason.trim().length < 5 || reason.trim().length > 1000)
    ) {
      setError("Lý do từ chối phải có từ 5 đến 1000 ký tự.");
      return;
    }

    setProcessing(true);
    setError("");
    setSuccess("");

    try {
      const url =
        `${API_URL}/admin/registration-reviews/` +
        `${selectedUser.Id}/${action}`;

      const response = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          action === "reject" ? { reason: reason.trim() } : {},
        ),
      });

      if (response.status === 401) {
        onLogout();
        return;
      }

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Không thể thực hiện xét duyệt");
      }

      const userName = selectedUser.FullName;

      setSelectedUser(null);
      setAction("");
      setReason("");
      setConfirmChecked(false);

      setSuccess(
        action === "approve"
          ? `Đã phê duyệt tài khoản ${userName}.`
          : `Đã từ chối hồ sơ ${userName}.`,
      );

      // Tải lại danh sách sau khi cập nhật SQL
      await loadRegistrations();
    } catch (err) {
      setError(err.message || "Không thể xử lý hồ sơ");
    } finally {
      setProcessing(false);
    }
  }

  const sensitiveRole =
    selectedUser && SENSITIVE_ROLES.includes(selectedUser.RequestedRoleCode);

  return (
    <div className="review-page">
      <header className="review-header">
        <div className="review-brand">
          <img src={logoQNU} alt="Logo Trường Đại học Quy Nhơn" />

          <div>
            <h1>TRƯỜNG ĐẠI HỌC QUY NHƠN</h1>
            <p>HỆ THỐNG QUẢN LÝ CÔNG VĂN</p>
          </div>
        </div>

        <button type="button" className="review-back" onClick={onBack}>
          <ArrowLeft size={18} />
          Quay lại
        </button>
      </header>

      <main className="review-content">
        <div className="review-title-row">
          <div>
            <h2>Hồ sơ đăng ký chờ xét duyệt</h2>
            <p>
              Kiểm tra thông tin, giấy tờ và thẩm quyền trước khi cấp quyền sử
              dụng hệ thống.
            </p>
          </div>

          <button
            type="button"
            className="review-refresh"
            onClick={loadRegistrations}
            disabled={loading || processing}
          >
            <RefreshCw size={18} />
            Làm mới
          </button>
        </div>

        <div className="review-summary">
          <div className="review-summary-label">
            <ClipboardCheck size={22} />
            <span>Hồ sơ đang chờ xử lý</span>
          </div>

          <strong>{registrations.length}</strong>
        </div>

        {error && (
          <div className="review-error" role="alert">
            <AlertCircle size={19} />
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            style={{
              background: "#ecfdf5",
              color: "#166534",
              border: "1px solid #bbf7d0",
              padding: 14,
              borderRadius: 9,
              marginBottom: 20,
              display: "flex",
              gap: 10,
              alignItems: "center",
            }}
          >
            <CheckCircle2 size={20} />
            {success}
          </div>
        )}

        {loading ? (
          <div className="review-empty">Đang tải danh sách hồ sơ...</div>
        ) : registrations.length === 0 ? (
          <div className="review-empty">Hiện không có hồ sơ chờ xét duyệt.</div>
        ) : (
          <div className="review-list">
            {registrations.map((user) => (
              <article className="review-card" key={user.Id}>
                <div className="review-card-heading">
                  <div className="review-person">
                    <div className="review-person-icon">
                      <UserRound size={21} />
                    </div>

                    <div>
                      <h3>{user.FullName}</h3>
                      <span>@{user.Username}</span>
                    </div>
                  </div>

                  <span className="review-pending">Chờ duyệt</span>
                </div>

                <div className="review-details">
                  <p>
                    <Mail size={17} />
                    <span>
                      <strong>Email trường/đơn vị:</strong>{" "}
                      {user.InstitutionalEmail}
                    </span>
                  </p>

                  <p>
                    <Mail size={17} />
                    <span>
                      <strong>Email cá nhân:</strong> {user.PersonalEmail}
                    </span>
                  </p>

                  <p>
                    <Phone size={17} />
                    <span>
                      <strong>Số điện thoại:</strong> {user.Phone}
                    </span>
                  </p>

                  <p>
                    <FileText size={17} />
                    <span>
                      <strong>Mã sinh viên/cán bộ:</strong>{" "}
                      {user.InstitutionalCode || "Không có"}
                    </span>
                  </p>

                  <p>
                    <Building2 size={17} />
                    <span>
                      <strong>Khoa / Phòng ban:</strong>{" "}
                      {user.UnitName || "Chưa xác định"}
                    </span>
                  </p>

                  <p>
                    <ShieldCheck size={17} />
                    <span>
                      <strong>Vai trò đề nghị:</strong>{" "}
                      {user.RequestedRoleName || user.RequestedRoleCode}
                    </span>
                  </p>
                </div>

                <div className="review-actions">
                  <button
                    type="button"
                    className="review-proof"
                    disabled={!user.HasProof || previewLoadingId !== null}
                    onClick={() => handlePreview(user)}
                  >
                    <Eye size={18} />
                    {previewLoadingId === user.Id
                      ? "Đang mở..."
                      : user.HasProof
                        ? "Xem giấy tờ"
                        : "Chưa có giấy tờ"}
                  </button>

                  <button
                    type="button"
                    className="review-approve"
                    onClick={() => openDecision(user, "approve")}
                    disabled={processing || !user.HasProof}
                  >
                    <CheckCircle2 size={18} />
                    Phê duyệt
                  </button>

                  <button
                    type="button"
                    className="review-reject"
                    onClick={() => openDecision(user, "reject")}
                    disabled={processing}
                  >
                    <XCircle size={18} />
                    Từ chối
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      {/* CỬA SỔ XEM TRỰC TIẾP PDF / ẢNH */}
      {preview && (
        <div
          className="review-modal-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPreview(null);
            }
          }}
        >
          <div
            className="review-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Xem giấy tờ xác minh"
          >
            <div className="review-modal-header">
              <div>
                <h3>
                  <Eye size={20} />
                  Xem giấy tờ xác minh
                </h3>

                <p>
                  {preview.fullName} · {preview.filename}
                </p>
              </div>

              <button
                type="button"
                className="review-modal-close"
                onClick={() => setPreview(null)}
                aria-label="Đóng"
              >
                <X size={23} />
              </button>
            </div>

            <div className="review-modal-body">
              {preview.isImage && (
                <img
                  className="review-preview-image"
                  src={preview.url}
                  alt="Giấy tờ xác minh"
                />
              )}

              {preview.isPdf && (
                <iframe
                  className="review-preview-pdf"
                  src={preview.url}
                  title="Giấy tờ xác minh PDF"
                />
              )}
            </div>

            <div className="review-modal-footer">
              <span>Tài liệu chỉ dành cho người có quyền kiểm tra hồ sơ.</span>

              <div>
                <a
                  className="review-download"
                  href={preview.url}
                  download={preview.filename}
                >
                  <Download size={17} />
                  Tải xuống
                </a>

                <button
                  type="button"
                  className="review-close-button"
                  onClick={() => setPreview(null)}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CỬA SỔ PHÊ DUYỆT / TỪ CHỐI */}
      {selectedUser && (
        <div className="review-modal-overlay">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Xác nhận xét duyệt"
            style={{
              width: "min(520px, 100%)",
              background: "#fff",
              padding: 26,
              borderRadius: 12,
              color: "#263447",
              maxHeight: "90vh",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 15,
              }}
            >
              <h3
                style={{
                  color: "#07529a",
                  fontSize: 20,
                  margin: 0,
                }}
              >
                {action === "approve"
                  ? "Xác nhận phê duyệt"
                  : "Xác nhận từ chối"}
              </h3>

              <button
                type="button"
                disabled={processing}
                onClick={closeDecision}
                aria-label="Đóng"
                style={{
                  border: 0,
                  background: "#f1f5f9",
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
                background: "#f5f8fc",
                padding: 16,
                borderRadius: 9,
                marginTop: 20,
                lineHeight: 1.8,
              }}
            >
              <div>
                <strong>Người đăng ký:</strong> {selectedUser.FullName}
              </div>

              <div>
                <strong>Tên đăng nhập:</strong> {selectedUser.Username}
              </div>

              <div>
                <strong>Đơn vị:</strong> {selectedUser.UnitName}
              </div>

              <div>
                <strong>Vai trò đề nghị:</strong>{" "}
                {selectedUser.RequestedRoleName ||
                  selectedUser.RequestedRoleCode}
              </div>
            </div>

            {action === "approve" && (
              <div style={{ marginTop: 18, lineHeight: 1.7 }}>
                <p>
                  Sau khi phê duyệt, hệ thống sẽ kích hoạt tài khoản và cấp vai
                  trò cùng đơn vị được ghi trong hồ sơ.
                </p>

                {sensitiveRole && (
                  <p
                    style={{
                      background: "#fff7ed",
                      border: "1px solid #fed7aa",
                      borderRadius: 8,
                      padding: 12,
                      color: "#9a3412",
                    }}
                  >
                    Vai trò này có thể có quyền truy cập hoặc xử lý công văn
                    quan trọng. Chỉ phê duyệt khi đã xác minh độc lập chức vụ và
                    thẩm quyền của người đăng ký.
                  </p>
                )}
              </div>
            )}

            {action === "reject" && (
              <div style={{ marginTop: 20 }}>
                <label
                  htmlFor="rejectionReason"
                  style={{
                    display: "block",
                    fontWeight: 600,
                    marginBottom: 9,
                  }}
                >
                  Lý do từ chối
                </label>

                <textarea
                  id="rejectionReason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Nhập lý do từ chối hồ sơ..."
                  rows={4}
                  maxLength={1000}
                  style={{
                    width: "100%",
                    resize: "vertical",
                    border: "1px solid #cbd5e1",
                    borderRadius: 8,
                    padding: 12,
                    color: "#263447",
                    background: "#fff",
                    fontSize: 15,
                  }}
                />
              </div>
            )}

            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                marginTop: 20,
                lineHeight: 1.6,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(event) => setConfirmChecked(event.target.checked)}
                style={{ marginTop: 5 }}
              />

              <span>
                Tôi xác nhận đã kiểm tra thông tin, giấy tờ và quyết định xử lý
                hồ sơ này.
              </span>
            </label>

            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                flexWrap: "wrap",
                gap: 10,
                marginTop: 25,
              }}
            >
              <button
                type="button"
                onClick={closeDecision}
                disabled={processing}
                style={{
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                  color: "#334155",
                  borderRadius: 8,
                  padding: "11px 17px",
                  cursor: "pointer",
                }}
              >
                Hủy
              </button>

              <button
                type="button"
                onClick={submitDecision}
                disabled={
                  processing ||
                  !confirmChecked ||
                  (action === "reject" && reason.trim().length < 5)
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  border: 0,
                  borderRadius: 8,
                  padding: "11px 17px",
                  fontWeight: 600,
                  cursor: processing ? "wait" : "pointer",
                  background: action === "approve" ? "#15803d" : "#dc2626",
                  color: "#fff",
                  opacity:
                    processing ||
                    !confirmChecked ||
                    (action === "reject" && reason.trim().length < 5)
                      ? 0.55
                      : 1,
                }}
              >
                {processing && <LoaderCircle size={17} />}

                {processing
                  ? "Đang xử lý..."
                  : action === "approve"
                    ? "Xác nhận phê duyệt"
                    : "Xác nhận từ chối"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
