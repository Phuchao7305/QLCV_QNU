import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Search,
  RefreshCw,
  Eye,
  Paperclip,
  ClipboardList,
  X,
  FileText,
  Download,
  Send,
  CheckCircle2,
} from "lucide-react";

const API = "http://localhost:5000/api";

const statusLabels = {
  PENDING: "Chờ xử lý",
  IN_PROGRESS: "Đang xử lý",
  COMPLETED: "Hoàn thành",
};

const urgencyLabels = {
  NORMAL: "Thường",
  URGENT: "Khẩn",
  VERY_URGENT: "Thượng khẩn",
  EXPRESS: "Hỏa tốc",
};

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f1f5f9",
    padding: "24px 16px",
    fontFamily: "system-ui, -apple-system, sans-serif",
  },
  container: {
    maxWidth: 1180,
    margin: "0 auto",
  },
  card: {
    background: "#fff",
    borderRadius: 12,
    padding: 20,
    border: "1px solid #e2e8f0",
    marginBottom: 20,
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
    background: "#07529a",
    color: "#fff",
    border: 0,
    borderRadius: 8,
    padding: "9px 14px",
    fontWeight: 600,
    cursor: "pointer",
  },
  th: {
    textAlign: "left",
    padding: "12px",
    background: "#f8fafc",
    color: "#334155",
    fontSize: 13,
  },
  td: {
    padding: 12,
    borderTop: "1px solid #e2e8f0",
    verticalAlign: "top",
  },
};

function formatDate(value) {
  if (!value) return "—";
  const date = String(value).slice(0, 10);
  const parts = date.split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : date;
}

function formatSize(bytes) {
  const size = Number(bytes) || 0;
  if (size >= 1024 * 1024) {
    return `${(size / 1048576).toFixed(2)} MB`;
  }
  return `${(size / 1024).toFixed(1)} KB`;
}

function isOverdue(assignment) {
  if (
    !assignment.AssignmentDueDate ||
    assignment.AssignmentStatus === "COMPLETED"
  ) {
    return false;
  }
  return new Date(assignment.AssignmentDueDate).getTime() < Date.now();
}

export default function MyAssignmentsPage({ token, onBack, onLogout }) {
  const [assignments, setAssignments] = useState([]);
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);

  const [search, setSearch] = useState("");
  const [selectedYear, setSelectedYear] = useState("ALL");
  const [selectedMonth, setSelectedMonth] = useState("ALL");

  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [fileBusy, setFileBusy] = useState(null);
  const [error, setError] = useState("");

  const [assignees, setAssignees] = useState([]);
  const [delegateUserId, setDelegateUserId] = useState("");
  const [delegateDueDate, setDelegateDueDate] = useState("");
  const [delegateNote, setDelegateNote] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionSuccess, setActionSuccess] = useState("");

  const request = useCallback(
    async (endpoint) => {
      const response = await fetch(`${API}${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });

      if (response.status === 401) {
        onLogout?.();
        throw new Error("Phiên đăng nhập đã hết hạn.");
      }

      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error("Backend trả về dữ liệu không hợp lệ.");
      }

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Không thể tải dữ liệu.");
      }

      return data;
    },
    [token, onLogout],
  );

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await request("/my-assignments");
      setAssignments(data.assignments || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  useEffect(() => {
    if (!preview?.url) return;
    return () => {
      URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  async function openDetails(assignmentId) {
    setOpening(true);
    setError("");
    try {
      const [data, usersData] = await Promise.all([
        request(`/my-assignments/${assignmentId}`),
        request("/my-assignments/meta/assignees").catch(() => ({ users: [] })),
      ]);

      setAssignees(usersData.users || []);
      setDelegateUserId("");
      setDelegateDueDate("");
      setDelegateNote("");
      setActionNote("");
      setActionSuccess("");

      setSelected({
        ...data.assignment,
        files: data.files || [],
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setOpening(false);
    }
  }

  async function openFile(file, download = false) {
    if (fileBusy !== null) return;
    setFileBusy(file.Id);
    setError("");

    try {
      const endpoint =
        `/my-assignments/files/${file.Id}/content` +
        (download ? "?download=1" : "");

      const response = await fetch(`${API}${endpoint}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });

      if (response.status === 401) {
        onLogout?.();
        throw new Error("Phiên đăng nhập đã hết hạn.");
      }

      if (!response.ok) {
        let errorMessage = "Không thể đọc file công văn.";
        try {
          const data = await response.json();
          errorMessage = data.message || errorMessage;
        } catch {}
        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      if (download) {
        const link = document.createElement("a");
        link.href = url;
        link.download = file.OriginalName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        return;
      }

      if (file.MimeType !== "application/pdf") {
        URL.revokeObjectURL(url);
        setError("File Word cần tải xuống để xem.");
        return;
      }

      setPreview({ url, name: file.OriginalName });
    } catch (err) {
      setError(err.message);
    } finally {
      setFileBusy(null);
    }
  }

  async function handleDelegate(event) {
    event.preventDefault();
    if (!selected || !delegateUserId || actionBusy) return;
    setActionBusy(true);
    setError("");
    setActionSuccess("");

    try {
      const res = await fetch(
        `${API}/my-assignments/${selected.AssignmentId}/delegate`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            assigneeUserId: Number(delegateUserId),
            assignmentType: "HANDLE",
            dueDate: delegateDueDate || null,
            feedback: delegateNote,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success)
        throw new Error(data.message || "Phân công thất bại.");

      setActionSuccess(data.message);
      setDelegateUserId("");
      setDelegateNote("");
      await loadAssignments();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleUpdateStatus(nextStatus) {
    if (!selected || actionBusy) return;
    setActionBusy(true);
    setError("");
    setActionSuccess("");

    try {
      const res = await fetch(
        `${API}/my-assignments/${selected.AssignmentId}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status: nextStatus,
            feedback: actionNote,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success)
        throw new Error(data.message || "Cập nhật thất bại.");

      setActionSuccess(data.message);
      await loadAssignments();
      await openDetails(selected.AssignmentId);
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  const availableYears = useMemo(() => {
    const years = new Set([String(new Date().getFullYear())]);
    assignments.forEach((item) => {
      const dateStr = String(
        item.AssignedAt || item.ReceivedDate || item.DocumentDate || "",
      );
      if (dateStr.length >= 4) years.add(dateStr.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [assignments]);

  const filtered = assignments.filter((item) => {
    const dateStr = String(
      item.AssignedAt || item.ReceivedDate || item.DocumentDate || "",
    );
    const itemYear = dateStr.slice(0, 4);
    const itemMonth = dateStr.slice(5, 7);

    if (selectedYear !== "ALL" && itemYear !== selectedYear) return false;
    if (selectedMonth !== "ALL" && itemMonth !== selectedMonth) return false;

    const keyword = search.trim().toLowerCase();
    if (!keyword) return true;

    return [
      item.Title,
      item.DocumentSymbol,
      item.SenderName,
      item.AssignedByName,
    ].some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(keyword),
    );
  });

  const total = filtered.length;
  const pending = filtered.filter(
    (item) => item.AssignmentStatus === "PENDING",
  ).length;
  const inProgress = filtered.filter(
    (item) => item.AssignmentStatus === "IN_PROGRESS",
  ).length;
  const completed = filtered.filter(
    (item) => item.AssignmentStatus === "COMPLETED",
  ).length;

  return (
    <div style={styles.page}>
      <div style={styles.container}>
        <button
          type="button"
          style={{
            ...styles.button,
            background: "#fff",
            color: "#07529a",
            border: "1px solid #cbd5e1",
            marginBottom: 20,
          }}
          onClick={onBack}
        >
          <ArrowLeft size={17} />
          Trở về tổng quan
        </button>

        <div style={{ marginBottom: 24 }}>
          <h1 style={{ color: "#07529a", marginBottom: 8 }}>
            Công văn được giao cho tôi
          </h1>
          <p style={{ color: "#64748b" }}>
            Theo dõi, phân công xử lý cho cán bộ/nhân viên và cập nhật tiến độ
            công văn.
          </p>
        </div>

        {/* THẺ THỐNG KÊ */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 15,
            marginBottom: 20,
          }}
        >
          {[
            ["Tổng công văn", total],
            ["Chờ xử lý", pending],
            ["Đang xử lý", inProgress],
            ["Hoàn thành", completed],
          ].map(([label, count]) => (
            <div key={label} style={{ ...styles.card, marginBottom: 0 }}>
              <div style={{ color: "#64748b", fontSize: 14 }}>{label}</div>
              <strong style={{ fontSize: 30, color: "#07529a" }}>
                {count}
              </strong>
            </div>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            style={{
              ...styles.card,
              background: "#fef2f2",
              borderColor: "#fecaca",
              color: "#b91c1c",
            }}
          >
            {error}
          </div>
        )}

        {/* DANH SÁCH + BỘ LỌC NĂM / THÁNG / TÌM KIẾM */}
        <section style={styles.card}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              marginBottom: 18,
            }}
          >
            <h2 style={{ margin: 0 }}>Danh sách công văn được giao</h2>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                style={{
                  border: "1px solid #cbd5e1",
                  padding: "9px 12px",
                  borderRadius: 8,
                }}
              >
                <option value="ALL">Tất cả các năm</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    Năm {yr}
                  </option>
                ))}
              </select>

              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                style={{
                  border: "1px solid #cbd5e1",
                  padding: "9px 12px",
                  borderRadius: 8,
                }}
              >
                <option value="ALL">Tất cả các tháng</option>
                {Array.from({ length: 12 }, (_, idx) => {
                  const m = String(idx + 1).padStart(2, "0");
                  return (
                    <option key={m} value={m}>
                      Tháng {idx + 1}
                    </option>
                  );
                })}
              </select>

              <div style={{ position: "relative" }}>
                <Search
                  size={17}
                  style={{
                    position: "absolute",
                    left: 12,
                    top: 12,
                    color: "#64748b",
                  }}
                />
                <input
                  value={search}
                  placeholder="Tìm số ký hiệu, tiêu đề, người giao..."
                  onChange={(event) => setSearch(event.target.value)}
                  style={{
                    border: "1px solid #cbd5e1",
                    padding: "9px 12px 9px 37px",
                    borderRadius: 8,
                    width: 260,
                  }}
                />
              </div>

              <button
                type="button"
                style={styles.button}
                disabled={loading}
                onClick={loadAssignments}
              >
                <RefreshCw size={17} />
                Làm mới
              </button>
            </div>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                minWidth: 880,
              }}
            >
              <thead>
                <tr>
                  <th style={styles.th}>STT</th>
                  <th style={styles.th}>Số / Ký hiệu</th>
                  <th style={styles.th}>Tiêu đề</th>
                  <th style={styles.th}>Người giao</th>
                  <th style={styles.th}>Hạn xử lý</th>
                  <th style={styles.th}>Trạng thái</th>
                  <th style={styles.th}>File</th>
                  <th style={styles.th}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item, index) => (
                  <tr key={item.AssignmentId}>
                    <td style={styles.td}>{index + 1}</td>
                    <td style={styles.td}>
                      <strong>{item.DocumentSymbol || "—"}</strong>
                      <div style={{ fontSize: 12, color: "#64748b" }}>
                        {item.DocumentTypeName}
                      </div>
                    </td>
                    <td style={styles.td}>{item.Title}</td>
                    <td style={styles.td}>{item.AssignedByName || "—"}</td>
                    <td style={styles.td}>
                      <span
                        style={{
                          color: isOverdue(item) ? "#b91c1c" : "inherit",
                        }}
                      >
                        {formatDate(item.AssignmentDueDate)}
                      </span>
                      {isOverdue(item) && (
                        <div style={{ color: "#b91c1c", fontSize: 12 }}>
                          Quá hạn
                        </div>
                      )}
                    </td>
                    <td style={styles.td}>
                      <span
                        style={{
                          background:
                            item.AssignmentStatus === "COMPLETED"
                              ? "#ecfdf5"
                              : "#eff6ff",
                          color:
                            item.AssignmentStatus === "COMPLETED"
                              ? "#047857"
                              : "#07529a",
                          borderRadius: 6,
                          padding: "5px 8px",
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {statusLabels[item.AssignmentStatus] ||
                          item.AssignmentStatus}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <Paperclip size={15} /> {item.FileCount || 0}
                    </td>
                    <td style={styles.td}>
                      <button
                        type="button"
                        disabled={opening}
                        style={styles.button}
                        onClick={() => openDetails(item.AssignmentId)}
                      >
                        <Eye size={16} />
                        Xem & Xử lý
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!loading && filtered.length === 0 && (
              <div
                style={{ textAlign: "center", padding: 40, color: "#64748b" }}
              >
                <ClipboardList size={35} />
                <p>Không có công văn nào khớp bộ lọc hiện tại.</p>
              </div>
            )}

            {loading && (
              <p style={{ textAlign: "center" }}>Đang tải công văn...</p>
            )}
          </div>
        </section>

        {/* MODAL CHI TIẾT + PHÂN CÔNG + CẬP NHẬT TRẠNG THÁI */}
        {selected && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15,23,42,.65)",
              zIndex: 1000,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              style={{
                background: "#fff",
                borderRadius: 12,
                padding: 24,
                width: "min(820px, 100%)",
                maxHeight: "90vh",
                overflowY: "auto",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <h2 style={{ margin: 0, color: "#07529a" }}>
                  Chi tiết & Xử lý công văn
                </h2>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  style={{
                    border: 0,
                    borderRadius: 8,
                    padding: 8,
                    cursor: "pointer",
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <div style={{ marginTop: 16, lineHeight: 1.8 }}>
                <p>
                  <strong>Tiêu đề:</strong> {selected.Title}
                </p>
                <p>
                  <strong>Số / Ký hiệu:</strong>{" "}
                  {selected.DocumentSymbol || "—"}
                </p>
                <p>
                  <strong>Loại văn bản:</strong>{" "}
                  {selected.DocumentTypeName || "—"}
                </p>
                <p>
                  <strong>Cơ quan gửi:</strong> {selected.SenderName || "—"}
                </p>
                <p>
                  <strong>Ngày ban hành:</strong>{" "}
                  {formatDate(selected.DocumentDate)} |{" "}
                  <strong>Ngày tiếp nhận:</strong>{" "}
                  {formatDate(selected.ReceivedDate)}
                </p>
                <p>
                  <strong>Độ khẩn:</strong>{" "}
                  {urgencyLabels[selected.Urgency] || selected.Urgency}
                </p>
                <p>
                  <strong>Trích yếu:</strong> {selected.Summary || "—"}
                </p>
                <hr style={{ border: 0, borderTop: "1px solid #e2e8f0" }} />
                <p>
                  <strong>Người giao:</strong> {selected.AssignedByName || "—"}{" "}
                  | <strong>Trạng thái:</strong>{" "}
                  {statusLabels[selected.AssignmentStatus] ||
                    selected.AssignmentStatus}
                </p>
                <p>
                  <strong>Hạn xử lý:</strong>{" "}
                  {formatDate(selected.AssignmentDueDate)} |{" "}
                  <strong>Ý kiến giao:</strong>{" "}
                  {selected.Feedback || "Không có"}
                </p>
              </div>

              {/* TÀI LIỆU ĐÍNH KÈM */}
              <div
                style={{
                  borderTop: "1px solid #e2e8f0",
                  paddingTop: 16,
                  marginTop: 16,
                }}
              >
                <h3
                  style={{
                    color: "#07529a",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Paperclip size={19} /> Tài liệu đính kèm
                </h3>

                {selected.files.length === 0 && (
                  <p style={{ color: "#64748b" }}>Chưa có tài liệu đính kèm.</p>
                )}

                {selected.files.map((file) => (
                  <div
                    key={file.Id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 12,
                      padding: "10px 0",
                      borderBottom: "1px solid #e2e8f0",
                    }}
                  >
                    <div
                      style={{ display: "flex", gap: 9, alignItems: "center" }}
                    >
                      <FileText size={22} color="#07529a" />
                      <div>
                        <strong>{file.OriginalName}</strong>
                        <div style={{ fontSize: 12, color: "#64748b" }}>
                          {formatSize(file.SizeBytes)}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 8 }}>
                      {file.MimeType === "application/pdf" && (
                        <button
                          type="button"
                          disabled={fileBusy !== null}
                          style={styles.button}
                          onClick={() => openFile(file, false)}
                        >
                          <Eye size={16} /> Xem PDF
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={fileBusy !== null}
                        style={{ ...styles.button, background: "#0f766e" }}
                        onClick={() => openFile(file, true)}
                      >
                        <Download size={16} /> Tải xuống
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* CẬP NHẬT TRẠNG THÁI & PHÂN CÔNG NHÂN VIÊN */}
              <div
                style={{
                  borderTop: "1px solid #e2e8f0",
                  paddingTop: 18,
                  marginTop: 20,
                }}
              >
                <h3 style={{ color: "#07529a", marginTop: 0 }}>
                  Cập nhật tiến độ & Phân công xử lý
                </h3>

                {actionSuccess && (
                  <div
                    style={{
                      background: "#ecfdf5",
                      color: "#047857",
                      padding: 10,
                      borderRadius: 8,
                      marginBottom: 12,
                    }}
                  >
                    {actionSuccess}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    flexWrap: "wrap",
                    marginBottom: 16,
                  }}
                >
                  <input
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    placeholder="Nhập kết quả / ý kiến xử lý..."
                    style={{
                      flex: 1,
                      minWidth: 220,
                      border: "1px solid #cbd5e1",
                      padding: "9px 12px",
                      borderRadius: 8,
                    }}
                  />
                  {selected.AssignmentStatus === "PENDING" && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      style={styles.button}
                      onClick={() => handleUpdateStatus("IN_PROGRESS")}
                    >
                      Bắt đầu xử lý
                    </button>
                  )}
                  {selected.AssignmentStatus !== "COMPLETED" && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      style={{ ...styles.button, background: "#059669" }}
                      onClick={() => handleUpdateStatus("COMPLETED")}
                    >
                      <CheckCircle2 size={16} /> Hoàn thành xử lý
                    </button>
                  )}
                </div>

                <form
                  onSubmit={handleDelegate}
                  style={{
                    background: "#f8fafc",
                    padding: 14,
                    borderRadius: 10,
                    border: "1px solid #e2e8f0",
                  }}
                >
                  <strong
                    style={{
                      display: "block",
                      marginBottom: 10,
                      color: "#0f172a",
                    }}
                  >
                    Chuyển / Phân công cho cán bộ, nhân viên xử lý
                  </strong>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fit, minmax(200px, 1fr))",
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    <select
                      value={delegateUserId}
                      onChange={(e) => setDelegateUserId(e.target.value)}
                      style={{
                        border: "1px solid #cbd5e1",
                        padding: "9px 10px",
                        borderRadius: 8,
                      }}
                    >
                      <option value="">-- Chọn cán bộ / nhân viên --</option>
                      {assignees.map((u) => (
                        <option key={`${u.Id}-${u.RoleCode}`} value={u.Id}>
                          {u.FullName} ({u.RoleName || u.Username}
                          {u.UnitName ? ` - ${u.UnitName}` : ""})
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={delegateDueDate}
                      onChange={(e) => setDelegateDueDate(e.target.value)}
                      style={{
                        border: "1px solid #cbd5e1",
                        padding: "9px 10px",
                        borderRadius: 8,
                      }}
                    />
                  </div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <input
                      value={delegateNote}
                      onChange={(e) => setDelegateNote(e.target.value)}
                      placeholder="Nội dung chỉ đạo / yêu cầu xử lý..."
                      style={{
                        flex: 1,
                        minWidth: 220,
                        border: "1px solid #cbd5e1",
                        padding: "9px 12px",
                        borderRadius: 8,
                      }}
                    />
                    <button
                      type="submit"
                      disabled={actionBusy || !delegateUserId}
                      style={styles.button}
                    >
                      <Send size={16} /> Giao việc
                    </button>
                  </div>
                </form>
              </div>

              <button
                type="button"
                onClick={() => setSelected(null)}
                style={{
                  ...styles.button,
                  background: "#475569",
                  marginTop: 20,
                }}
              >
                Đóng
              </button>
            </div>
          </div>
        )}

        {/* MODAL XEM PDF */}
        {preview && (
          <div
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 2000,
              padding: 16,
              background: "rgba(15,23,42,.75)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              style={{
                width: "min(1050px, 100%)",
                height: "90vh",
                display: "flex",
                flexDirection: "column",
                background: "#fff",
                borderRadius: 12,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: 13,
                }}
              >
                <strong>{preview.name}</strong>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  style={{
                    border: 0,
                    borderRadius: 8,
                    cursor: "pointer",
                    padding: 8,
                  }}
                >
                  <X size={20} />
                </button>
              </div>
              <iframe
                src={preview.url}
                title={preview.name}
                style={{ flex: 1, border: 0, width: "100%" }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
