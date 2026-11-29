import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Plus,
  Search,
  RefreshCw,
  Eye,
  Paperclip,
  Send,
  X,
  FileText,
  Download,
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
  container: { maxWidth: 1180, margin: "0 auto" },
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
  input: {
    width: "100%",
    boxSizing: "border-box",
    border: "1px solid #cbd5e1",
    borderRadius: 8,
    padding: "9px 12px",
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

export default function OutgoingDocumentsPage({
  user,
  token,
  onBack,
  onLogout,
}) {
  const canIssueOutgoing =
    hasRole(user, "ADMIN") ||
    hasRole(user, "VAN_THU") ||
    hasRole(user, "LANH_DAO");

  const [documents, setDocuments] = useState([]);
  const [meta, setMeta] = useState({ documentTypes: [], units: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [search, setSearch] = useState("");
  const [selectedYear, setSelectedYear] = useState("ALL");
  const [selectedMonth, setSelectedMonth] = useState("ALL");

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    documentSymbol: "",
    title: "",
    recipientName: "",
    recipientEmail: "",
    documentTypeId: "",
    issuingUnitId: "",
    documentDate: new Date().toISOString().slice(0, 10),
    urgency: "NORMAL",
    summary: "",
  });
  const [file, setFile] = useState(null);

  const [selectedDoc, setSelectedDoc] = useState(null);
  const [preview, setPreview] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [docsRes, metaRes] = await Promise.all([
        fetch(`${API}/outgoing-documents`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        }),
        fetch(`${API}/outgoing-documents/meta`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        }),
      ]);

      if (docsRes.status === 401 || metaRes.status === 401) {
        onLogout?.();
        return;
      }

      const docsData = await docsRes.json();
      const metaData = await metaRes.json();

      if (!docsRes.ok || !docsData.success) {
        throw new Error(
          docsData.message || "Không tải được danh sách công văn đi.",
        );
      }

      setDocuments(docsData.documents || []);
      if (metaData.success) {
        setMeta({
          documentTypes: metaData.documentTypes || [],
          units: metaData.units || [],
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!preview?.url) return;
    return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  async function handleCreate(event) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      const formData = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v) formData.append(k, v);
      });
      if (file) formData.append("file", file);

      const res = await fetch(`${API}/outgoing-documents`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success)
        throw new Error(data.message || "Không thể phát hành công văn đi.");

      setSuccessMsg(data.message);
      setCreateOpen(false);
      setForm({
        documentSymbol: "",
        title: "",
        recipientName: "",
        recipientEmail: "",
        documentTypeId: "",
        issuingUnitId: "",
        documentDate: new Date().toISOString().slice(0, 10),
        urgency: "NORMAL",
        summary: "",
      });
      setFile(null);
      await loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetail(id) {
    setError("");
    try {
      const res = await fetch(`${API}/outgoing-documents/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok || !data.success)
        throw new Error(data.message || "Không tải được chi tiết.");
      setSelectedDoc({
        ...data.document,
        files: data.files || [],
        recipients: data.recipients || [],
      });
    } catch (err) {
      setError(err.message);
    }
  }

  async function openFile(fileItem, download = false) {
    try {
      const urlApi = `${API}/outgoing-documents/files/${fileItem.Id}/content${download ? "?download=1" : ""}`;
      const res = await fetch(urlApi, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Không đọc được file công văn đi.");
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);

      if (download || fileItem.MimeType !== "application/pdf") {
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileItem.OriginalName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
        return;
      }

      setPreview({ url: blobUrl, name: fileItem.OriginalName });
    } catch (err) {
      setError(err.message);
    }
  }

  const availableYears = useMemo(() => {
    const years = new Set([String(new Date().getFullYear())]);
    documents.forEach((d) => {
      const dateStr = String(d.DocumentDate || d.CreatedAt || "");
      if (dateStr.length >= 4) years.add(dateStr.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [documents]);

  const filtered = documents.filter((doc) => {
    const dateStr = String(doc.DocumentDate || doc.CreatedAt || "");
    if (selectedYear !== "ALL" && dateStr.slice(0, 4) !== selectedYear)
      return false;
    if (selectedMonth !== "ALL" && dateStr.slice(5, 7) !== selectedMonth)
      return false;

    const kw = search.trim().toLowerCase();
    if (!kw) return true;
    return [
      doc.DocumentSymbol,
      doc.Title,
      doc.RecipientName,
      doc.IssuingUnitName,
    ].some((v) =>
      String(v || "")
        .toLowerCase()
        .includes(kw),
    );
  });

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
          <ArrowLeft size={17} /> Trở về tổng quan
        </button>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 22,
          }}
        >
          <div>
            <h1 style={{ color: "#07529a", margin: "0 0 6px" }}>
              Danh sách công văn đi
            </h1>
            <p style={{ color: "#64748b", margin: 0 }}>
              {canIssueOutgoing
                ? "Soạn thảo, phát hành và lưu trữ công văn gửi ra ngoài đơn vị."
                : "Hiển thị các công văn đi được cấp quyền xem cho tài khoản của bạn."}
            </p>
          </div>

          {canIssueOutgoing && (
            <button
              type="button"
              style={styles.button}
              onClick={() => setCreateOpen(true)}
            >
              <Plus size={18} /> Phát hành công văn đi
            </button>
          )}
        </div>

        {error && (
          <div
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
        {successMsg && (
          <div
            style={{
              ...styles.card,
              background: "#ecfdf5",
              borderColor: "#a7f3d0",
              color: "#047857",
            }}
          >
            {successMsg}
          </div>
        )}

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
            <div>
              <h2 style={{ margin: 0 }}>Danh sách công văn đi</h2>
              <small style={{ color: "#64748b" }}>
                Hiển thị: {filtered.length} / {documents.length} công văn
              </small>
            </div>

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
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm số ký hiệu, tiêu đề, nơi nhận..."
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
                onClick={loadData}
              >
                <RefreshCw size={17} /> Làm mới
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
                  <th style={styles.th}>Tiêu đề / Trích yếu</th>
                  <th style={styles.th}>Nơi nhận</th>
                  <th style={styles.th}>Ngày phát hành</th>
                  <th style={styles.th}>Độ khẩn</th>
                  <th style={styles.th}>File</th>
                  <th style={styles.th}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((doc, idx) => (
                  <tr key={doc.Id}>
                    <td style={styles.td}>{idx + 1}</td>
                    <td style={styles.td}>
                      <strong>{doc.DocumentSymbol || "—"}</strong>
                      <div style={{ fontSize: 12, color: "#64748b" }}>
                        {doc.DocumentTypeName || "Công văn"}
                      </div>
                    </td>
                    <td style={styles.td}>
                      <strong>{doc.Title}</strong>
                      {doc.Summary && (
                        <div style={{ fontSize: 13, color: "#64748b" }}>
                          {doc.Summary}
                        </div>
                      )}
                    </td>
                    <td style={styles.td}>{doc.RecipientName || "—"}</td>
                    <td style={styles.td}>{formatDate(doc.DocumentDate)}</td>
                    <td style={styles.td}>
                      {urgencyLabels[doc.Urgency] || doc.Urgency}
                    </td>
                    <td style={styles.td}>
                      <Paperclip size={15} /> {doc.FileCount || 0}
                    </td>
                    <td style={styles.td}>
                      <button
                        type="button"
                        style={styles.button}
                        onClick={() => openDetail(doc.Id)}
                      >
                        <Eye size={16} /> Xem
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
                <Send size={34} />
                <p>Không có công văn đi nào thuộc quyền xem của bạn.</p>
              </div>
            )}
          </div>
        </section>

        {/* MODAL TẠO CÔNG VĂN ĐI */}
        {canIssueOutgoing && createOpen && (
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
            <form
              onSubmit={handleCreate}
              style={{
                background: "#fff",
                borderRadius: 12,
                padding: 24,
                width: "min(720px, 100%)",
                maxHeight: "90vh",
                overflowY: "auto",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                }}
              >
                <h2 style={{ margin: 0, color: "#07529a" }}>
                  Phát hành công văn đi mới
                </h2>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  style={{
                    border: 0,
                    padding: 8,
                    borderRadius: 8,
                    cursor: "pointer",
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                  gap: 14,
                }}
              >
                <div>
                  <label>
                    <strong>Số / Ký hiệu văn bản</strong>
                  </label>
                  <input
                    style={styles.input}
                    placeholder="VD: 45/CV-ĐHQN"
                    value={form.documentSymbol}
                    onChange={(e) =>
                      setForm({ ...form, documentSymbol: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label>
                    <strong>Ngày phát hành *</strong>
                  </label>
                  <input
                    type="date"
                    required
                    style={styles.input}
                    value={form.documentDate}
                    onChange={(e) =>
                      setForm({ ...form, documentDate: e.target.value })
                    }
                  />
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label>
                    <strong>Tiêu đề công văn *</strong>
                  </label>
                  <input
                    required
                    style={styles.input}
                    placeholder="Nhập tiêu đề công văn đi"
                    value={form.title}
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label>
                    <strong>Nơi nhận (Cơ quan / Đơn vị nhận) *</strong>
                  </label>
                  <input
                    required
                    style={styles.input}
                    placeholder="VD: Bộ Giáo dục và Đào tạo"
                    value={form.recipientName}
                    onChange={(e) =>
                      setForm({ ...form, recipientName: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label>
                    <strong>Email nơi nhận</strong>
                  </label>
                  <input
                    type="email"
                    style={styles.input}
                    placeholder="vanthu@donvi.vn"
                    value={form.recipientEmail}
                    onChange={(e) =>
                      setForm({ ...form, recipientEmail: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label>
                    <strong>Loại văn bản</strong>
                  </label>
                  <select
                    style={styles.input}
                    value={form.documentTypeId}
                    onChange={(e) =>
                      setForm({ ...form, documentTypeId: e.target.value })
                    }
                  >
                    <option value="">-- Chọn loại văn bản --</option>
                    {meta.documentTypes.map((t) => (
                      <option key={t.Id} value={t.Id}>
                        {t.Name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>
                    <strong>Đơn vị soạn thảo</strong>
                  </label>
                  <select
                    style={styles.input}
                    value={form.issuingUnitId}
                    onChange={(e) =>
                      setForm({ ...form, issuingUnitId: e.target.value })
                    }
                  >
                    <option value="">-- Chọn đơn vị --</option>
                    {meta.units.map((u) => (
                      <option key={u.Id} value={u.Id}>
                        {u.Name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>
                    <strong>Độ khẩn</strong>
                  </label>
                  <select
                    style={styles.input}
                    value={form.urgency}
                    onChange={(e) =>
                      setForm({ ...form, urgency: e.target.value })
                    }
                  >
                    <option value="NORMAL">Thường</option>
                    <option value="URGENT">Khẩn</option>
                    <option value="VERY_URGENT">Thượng khẩn</option>
                    <option value="EXPRESS">Hỏa tốc</option>
                  </select>
                </div>
                <div>
                  <label>
                    <strong>Tệp đính kèm (PDF / Word)</strong>
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    style={styles.input}
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label>
                    <strong>Trích yếu nội dung</strong>
                  </label>
                  <textarea
                    rows={3}
                    style={styles.input}
                    value={form.summary}
                    onChange={(e) =>
                      setForm({ ...form, summary: e.target.value })
                    }
                  />
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 10,
                  marginTop: 20,
                }}
              >
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  style={{ ...styles.button, background: "#64748b" }}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={styles.button}
                >
                  <Send size={16} /> {submitting ? "Đang lưu..." : "Phát hành"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* MODAL CHI TIẾT CÔNG VĂN ĐI */}
        {selectedDoc && (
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
              style={{
                background: "#fff",
                borderRadius: 12,
                padding: 24,
                width: "min(760px, 100%)",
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
                  Chi tiết công văn đi
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedDoc(null)}
                  style={{
                    border: 0,
                    padding: 8,
                    borderRadius: 8,
                    cursor: "pointer",
                  }}
                >
                  <X size={20} />
                </button>
              </div>

              <div style={{ marginTop: 14, lineHeight: 1.8 }}>
                <p>
                  <strong>Số / Ký hiệu:</strong> {selectedDoc.DocumentSymbol}
                </p>
                <p>
                  <strong>Tiêu đề:</strong> {selectedDoc.Title}
                </p>
                <p>
                  <strong>Ngày phát hành:</strong>{" "}
                  {formatDate(selectedDoc.DocumentDate)}
                </p>
                <p>
                  <strong>Đơn vị soạn thảo:</strong>{" "}
                  {selectedDoc.IssuingUnitName || "—"}
                </p>
                <p>
                  <strong>Nơi nhận:</strong>{" "}
                  {(selectedDoc.recipients || [])
                    .map((r) => r.RecipientName)
                    .join(", ") || "—"}
                </p>
                <p>
                  <strong>Trích yếu:</strong> {selectedDoc.Summary || "—"}
                </p>
              </div>

              <h3 style={{ color: "#07529a" }}>Tệp đính kèm</h3>
              {selectedDoc.files.length === 0 && (
                <p style={{ color: "#64748b" }}>Không có tệp đính kèm.</p>
              )}
              {selectedDoc.files.map((f) => (
                <div
                  key={f.Id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 0",
                    borderBottom: "1px solid #e2e8f0",
                  }}
                >
                  <div
                    style={{ display: "flex", alignItems: "center", gap: 8 }}
                  >
                    <FileText size={20} color="#07529a" />
                    <span>{f.OriginalName}</span>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {f.MimeType === "application/pdf" && (
                      <button
                        type="button"
                        style={styles.button}
                        onClick={() => openFile(f, false)}
                      >
                        <Eye size={16} /> Xem PDF
                      </button>
                    )}
                    <button
                      type="button"
                      style={{ ...styles.button, background: "#0f766e" }}
                      onClick={() => openFile(f, true)}
                    >
                      <Download size={16} /> Tải xuống
                    </button>
                  </div>
                </div>
              ))}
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
                    padding: 8,
                    borderRadius: 8,
                    cursor: "pointer",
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
