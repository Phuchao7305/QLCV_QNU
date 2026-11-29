const express = require("express");

const { getDB, sql } = require("../config/database");

const { requireAuth, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();

// Tất cả API nghiệp vụ phải đăng nhập.
router.use(requireAuth);

function validId(value) {
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }

  return id;
}

function validDate(value) {
  if (!value) return null;

  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T12:00:00Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    return false;
  }

  // Hạn xử lý tính đến hết ngày được chọn.
  return new Date(`${value}T23:59:59Z`);
}

function sendError(res, error) {
  console.error("[Document Workflow]", error.message);

  return res.status(500).json({
    success: false,
    message: "Có lỗi khi xử lý quy trình công văn.",
  });
}

// ==========================================
// 1. DANH SÁCH LÃNH ĐẠO
// GET /api/document-workflow/leaders
// ==========================================

router.get("/leaders", requireRole("ADMIN", "VAN_THU"), async (req, res) => {
  try {
    const db = await getDB();

    const result = await db.request().query(`
        SELECT DISTINCT
          u.Id,
          u.FullName,
          u.Username
        FROM dbo.Users u
        INNER JOIN dbo.UserRoles ur
          ON ur.UserId = u.Id
        INNER JOIN dbo.Roles r
          ON r.Id = ur.RoleId
        WHERE
          u.Status = 'ACTIVE'
          AND r.Code = 'LANH_DAO'
        ORDER BY
          u.FullName,
          u.Id
      `);

    return res.json({
      success: true,
      count: result.recordset.length,
      leaders: result.recordset,
    });
  } catch (error) {
    return sendError(res, error);
  }
});

// ==========================================
// 2. CÔNG VĂN ĐƯỢC GIAO CHO TÔI
// GET /api/document-workflow/my-assignments
// ==========================================

router.get(
  "/my-assignments",
  requireRole(
    "ADMIN",
    "LANH_DAO",
    "TRUONG_DON_VI",
    "VAN_THU",
    "GIANG_VIEN",
    "NHAN_VIEN",
  ),
  async (req, res) => {
    const userId = validId(req.user?.Id);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Phiên đăng nhập không hợp lệ.",
      });
    }

    try {
      const db = await getDB();

      const result = await db.request().input("userId", sql.BigInt, userId)
        .query(`
          SELECT
            a.Id AS AssignmentId,
            a.DocumentId,
            a.AssignedBy,
            sender.FullName AS AssignedByName,
            a.AssignedToUserId,
            a.AssignmentType,
            a.Status AS AssignmentStatus,
            a.DueDate AS AssignmentDueDate,
            a.Feedback,
            a.AssignedAt,
            a.CompletedAt,

            d.Title,
            d.DocumentSymbol,
            d.DocumentNumber,
            d.SenderName,
            d.Summary,
            d.Urgency,
            d.Status AS DocumentStatus,
            d.DocumentDate,
            d.ReceivedDate,

            dt.Name AS DocumentTypeName

          FROM dbo.DocumentAssignments a

          INNER JOIN dbo.Documents d
            ON d.Id = a.DocumentId

          LEFT JOIN dbo.DocumentTypes dt
            ON dt.Id = d.DocumentTypeId

          LEFT JOIN dbo.Users sender
            ON sender.Id = a.AssignedBy

          WHERE
            a.AssignedToUserId = @userId
            AND d.Direction = 'INCOMING'

          ORDER BY
            a.AssignedAt DESC,
            a.Id DESC
        `);

      return res.json({
        success: true,
        count: result.recordset.length,
        assignments: result.recordset,
      });
    } catch (error) {
      return sendError(res, error);
    }
  },
);

// ==========================================
// 3. VĂN THƯ CHUYỂN CHO LÃNH ĐẠO
//
// POST /api/document-workflow/:documentId/forward
//
// Body:
// {
//   "leaderUserId": 3,
//   "dueDate": "2026-12-05",
//   "note": "Kính trình lãnh đạo xem xét."
// }
// ==========================================

router.post(
  "/:documentId/forward",
  requireRole("ADMIN", "VAN_THU"),
  async (req, res) => {
    const documentId = validId(req.params.documentId);

    const leaderUserId = validId(req.body?.leaderUserId);

    const actorId = validId(req.user?.Id);

    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";

    const dueDate = validDate(req.body?.dueDate);

    if (!documentId || !leaderUserId || !actorId) {
      return res.status(400).json({
        success: false,
        message: "Mã công văn hoặc lãnh đạo nhận không hợp lệ.",
      });
    }

    if (note.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Ý kiến chuyển không được vượt quá 2000 ký tự.",
      });
    }

    if (dueDate === false) {
      return res.status(400).json({
        success: false,
        message: "Ngày hạn xử lý không hợp lệ.",
      });
    }

    let transaction;
    let inTransaction = false;

    try {
      const db = await getDB();

      transaction = new sql.Transaction(db);

      await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);

      inTransaction = true;

      // ------------------------------------
      // KIỂM TRA CÔNG VĂN
      // Khóa bản ghi trong khi chuyển để
      // hạn chế việc chuyển trùng đồng thời.
      // ------------------------------------

      const documentResult = await new sql.Request(transaction).input(
        "documentId",
        sql.BigInt,
        documentId,
      ).query(`
          SELECT
            Id,
            Title,
            Status
          FROM dbo.Documents
            WITH (UPDLOCK, HOLDLOCK)
          WHERE
            Id = @documentId
            AND Direction = 'INCOMING'
        `);

      if (documentResult.recordset.length === 0) {
        await transaction.rollback();
        inTransaction = false;

        return res.status(404).json({
          success: false,
          message: "Không tìm thấy công văn đến.",
        });
      }

      const document = documentResult.recordset[0];

      // Bước chuyển lãnh đạo đầu tiên
      // chỉ áp dụng công văn đã tiếp nhận.
      if (document.Status !== "REGISTERED") {
        await transaction.rollback();
        inTransaction = false;

        return res.status(409).json({
          success: false,
          message:
            "Chỉ được chuyển công văn đang ở " + "trạng thái Đã tiếp nhận.",
        });
      }

      // ------------------------------------
      // KIỂM TRA TÀI KHOẢN LÃNH ĐẠO
      // ------------------------------------

      const leaderResult = await new sql.Request(transaction).input(
        "leaderUserId",
        sql.BigInt,
        leaderUserId,
      ).query(`
          SELECT DISTINCT
            u.Id,
            u.FullName
          FROM dbo.Users u
          INNER JOIN dbo.UserRoles ur
            ON ur.UserId = u.Id
          INNER JOIN dbo.Roles r
            ON r.Id = ur.RoleId
          WHERE
            u.Id = @leaderUserId
            AND u.Status = 'ACTIVE'
            AND r.Code = 'LANH_DAO'
        `);

      if (leaderResult.recordset.length === 0) {
        await transaction.rollback();
        inTransaction = false;

        return res.status(400).json({
          success: false,
          message: "Tài khoản nhận không phải lãnh đạo " + "đang hoạt động.",
        });
      }

      const leader = leaderResult.recordset[0];

      // ------------------------------------
      // LƯU PHÂN CÔNG VÀO SQL SERVER
      // ------------------------------------

      const assignmentResult = await new sql.Request(transaction)
        .input("documentId", sql.BigInt, documentId)
        .input("assignedBy", sql.BigInt, actorId)
        .input("leaderUserId", sql.BigInt, leaderUserId)
        .input("dueDate", sql.DateTime2, dueDate)
        .input("feedback", sql.NVarChar(sql.MAX), note || null).query(`
          INSERT INTO dbo.DocumentAssignments
          (
            DocumentId,
            AssignedBy,
            AssignedToUserId,
            AssignedToUnitId,
            AssignmentType,
            Status,
            DueDate,
            Feedback
          )
          VALUES
          (
            @documentId,
            @assignedBy,
            @leaderUserId,
            NULL,
            'VIEW',
            'PENDING',
            @dueDate,
            @feedback
          );

          SELECT
            CAST(SCOPE_IDENTITY() AS bigint)
              AS AssignmentId;
        `);

      const assignmentId = assignmentResult.recordset[0]?.AssignmentId;

      // ------------------------------------
      // CẬP NHẬT TRẠNG THÁI CÔNG VĂN
      // ------------------------------------

      await new sql.Request(transaction)
        .input("documentId", sql.BigInt, documentId)
        .input("updatedBy", sql.BigInt, actorId).query(`
          UPDATE dbo.Documents
          SET
            Status = 'IN_PROGRESS',
            UpdatedBy = @updatedBy,
            UpdatedAt = SYSUTCDATETIME()
          WHERE Id = @documentId
        `);

      // ------------------------------------
      // LƯU LỊCH SỬ XỬ LÝ
      // ------------------------------------

      const historyNote = [
        `Chuyển công văn cho lãnh đạo: ${leader.FullName}`,
        note ? `Ý kiến: ${note}` : "",
      ]
        .filter(Boolean)
        .join(". ");

      await new sql.Request(transaction)
        .input("documentId", sql.BigInt, documentId)
        .input("actorId", sql.BigInt, actorId)
        .input("actionCode", sql.VarChar(50), "FORWARD_TO_LEADER")
        .input("oldStatus", sql.VarChar(30), "REGISTERED")
        .input("newStatus", sql.VarChar(30), "IN_PROGRESS")
        .input("note", sql.NVarChar(sql.MAX), historyNote).query(`
          INSERT INTO dbo.DocumentHistory
          (
            DocumentId,
            ActorId,
            ActionCode,
            OldStatus,
            NewStatus,
            Note
          )
          VALUES
          (
            @documentId,
            @actorId,
            @actionCode,
            @oldStatus,
            @newStatus,
            @note
          )
        `);

      // Cả ba thay đổi thành công mới COMMIT.
      await transaction.commit();
      inTransaction = false;

      return res.status(201).json({
        success: true,
        message: "Đã chuyển công văn cho lãnh đạo thành công.",
        assignment: {
          Id: String(assignmentId),
          DocumentId: String(documentId),
          DocumentTitle: document.Title,
          AssignedToUserId: String(leaderUserId),
          AssignedToName: leader.FullName,
          AssignmentType: "VIEW",
          Status: "PENDING",
          DocumentStatus: "IN_PROGRESS",
        },
      });
    } catch (error) {
      if (inTransaction && transaction) {
        try {
          await transaction.rollback();
        } catch (rollbackError) {
          console.error("Rollback workflow:", rollbackError.message);
        }
      }

      return sendError(res, error);
    }
  },
);

module.exports = router;
