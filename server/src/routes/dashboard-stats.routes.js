const express = require("express");
const { getDB, sql } = require("../config/database");
const { requireAuth } = require("../middleware/auth.middleware");

const router = express.Router();
router.use(requireAuth);

// ==========================================
// 1. THỐNG KÊ TRANG TỔNG QUAN
// GET /api/dashboard/stats
// ==========================================
router.get("/stats", async (req, res) => {
  const userId = Number(req.user?.Id) || 0;

  try {
    const db = await getDB();
    const result = await db.request().input("userId", sql.BigInt, userId)
      .query(`
      SELECT
        (SELECT COUNT(*) FROM dbo.Documents WHERE Direction = 'INCOMING') AS IncomingTotal,
        (SELECT COUNT(*) FROM dbo.Documents WHERE Direction = 'OUTGOING') AS OutgoingTotal,
        (SELECT COUNT(*) FROM dbo.DocumentAssignments WHERE AssignedToUserId = @userId AND Status <> 'COMPLETED') AS MyPendingTasks,
        (SELECT COUNT(*) FROM dbo.Documents WHERE Urgency IN ('URGENT', 'VERY_URGENT', 'EXPRESS')) AS UrgentTotal
    `);

    return res.json({
      success: true,
      stats: result.recordset[0] || {
        IncomingTotal: 0,
        OutgoingTotal: 0,
        MyPendingTasks: 0,
        UrgentTotal: 0,
      },
    });
  } catch (error) {
    console.error("[Dashboard Stats]", error);
    return res
      .status(500)
      .json({ success: false, message: "Không tải được thống kê." });
  }
});

// ==========================================
// 2. QUY TRÌNH & LỊCH SỬ LUÂN CHUYỂN CÔNG VĂN
// GET /api/dashboard/workflow
// ==========================================
router.get("/workflow", async (req, res) => {
  try {
    const db = await getDB();
    const [docsRes, historyRes] = await Promise.all([
      db.request().query(`
        SELECT
          d.Id,
          d.Direction,
          d.DocumentSymbol,
          d.Title,
          d.Urgency,
          d.Status,
          COALESCE(d.ReceivedDate, d.DocumentDate, CAST(d.CreatedAt AS date)) AS EffectiveDate,
          d.CreatedAt,
          (
            SELECT COUNT(*)
            FROM dbo.DocumentAssignments a
            WHERE a.DocumentId = d.Id
          ) AS AssignmentCount
        FROM dbo.Documents d
        ORDER BY d.CreatedAt DESC, d.Id DESC
      `),
      db.request().query(`
        SELECT
          h.Id,
          h.DocumentId,
          d.DocumentSymbol,
          d.Title AS DocumentTitle,
          d.Direction,
          h.ActionCode,
          h.OldStatus,
          h.NewStatus,
          h.Note,
          h.CreatedAt,
          u.FullName AS ActorName
        FROM dbo.DocumentHistory h
        INNER JOIN dbo.Documents d ON d.Id = h.DocumentId
        LEFT JOIN dbo.Users u ON u.Id = h.ActorId
        ORDER BY h.CreatedAt DESC, h.Id DESC
      `),
    ]);

    return res.json({
      success: true,
      documents: docsRes.recordset,
      history: historyRes.recordset,
    });
  } catch (error) {
    console.error("[Workflow]", error);
    return res
      .status(500)
      .json({ success: false, message: "Không tải được quy trình xử lý." });
  }
});

module.exports = router;
