import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Plus,
  Search,
  RefreshCw,
  FileText,
  Eye,
  X,
  Inbox,
  Upload,
  Download,
  Paperclip,
  Send,
  CalendarDays,
} from "lucide-react";

const API = "http://localhost:5000/api";

function hasRole(user, roleCode) {
  const roles = user?.roles || user?.Roles || [];
  return (
    Array.isArray(roles) &&
    roles.some((r) => {
      if (typeof r === "string") return r.toUpperCase() === roleCode;
      return (
        r?.RoleCode === roleCode || r?.Code === roleCode || r?.code === roleCode
      );
    })
  );
}

function emptyForm() {
  return {
    documentTypeId: "",
    documentNumber: "",
    documentSymbol: "",
    title: "",
    summary: "",
    senderName: "",
    documentDate: "",
    receivedDate: new Date().toLocaleDateString("en-CA"),
    dueDate: "",
    urgency: "NORMAL",
  };
}

const urgencyLabels = {
  NORMAL: "Thường",
  URGENT: "Khẩn",
  VERY_URGENT: "Thượng khẩn",
  EXPRESS: "Hỏa tốc",
};

const statusLabels = {
  DRAFT: "Bản nháp",
  REGISTERED: "Đã tiếp nhận",
  PENDING_APPROVAL: "Chờ phê duyệt",
  APPROVED: "Đã duyệt",
  PUBLISHED: "Đã phát hành",
  IN_PROGRESS: "Đang xử lý",
  COMPLETED: "Hoàn thành",
  REJECTED: "Từ chối",
  ARCHIVED: "Lưu trữ",
};

const ui = {
  page: {
    minHeight: "100vh",
    padding: "25px 18px",
    background: "#f3f6fb",
    color: "#263447",
    fontFamily: "Segoe UI, Arial, sans-serif",
  },
  container: {
    maxWidth: 1280,
    margin: "0 auto",
  },
  card: {
    padding: 22,
    marginBottom: 20,
    background: "#fff",
    border: "1px solid #dce5ef",
    borderRadius: 12,
  },
  button: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    padding: "10px 15px",
    color: "#fff",
    background: "#07529a",
    border: 0,
    borderRadius: 8,
    fontWeight: 600,
    cursor: "pointer",
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: 7,
    fontSize: 14,
    fontWeight: 600,
  },
  input: {
    width: "100%",
    minHeight: 42,
    padding: "9px 11px",
    font: "inherit",
    fontWeight: 400,
    border: "1px solid #cbd5e1",
    borderRadius: 8,
    background: "#fff",
    color: "#263447",
    boxSizing: "border-box",
  },
  th: {
    textAlign: "left",
    background: "#edf3f9",
    padding: "12px 10px",
    fontSize: 13,
    color: "#334155",
  },
  td: {
    padding: "12px 10px",
    borderTop: "1px solid #e2e8f0",
    fontSize: 14,
    verticalAlign: "top",
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "rgba(15,23,42,.65)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  noticeError: {
    padding: 12,
    background: "#fef2f2",
    color: "#b91c1c",
    border: "1px solid #fecaca",
    borderRadius: 8,
    marginBottom: 15,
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
    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(size / 1024).toFixed(1)} KB`;
}

export default function IncomingDocumentsPage({
  user,
  token,
  onBack,
  onLogout,
}) {
  const canCreateOrManage = hasRole(user, "ADMIN") || hasRole(user, "VAN_THU");

  const [documents, setDocuments] = useState([]);
  const [types, setTypes] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);

  const [search, setSearch] = useState("");
  const [selectedYear, setSelectedYear] = useState("ALL");
  const [selectedMonth, setSelectedMonth] = useState("ALL");

  const [selected, setSelected] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [preview, setPreview] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileBusyId, setFileBusyId] = useState(null);
  const [opening, setOpening] = useState(false);

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [leaders, setLeaders] = useState([]);
  const [showForward, setShowForward] = useState(false);
  const [loadingLeaders, setLoadingLeaders] = useState(false);
  const [forwarding, setForwarding] = useState(false);
  const [forwardError, setForwardError] = useState("");

  const [forwardForm, setForwardForm] = useState({
    leaderUserId: "",
    dueDate: "",
    note: "",
  });

  const request = useCallback(
    async (endpoint, options = {}) => {
      const response = await fetch(`${API}${endpoint}`, {
        ...options,
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body && !(options.body instanceof FormData)
            ? { "Content-Type": "application/json" }
            : {}),
          ...(options.headers || {}),
        },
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
        throw new Error(data.message || "Không thể thực hiện yêu cầu.");
      }

      return data;
    },
    [token, onLogout],
  );

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const [list, categories] = await Promise.all([
        request("/incoming-documents"),
        request("/incoming-documents/types"),
      ]);
      setDocuments(list.documents || []);
      setTypes(categories.documentTypes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  useEffect(() => {
    if (!preview?.url) return;
    return () => {
      URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  function update(fieldName, value) {
    setForm((current) => ({ ...current, [fieldName]: value }));
  }

  async function saveDocument(event) {
    event.preventDefault();
    if (saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        ...form,
        documentTypeId: Number(form.documentTypeId),
        documentNumber: form.documentNumber
          ? Number(form.documentNumber)
          : null,
      };

      const data = await request("/incoming-documents", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setMessage(`Đã tiếp nhận công văn mới. ID: ${data.documentId}`);
      setShowForm(false);
      setForm(emptyForm());
      await loadDocuments();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function openDetails(documentId) {
    setError("");
    setOpening(true);
    try {
      const data = await request(`/incoming-documents/${documentId}`);
      setSelected({
        ...data.document,
        files: data.files || [],
      });
      setSelectedFile(null);
      setFileInputKey((value) => value + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setOpening(false);
    }
  }

  async function refreshDetails(documentId) {
    const data = await request(`/incoming-documents/${documentId}`);
    setSelected({
      ...data.document,
      files: data.files || [],
    });
  }

  async function uploadFile() {
    if (!selected || !selectedFile || uploading) return;

    setError("");
    setMessage("");

    if (selectedFile.size > 10 * 1024 * 1024) {
      setError("File không được vượt quá 10 MB.");
      return;
    }

    const extension = selectedFile.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "doc", "docx"].includes(extension)) {
      setError("Chỉ hỗ trợ PDF, DOC và DOCX.");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);

      const data = await request(`/incoming-document-files/${selected.Id}`, {
        method: "POST",
        body: formData,
      });

      setSelectedFile(null);
      setFileInputKey((value) => value + 1);
      await refreshDetails(selected.Id);
      await loadDocuments();
      setMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function getFile(file, download = false) {
    if (fileBusyId !== null) return;
    setFileBusyId(file.Id);
    setError("");

    try {
      const endpoint =
        `/incoming-document-files/${file.Id}/content` +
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
        let errorMessage = "Không thể đọc tài liệu.";
        try {
          const data = await response.json();
          errorMessage = data.message || errorMessage;
        } catch {}
        throw new Error(errorMessage);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);

      if (download) {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = file.OriginalName;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        return;
      }

      if (file.MimeType !== "application/pdf") {
        URL.revokeObjectURL(url);
        setError(
          "File Word không xem trực tiếp trong trình duyệt. Hãy sử dụng nút Tải xuống.",
        );
        return;
      }

      setPreview({ url, name: file.OriginalName });
    } catch (err) {
      setError(err.message);
    } finally {
      setFileBusyId(null);
    }
  }

  async function openForward() {
    if (!selected || selected.Status !== "REGISTERED") return;

    setForwardError("");
    setLeaders([]);
    setLoadingLeaders(true);
    setForwardForm({
      leaderUserId: "",
      dueDate: selected.DueDate ? String(selected.DueDate).slice(0, 10) : "",
      note: "",
    });
    setShowForward(true);

    try {
      const data = await request("/document-workflow/leaders");
      setLeaders(data.leaders || []);
    } catch (err) {
      setForwardError(err.message);
    } finally {
      setLoadingLeaders(false);
    }
  }

  async function submitForward(event) {
    event.preventDefault();
    if (!selected || forwarding) return;

    setForwarding(true);
    setForwardError("");

    try {
      const payload = {
        leaderUserId: Number(forwardForm.leaderUserId),
        dueDate: forwardForm.dueDate || null,
        note: forwardForm.note.trim(),
      };

      const data = await request(`/document-workflow/${selected.Id}/forward`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setShowForward(false);
      setSelected(null);
      setMessage(data.message);
      setError("");
      await loadDocuments();
    } catch (err) {
      setForwardError(err.message);
    } finally {
      setForwarding(false);
    }
  }

  const availableYears = useMemo(() => {
    const years = new Set([String(new Date().getFullYear())]);
    documents.forEach((doc) => {
      const d = String(
        doc.ReceivedDate || doc.DocumentDate || doc.CreatedAt || "",
      );
      if (d.length >= 4) years.add(d.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [documents]);

  const filteredDocuments = documents.filter((doc) => {
    const dateStr = String(
      doc.ReceivedDate || doc.DocumentDate || doc.CreatedAt || "",
    );
    if (selectedYear !== "ALL" && dateStr.slice(0, 4) !== selectedYear)
      return false;
    if (selectedMonth !== "ALL" && dateStr.slice(5, 7) !== selectedMonth)
      return false;

    const keyword = search.trim().toLowerCase();
    if (!keyword) return true;

    return [
      doc.Title,
      doc.DocumentSymbol,
      doc.DocumentNumber,
      doc.SenderName,
      doc.Summary,
      doc.DocumentTypeName,
    ].some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(keyword),
    );
  });

  function field(label, key, type = "text", required = false) {
    return (
      <label style={ui.field}>
        {label}
        <input
          style={ui.input}
          type={type}
          value={form[key]}
          required={required}
          min={type === "number" ? 1 : undefined}
          onChange={(event) => update(key, event.target.value)}
        />
      </label>
    );
  }

  return (
    <div style={ui.page}>
      <div style={ui.container}>
        <button
          type="button"
          onClick={onBack}
          style={{
            ...ui.button,
            background: "#fff",
            color: "#07529a",
            border: "1px solid #cbd5e1",
            marginBottom: 20,
          }}
        >
          <ArrowLeft size={17} />
          Trở về tổng quan
        </button>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 15,
            flexWrap: "wrap",
            marginBottom: 20,
          }}
        >
          <div>
            <h1 style={{ color: "#07529a", margin: 0 }}>
              Danh sách công văn đến
            </h1>
            <p style={{ color: "#64748b" }}>
              {canCreateOrManage
                ? "Tiếp nhận, lưu tài liệu và chuyển công văn cho lãnh đạo."
                : "Hiển thị các công văn đến được phân công hoặc cấp quyền xem cho tài khoản của bạn."}
            </p>
          </div>

          {canCreateOrManage && (
            <button
              type="button"
              style={ui.button}
              onClick={() => {
                setError("");
                setMessage("");
                setShowForm((current) => !current);
              }}
            >
              <Plus size={18} />
              {showForm ? "Đóng biểu mẫu" : "Tiếp nhận công văn"}
            </button>
          )}
        </div>

        {error && (
          <div role="alert" style={ui.noticeError}>
            {error}
          </div>
        )}

        {message && (
          <div
            role="status"
            style={{
              ...ui.card,
              background: "#ecfdf5",
              color: "#166534",
              borderColor: "#bbf7d0",
            }}
          >
            {message}
          </div>
        )}

        {canCreateOrManage && showForm && (
          <section style={ui.card}>
            <h2 style={{ color: "#07529a", marginTop: 0 }}>
              Tiếp nhận công văn mới
            </h2>

            <form onSubmit={saveDocument}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: 16,
                }}
              >
                <label style={ui.field}>
                  Loại văn bản *
                  <select
                    style={ui.input}
                    value={form.documentTypeId}
                    required
                    onChange={(event) =>
                      update("documentTypeId", event.target.value)
                    }
                  >
                    <option value="">-- Chọn loại văn bản --</option>
                    {types.map((type) => (
                      <option key={type.Id} value={type.Id}>
                        {type.Name}
                      </option>
                    ))}
                  </select>
                </label>

                {field("Số công văn", "documentNumber", "number")}
                {field("Ký hiệu công văn", "documentSymbol")}
                {field("Cơ quan / Đơn vị gửi", "senderName")}
                {field("Ngày ban hành", "documentDate", "date")}
                {field("Ngày tiếp nhận", "receivedDate", "date")}
                {field("Hạn xử lý", "dueDate", "date")}

                <label style={ui.field}>
                  Độ khẩn
                  <select
                    style={ui.input}
                    value={form.urgency}
                    onChange={(event) => update("urgency", event.target.value)}
                  >
                    {Object.entries(urgencyLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div style={{ marginTop: 16 }}>
                {field("Tiêu đề công văn *", "title", "text", true)}
              </div>

              <label style={{ ...ui.field, marginTop: 16 }}>
                Trích yếu nội dung
                <textarea
                  style={{ ...ui.input, resize: "vertical" }}
                  rows={4}
                  value={form.summary}
                  onChange={(event) => update("summary", event.target.value)}
                />
              </label>

              <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
                <button type="submit" style={ui.button} disabled={saving}>
                  <FileText size={17} />
                  {saving ? "Đang lưu..." : "Lưu công văn"}
                </button>
                <button
                  type="button"
                  style={{
                    ...ui.button,
                    background: "#e2e8f0",
                    color: "#334155",
                  }}
                  onClick={() => setShowForm(false)}
                >
                  Hủy
                </button>
              </div>
            </form>
          </section>
        )}

        {/* DANH SÁCH CÔNG VĂN */}
        <section style={ui.card}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 18,
            }}
          >
            <div>
              <h2 style={{ margin: 0 }}>Danh sách công văn đến</h2>
              <p style={{ fontSize: 13, color: "#64748b" }}>
                Hiển thị: {filteredDocuments.length} / {documents.length} công
                văn
              </p>
            </div>

            <div
              style={{
                display: "flex",
                gap: 9,
                alignItems: "center",
                flexWrap: "wrap",
              }}
            >
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                style={{ ...ui.input, width: "auto" }}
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
                style={{ ...ui.input, width: "auto" }}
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
                    left: 10,
                    top: 13,
                    color: "#64748b",
                  }}
                />
                <input
                  style={{ ...ui.input, paddingLeft: 34, width: 250 }}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Tìm kiếm công văn..."
                />
              </div>

              <button
                type="button"
                style={{
                  ...ui.button,
                  background: "#eaf2fc",
                  color: "#07529a",
                }}
                disabled={loading}
                onClick={loadDocuments}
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
                minWidth: 940,
                borderCollapse: "collapse",
              }}
            >
              <thead>
                <tr>
                  <th style={ui.th}>STT</th>
                  <th style={ui.th}>Số / Ký hiệu</th>
                  <th style={ui.th}>Tiêu đề / Trích yếu</th>
                  <th style={ui.th}>Cơ quan gửi</th>
                  <th style={ui.th}>Ngày đến</th>
                  <th style={ui.th}>Độ khẩn</th>
                  <th style={ui.th}>File</th>
                  <th style={ui.th}>Trạng thái</th>
                  <th style={ui.th}>Thao tác</th>
                </tr>
              </thead>

              <tbody>
                {filteredDocuments.map((doc, index) => (
                  <tr key={doc.Id}>
                    <td style={ui.td}>{index + 1}</td>

                    <td style={ui.td}>
                      <strong>
                        {doc.DocumentSymbol || doc.DocumentNumber || "—"}
                      </strong>
                      <div style={{ color: "#64748b" }}>
                        {doc.DocumentTypeName}
                      </div>
                    </td>

                    <td style={ui.td}>
                      <strong>{doc.Title}</strong>
                      <p
                        style={{
                          color: "#64748b",
                          marginBottom: 0,
                          maxWidth: 280,
                        }}
                      >
                        {doc.Summary || "—"}
                      </p>
                    </td>

                    <td style={ui.td}>{doc.SenderName || "—"}</td>
                    <td style={ui.td}>{formatDate(doc.ReceivedDate)}</td>
                    <td style={ui.td}>
                      {urgencyLabels[doc.Urgency] || doc.Urgency}
                    </td>

                    <td style={ui.td}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                        }}
                      >
                        <Paperclip size={15} />
                        {doc.FileCount || 0}
                      </span>
                    </td>

                    <td style={ui.td}>
                      <span
                        style={{
                          padding: "5px 8px",
                          borderRadius: 6,
                          background:
                            doc.Status === "IN_PROGRESS"
                              ? "#fff7ed"
                              : "#eaf2fc",
                          color:
                            doc.Status === "IN_PROGRESS"
                              ? "#9a3412"
                              : "#07529a",
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {statusLabels[doc.Status] || doc.Status}
                      </span>
                    </td>

                    <td style={ui.td}>
                      <button
                        type="button"
                        style={{
                          ...ui.button,
                          padding: "8px 11px",
                          background: "#eaf2fc",
                          color: "#07529a",
                        }}
                        disabled={opening}
                        onClick={() => openDetails(doc.Id)}
                      >
                        <Eye size={16} />
                        Xem
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!loading && filteredDocuments.length === 0 && (
              <div
                style={{ padding: 35, textAlign: "center", color: "#64748b" }}
              >
                <Inbox size={35} />
                <p>Không có công văn đến nào thuộc quyền xem của bạn.</p>
              </div>
            )}

            {loading && (
              <p style={{ textAlign: "center", padding: 20 }}>
                Đang tải dữ liệu...
              </p>
            )}
          </div>
        </section>

        {/* MODAL CHI TIẾT CÔNG VĂN */}
        {selected && (
          <div style={ui.modalOverlay}>
            <div
              role="dialog"
              aria-modal="true"
              style={{
                width: "min(780px, 100%)",
                maxHeight: "90vh",
                overflowY: "auto",
                background: "#fff",
                padding: 24,
                borderRadius: 12,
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
                  Chi tiết công văn đến
                </h2>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  style={{
                    border: 0,
                    padding: 8,
                    borderRadius: 8,
                    background: "#f1f5f9",
                    cursor: "pointer",
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <div style={{ marginTop: 18, lineHeight: 1.8 }}>
                <p>
                  <strong>Tiêu đề:</strong> {selected.Title}
                </p>
                <p>
                  <strong>Loại văn bản:</strong> {selected.DocumentTypeName}
                </p>
                <p>
                  <strong>Số / Ký hiệu:</strong>{" "}
                  {selected.DocumentSymbol || "—"}
                </p>
                <p>
                  <strong>Cơ quan gửi:</strong> {selected.SenderName || "—"}
                </p>
                <p>
                  <strong>Ngày ban hành:</strong>{" "}
                  {formatDate(selected.DocumentDate)} |{" "}
                  <strong>Ngày đến:</strong> {formatDate(selected.ReceivedDate)}
                </p>
                <p>
                  <strong>Hạn xử lý:</strong> {formatDate(selected.DueDate)} |{" "}
                  <strong>Độ khẩn:</strong>{" "}
                  {urgencyLabels[selected.Urgency] || selected.Urgency}
                </p>
                <p>
                  <strong>Trạng thái:</strong>{" "}
                  {statusLabels[selected.Status] || selected.Status}
                </p>
                <p>
                  <strong>Người tiếp nhận:</strong>{" "}
                  {selected.CreatedByName || "—"}
                </p>
                <p>
                  <strong>Trích yếu:</strong> {selected.Summary || "—"}
                </p>
              </div>

              {/* TÀI LIỆU ĐÍNH KÈM */}
              <div
                style={{
                  marginTop: 22,
                  borderTop: "1px solid #e2e8f0",
                  paddingTop: 20,
                }}
              >
                <h3
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    color: "#07529a",
                  }}
                >
                  <Paperclip size={21} />
                  Tài liệu đính kèm ({selected.files.length})
                </h3>

                {selected.files.length === 0 && (
                  <p style={{ color: "#64748b" }}>
                    Công văn chưa có file đính kèm.
                  </p>
                )}

                {selected.files.map((file) => (
                  <div
                    key={file.Id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                      padding: "12px 0",
                      borderBottom: "1px solid #e2e8f0",
                    }}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <FileText size={22} color="#07529a" />
                      <div>
                        <strong
                          style={{ fontSize: 14, wordBreak: "break-word" }}
                        >
                          {file.OriginalName}
                        </strong>
                        <div style={{ color: "#64748b", fontSize: 12 }}>
                          {formatSize(file.SizeBytes)}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 8 }}>
                      {file.MimeType === "application/pdf" && (
                        <button
                          type="button"
                          style={{
                            ...ui.button,
                            background: "#eaf2fc",
                            color: "#07529a",
                          }}
                          disabled={fileBusyId !== null}
                          onClick={() => getFile(file, false)}
                        >
                          <Eye size={16} />
                          Xem
                        </button>
                      )}

                      <button
                        type="button"
                        style={ui.button}
                        disabled={fileBusyId !== null}
                        onClick={() => getFile(file, true)}
                      >
                        <Download size={16} />
                        Tải xuống
                      </button>
                    </div>
                  </div>
                ))}

                {canCreateOrManage && (
                  <div
                    style={{
                      marginTop: 20,
                      padding: 16,
                      background: "#f8fafc",
                      border: "1px dashed #b7c9dc",
                      borderRadius: 10,
                    }}
                  >
                    <label style={ui.field}>
                      Thêm tài liệu vào công văn
                      <input
                        key={fileInputKey}
                        type="file"
                        accept=".pdf,.doc,.docx"
                        onChange={(event) =>
                          setSelectedFile(event.target.files?.[0] || null)
                        }
                        style={{ ...ui.input, padding: 8 }}
                      />
                    </label>

                    <p style={{ color: "#64748b", fontSize: 13 }}>
                      Chấp nhận PDF, DOC, DOCX. Tối đa 10 MB cho mỗi file.
                    </p>

                    <button
                      type="button"
                      style={ui.button}
                      disabled={!selectedFile || uploading}
                      onClick={uploadFile}
                    >
                      <Upload size={17} />
                      {uploading ? "Đang tải file..." : "Tải tài liệu lên"}
                    </button>
                  </div>
                )}
              </div>

              {canCreateOrManage && (
                <div
                  style={{
                    marginTop: 22,
                    borderTop: "1px solid #e2e8f0",
                    paddingTop: 20,
                  }}
                >
                  <h3 style={{ color: "#07529a" }}>Quy trình xử lý công văn</h3>

                  {selected.Status === "REGISTERED" ? (
                    <button
                      type="button"
                      style={{ ...ui.button, background: "#0f766e" }}
                      onClick={openForward}
                    >
                      <Send size={17} />
                      Chuyển lãnh đạo
                    </button>
                  ) : (
                    <p
                      style={{
                        padding: 12,
                        background: "#f1f5f9",
                        color: "#475569",
                        borderRadius: 8,
                      }}
                    >
                      Trạng thái hiện tại:{" "}
                      <strong>
                        {statusLabels[selected.Status] || selected.Status}
                      </strong>
                      .
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                style={{
                  ...ui.button,
                  marginTop: 20,
                  background: "#e2e8f0",
                  color: "#334155",
                }}
                onClick={() => setSelected(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        )}

        {/* MODAL CHUYỂN LÃNH ĐẠO */}
        {selected && showForward && (
          <div style={{ ...ui.modalOverlay, zIndex: 1500 }}>
            <div
              role="dialog"
              aria-modal="true"
              style={{
                width: "min(600px, 100%)",
                maxHeight: "90vh",
                overflowY: "auto",
                background: "#fff",
                padding: 24,
                borderRadius: 12,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 18,
                }}
              >
                <h2 style={{ margin: 0, color: "#07529a" }}>
                  Chuyển công văn cho lãnh đạo
                </h2>
                <button
                  type="button"
                  onClick={() => setShowForward(false)}
                  disabled={forwarding}
                  style={{
                    border: 0,
                    padding: 8,
                    borderRadius: 8,
                    background: "#f1f5f9",
                    cursor: "pointer",
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              {forwardError && <div style={ui.noticeError}>{forwardError}</div>}

              <form onSubmit={submitForward}>
                <label style={ui.field}>
                  Lãnh đạo tiếp nhận *
                  <select
                    required
                    style={ui.input}
                    value={forwardForm.leaderUserId}
                    disabled={loadingLeaders || forwarding}
                    onChange={(event) =>
                      setForwardForm((current) => ({
                        ...current,
                        leaderUserId: event.target.value,
                      }))
                    }
                  >
                    <option value="">-- Chọn lãnh đạo --</option>
                    {leaders.map((leader) => (
                      <option key={leader.Id} value={leader.Id}>
                        {leader.FullName}{" "}
                        {leader.Username ? `(${leader.Username})` : ""}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ ...ui.field, marginTop: 18 }}>
                  <span
                    style={{ display: "flex", alignItems: "center", gap: 7 }}
                  >
                    <CalendarDays size={16} /> Hạn xử lý
                  </span>
                  <input
                    type="date"
                    style={ui.input}
                    value={forwardForm.dueDate}
                    disabled={forwarding}
                    onChange={(event) =>
                      setForwardForm((current) => ({
                        ...current,
                        dueDate: event.target.value,
                      }))
                    }
                  />
                </label>

                <label style={{ ...ui.field, marginTop: 18 }}>
                  Ý kiến chuyển
                  <textarea
                    rows={4}
                    maxLength={2000}
                    style={{ ...ui.input, resize: "vertical" }}
                    value={forwardForm.note}
                    disabled={forwarding}
                    onChange={(event) =>
                      setForwardForm((current) => ({
                        ...current,
                        note: event.target.value,
                      }))
                    }
                  />
                </label>

                <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
                  <button
                    type="submit"
                    style={{ ...ui.button, background: "#0f766e" }}
                    disabled={
                      forwarding || loadingLeaders || !forwardForm.leaderUserId
                    }
                  >
                    <Send size={17} />
                    {forwarding ? "Đang chuyển..." : "Xác nhận chuyển lãnh đạo"}
                  </button>
                  <button
                    type="button"
                    style={{
                      ...ui.button,
                      background: "#e2e8f0",
                      color: "#334155",
                    }}
                    onClick={() => setShowForward(false)}
                  >
                    Hủy
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL XEM PDF */}
        {preview && (
          <div
            style={{
              ...ui.modalOverlay,
              zIndex: 2000,
              background: "rgba(15,23,42,.75)",
            }}
          >
            <div
              style={{
                width: "min(1050px, 100%)",
                height: "90vh",
                background: "#fff",
                borderRadius: 12,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  padding: "12px 18px",
                  display: "flex",
                  justifyContent: "space-between",
                  borderBottom: "1px solid #e2e8f0",
                }}
              >
                <strong>{preview.name}</strong>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  style={{
                    border: 0,
                    padding: 8,
                    cursor: "pointer",
                    background: "#f1f5f9",
                    borderRadius: 8,
                  }}
                >
                  <X size={21} />
                </button>
              </div>
              <iframe
                src={preview.url}
                title={preview.name}
                style={{ flex: 1, width: "100%", border: 0 }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
