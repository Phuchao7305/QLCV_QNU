import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Search,
  RefreshCw,
  GitCommitHorizontal,
} from "lucide-react";

const API = "http://localhost:5000/api";

const statusMap = {
  REGISTERED: "Đã tiếp nhận",
  IN_PROGRESS: "Đang xử lý",
  COMPLETED: "Hoàn thành",
  ISSUED: "Đã phát hành",
  DRAFT: "Bản thảo",
};

const actionMap = {
  REGISTER_INCOMING: "Tiếp nhận công văn đến",
  FORWARD_TO_LEADER: "Chuyển lãnh đạo phê duyệt",
  ASSIGN_HANDLER: "Phân công cán bộ xử lý",
  UPDATE_ASSIGNMENT_STATUS: "Cập nhật tiến độ xử lý",
  ISSUE_OUTGOING: "Phát hành công văn đi",
};

export default function WorkflowPage({ token, onBack, onLogout }) {
  const [documents, setDocuments] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [selectedYear, setSelectedYear] = useState("ALL");
  const [selectedMonth, setSelectedMonth] = useState("ALL");
  const [directionFilter, setDirectionFilter] = useState("ALL");

  const loadWorkflow = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API}/dashboard/workflow`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (res.status === 401) {
        onLogout?.();
        return;
      }
      const data = await res.json();
      if (!res.ok || !data.success)
        throw new Error(data.message || "Không tải được quy trình xử lý.");

      setDocuments(data.documents || []);
      setHistory(data.history || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [token, onLogout]);

  useEffect(() => {
    loadWorkflow();
  }, [loadWorkflow]);

  const availableYears = useMemo(() => {
    const years = new Set([String(new Date().getFullYear())]);
    history.forEach((h) => {
      const d = String(h.CreatedAt || "");
      if (d.length >= 4) years.add(d.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [history]);

  const filteredHistory = history.filter((item) => {
    const dateStr = String(item.CreatedAt || "");
    if (selectedYear !== "ALL" && dateStr.slice(0, 4) !== selectedYear)
      return false;
    if (selectedMonth !== "ALL" && dateStr.slice(5, 7) !== selectedMonth)
      return false;
    if (directionFilter !== "ALL" && item.Direction !== directionFilter)
      return false;

    const kw = search.trim().toLowerCase();
    if (!kw) return true;
    return [
      item.DocumentSymbol,
      item.DocumentTitle,
      item.ActorName,
      item.Note,
    ].some((v) =>
      String(v || "")
        .toLowerCase()
        .includes(kw),
    );
  });

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#f1f5f9",
        padding: "24px 16px",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <div style={{ maxWidth: 1180, margin: "0 auto" }}>
        <button
          type="button"
          onClick={onBack}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            background: "#fff",
            color: "#07529a",
            border: "1px solid #cbd5e1",
            borderRadius: 8,
            padding: "9px 14px",
            fontWeight: 600,
            cursor: "pointer",
            marginBottom: 20,
          }}
        >
          <ArrowLeft size={17} /> Trở về tổng quan
        </button>

        <h1 style={{ color: "#07529a", marginBottom: 6 }}>
          Quy trình & Nhật ký xử lý công văn
        </h1>
        <p style={{ color: "#64748b", marginBottom: 22 }}>
          Theo dõi toàn bộ luồng luân chuyển công văn từ khâu tiếp nhận, trình
          lãnh đạo đến phân công và hoàn thành.
        </p>

        {error && (
          <div
            style={{
              background: "#fef2f2",
              border: "1px solid #fecaca",
              color: "#b91c1c",
              padding: 14,
              borderRadius: 10,
              marginBottom: 16,
            }}
          >
            {error}
          </div>
        )}

        {/* TỔNG QUAN TIẾN ĐỘ VĂN BẢN */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 14,
            marginBottom: 20,
          }}
        >
          {[
            ["Tổng văn bản hệ thống", documents.length],
            [
              "Đang xử lý",
              documents.filter((d) => d.Status === "IN_PROGRESS").length,
            ],
            [
              "Đã hoàn thành / Phát hành",
              documents.filter((d) =>
                ["COMPLETED", "ISSUED"].includes(d.Status),
              ).length,
            ],
            ["Lượt luân chuyển ghi nhận", filteredHistory.length],
          ].map(([label, val]) => (
            <div
              key={label}
              style={{
                background: "#fff",
                borderRadius: 12,
                padding: 18,
                border: "1px solid #e2e8f0",
              }}
            >
              <div style={{ color: "#64748b", fontSize: 14 }}>{label}</div>
              <strong style={{ fontSize: 28, color: "#07529a" }}>{val}</strong>
            </div>
          ))}
        </div>

        {/* NHẬT KÝ LUÂN CHUYỂN */}
        <section
          style={{
            background: "#fff",
            borderRadius: 12,
            padding: 20,
            border: "1px solid #e2e8f0",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              marginBottom: 18,
            }}
          >
            <h2 style={{ margin: 0 }}>Lịch sử luân chuyển & Xử lý</h2>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <select
                value={directionFilter}
                onChange={(e) => setDirectionFilter(e.target.value)}
                style={{
                  border: "1px solid #cbd5e1",
                  padding: "9px 12px",
                  borderRadius: 8,
                }}
              >
                <option value="ALL">Tất cả loại luồng</option>
                <option value="INCOMING">Công văn đến</option>
                <option value="OUTGOING">Công văn đi</option>
              </select>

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
                  placeholder="Tìm công văn, người thực hiện..."
                  style={{
                    border: "1px solid #cbd5e1",
                    padding: "9px 12px 9px 37px",
                    borderRadius: 8,
                    width: 250,
                  }}
                />
              </div>

              <button
                type="button"
                onClick={loadWorkflow}
                disabled={loading}
                style={{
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
                }}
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
                  <th
                    style={{
                      textAlign: "left",
                      padding: 12,
                      background: "#f8fafc",
                      fontSize: 13,
                    }}
                  >
                    Thời gian
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: 12,
                      background: "#f8fafc",
                      fontSize: 13,
                    }}
                  >
                    Công văn
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: 12,
                      background: "#f8fafc",
                      fontSize: 13,
                    }}
                  >
                    Bước thực hiện
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: 12,
                      background: "#f8fafc",
                      fontSize: 13,
                    }}
                  >
                    Người thực hiện
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: 12,
                      background: "#f8fafc",
                      fontSize: 13,
                    }}
                  >
                    Chuyển trạng thái
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: 12,
                      background: "#f8fafc",
                      fontSize: 13,
                    }}
                  >
                    Nội dung / Ghi chú
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.map((h) => (
                  <tr key={h.Id}>
                    <td
                      style={{
                        padding: 12,
                        borderTop: "1px solid #e2e8f0",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {new Date(h.CreatedAt).toLocaleString("vi-VN")}
                    </td>
                    <td style={{ padding: 12, borderTop: "1px solid #e2e8f0" }}>
                      <strong>{h.DocumentSymbol || "—"}</strong>
                      <div style={{ fontSize: 13, color: "#475569" }}>
                        {h.DocumentTitle}
                      </div>
                    </td>
                    <td style={{ padding: 12, borderTop: "1px solid #e2e8f0" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontWeight: 600,
                          color: "#07529a",
                        }}
                      >
                        <GitCommitHorizontal size={16} />
                        {actionMap[h.ActionCode] || h.ActionCode}
                      </span>
                    </td>
                    <td style={{ padding: 12, borderTop: "1px solid #e2e8f0" }}>
                      {h.ActorName || "Hệ thống"}
                    </td>
                    <td style={{ padding: 12, borderTop: "1px solid #e2e8f0" }}>
                      <span
                        style={{
                          fontSize: 12,
                          background: "#eff6ff",
                          color: "#07529a",
                          padding: "4px 8px",
                          borderRadius: 6,
                        }}
                      >
                        {(statusMap[h.OldStatus] || h.OldStatus || "—") +
                          " → " +
                          (statusMap[h.NewStatus] || h.NewStatus || "—")}
                      </span>
                    </td>
                    <td style={{ padding: 12, borderTop: "1px solid #e2e8f0" }}>
                      {h.Note || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!loading && filteredHistory.length === 0 && (
              <p style={{ textAlign: "center", padding: 32, color: "#64748b" }}>
                Chưa có bản ghi luân chuyển nào phù hợp.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
