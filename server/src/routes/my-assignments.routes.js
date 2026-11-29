const express = require("express");
const path = require("node:path");
const fs = require("node:fs/promises");
const crypto = require("node:crypto");

const { getDB, sql } = require("../config/database");
const { requireAuth } = require("../middleware/auth.middleware");

const router = express.Router();

router.use(requireAuth);

const STORAGE_DIR = path.resolve(__dirname, "../../storage/documents");

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function serverError(res, error) {
  console.error("[My Assignments]", error);
  return res.status(500).json({
    success: false,
    message: "Không thể xử lý công văn được giao.",
  });
}

function unauthorized(res) {
  return res.status(401).json({
    success: false,
    message: "Phiên đăng nhập không hợp lệ.",
  });
}

// ==========================================
// 1. DANH SÁCH NGƯỜI NHẬN PHÂN CÔNG
// GET /api/my-assignments/meta/assignees
// ==========================================
router.get("/meta/assignees", async (req, res) => {
  const userId = validId(req.user?.Id);
  if (!userId) return unauthorized(res);

  try {
    const db = await getDB();
    const usersResult = await db.request().query(`
      SELECT DISTINCT
        u.Id,
        u.FullName,
        u.Username,
        ou.Name AS UnitName,
        r.Code AS RoleCode,
        r.Name AS RoleName
      FROM dbo.Users u
      LEFT JOIN dbo.OrgUnits ou ON ou.Id = u.PrimaryUnitId
      LEFT JOIN dbo.UserRoles ur ON ur.UserId = u.Id
      LEFT JOIN dbo.Roles r ON r.Id = ur.RoleId
      WHERE u.Status = 'ACTIVE'
      ORDER BY u.FullName ASC
    `);

    return res.json({
      success: true,
      users: usersResult.recordset,
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// ==========================================
// 2. DANH SÁCH CÔNG VĂN CỦA TÔI
// GET /api/my-assignments
// ==========================================
router.get("/", async (req, res) => {
  const userId = validId(req.user?.Id);
  if (!userId) return unauthorized(res);

  try {
    const db = await getDB();
    const result = await db.request().input("userId", sql.BigInt, userId)
      .query(`
      SELECT
        a.Id AS AssignmentId,
        a.DocumentId,
        a.AssignedBy,
        u.FullName AS AssignedByName,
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
        dt.Name AS DocumentTypeName,
        (
          SELECT COUNT(*)
          FROM dbo.DocumentFiles f
          WHERE f.DocumentId = d.Id
        ) AS FileCount
      FROM dbo.DocumentAssignments a
      INNER JOIN dbo.Documents d ON d.Id = a.DocumentId
      LEFT JOIN dbo.Users u ON u.Id = a.AssignedBy
      LEFT JOIN dbo.DocumentTypes dt ON dt.Id = d.DocumentTypeId
      WHERE
        a.AssignedToUserId = @userId
        AND d.Direction = 'INCOMING'
      ORDER BY a.AssignedAt DESC, a.Id DESC
    `);

    return res.json({
      success: true,
      count: result.recordset.length,
      assignments: result.recordset,
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// ==========================================
// 3. XEM CHI TIẾT PHÂN CÔNG
// GET /api/my-assignments/:assignmentId
// ==========================================
router.get("/:assignmentId", async (req, res) => {
  const userId = validId(req.user?.Id);
  const assignmentId = validId(req.params.assignmentId);

  if (!userId) return unauthorized(res);
  if (!assignmentId) {
    return res.status(400).json({
      success: false,
      message: "Mã phân công không hợp lệ.",
    });
  }

  try {
    const db = await getDB();
    const result = await db
      .request()
      .input("userId", sql.BigInt, userId)
      .input("assignmentId", sql.BigInt, assignmentId).query(`
        SELECT
          a.Id AS AssignmentId,
          a.DocumentId,
          a.AssignedBy,
          sender.FullName AS AssignedByName,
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
          d.DueDate AS DocumentDueDate,
          d.CreatedAt,
          dt.Name AS DocumentTypeName
        FROM dbo.DocumentAssignments a
        INNER JOIN dbo.Documents d ON d.Id = a.DocumentId
        LEFT JOIN dbo.Users sender ON sender.Id = a.AssignedBy
        LEFT JOIN dbo.DocumentTypes dt ON dt.Id = d.DocumentTypeId
        WHERE
          a.Id = @assignmentId
          AND a.AssignedToUserId = @userId
          AND d.Direction = 'INCOMING'
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy công văn được giao cho bạn.",
      });
    }

    const assignment = result.recordset[0];

    const filesResult = await db
      .request()
      .input("documentId", sql.BigInt, assignment.DocumentId).query(`
        SELECT
          Id,
          DocumentId,
          OriginalName,
          MimeType,
          SizeBytes,
          VersionNo,
          UploadedAt
        FROM dbo.DocumentFiles
        WHERE DocumentId = @documentId
        ORDER BY UploadedAt DESC, Id DESC
      `);

    return res.json({
      success: true,
      assignment,
      files: filesResult.recordset,
    });
  } catch (error) {
    return serverError(res, error);
  }
});

// ==========================================
// 4. XEM / TẢI FILE ĐƯỢC PHÂN CÔNG
// GET /api/my-assignments/files/:fileId/content
// ==========================================
router.get("/files/:fileId/content", async (req, res) => {
  const userId = validId(req.user?.Id);
  const fileId = validId(req.params.fileId);

  if (!userId) return unauthorized(res);
  if (!fileId) {
    return res.status(400).json({
      success: false,
      message: "Mã tài liệu không hợp lệ.",
    });
  }

  try {
    const db = await getDB();
    const result = await db
      .request()
      .input("userId", sql.BigInt, userId)
      .input("fileId", sql.BigInt, fileId).query(`
        SELECT
          f.Id,
          f.OriginalName,
          f.StorageKey,
          f.MimeType,
          f.Sha256
        FROM dbo.DocumentFiles f
        INNER JOIN dbo.Documents d ON d.Id = f.DocumentId
        WHERE
          f.Id = @fileId
          AND d.Direction = 'INCOMING'
          AND EXISTS (
            SELECT 1
            FROM dbo.DocumentAssignments a
            WHERE
              a.DocumentId = f.DocumentId
              AND a.AssignedToUserId = @userId
          )
      `);

    if (result.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy tài liệu hoặc bạn không có quyền xem.",
      });
    }

    const file = result.recordset[0];

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|doc|docx)$/i.test(
        file.StorageKey || "",
      )
    ) {
      return res.status(400).json({
        success: false,
        message: "Đường dẫn tài liệu không hợp lệ.",
      });
    }

    const filePath = path.join(STORAGE_DIR, file.StorageKey);
    let buffer;

    try {
      buffer = await fs.readFile(filePath);
    } catch (readError) {
      if (readError.code === "ENOENT") {
        return res.status(404).json({
          success: false,
          message: "File không còn trên máy chủ.",
        });
      }
      throw readError;
    }

    if (file.Sha256) {
      const checksum = crypto.createHash("sha256").update(buffer).digest("hex");
      if (checksum !== file.Sha256) {
        return res.status(409).json({
          success: false,
          message: "Tài liệu không vượt qua kiểm tra toàn vẹn.",
        });
      }
    }

    const allowedMime = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];

    if (!allowedMime.includes(file.MimeType)) {
      return res.status(415).json({
        success: false,
        message: "Định dạng tài liệu không được hỗ trợ.",
      });
    }

    const isPdf = file.MimeType === "application/pdf";
    const download = req.query.download === "1" || !isPdf;
    const disposition = download ? "attachment" : "inline";
    const originalName = String(file.OriginalName || "document");
    const safeName = originalName
      .replace(/[\r\n"\\]/g, "_")
      .replace(/[^\x20-\x7E]/g, "_");

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Content-Type", file.MimeType);
    res.setHeader(
      "Content-Disposition",
      `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(originalName)}`,
    );

    return res.send(buffer);
  } catch (error) {
    return serverError(res, error);
  }
});

// ==========================================
// 5. PHÂN CÔNG CÔNG VĂN CHO CÁN BỘ / NHÂN VIÊN
// POST /api/my-assignments/:assignmentId/delegate
// ==========================================
router.post("/:assignmentId/delegate", async (req, res) => {
  const actorId = validId(req.user?.Id);
  const assignmentId = validId(req.params.assignmentId);
  const assigneeUserId = validId(req.body?.assigneeUserId);
  const assignmentType = ["HANDLE", "COORDINATE", "VIEW"].includes(
    req.body?.assignmentType,
  )
    ? req.body.assignmentType
    : "HANDLE";
  const dueDate = req.body?.dueDate
    ? String(req.body.dueDate).slice(0, 10)
    : null;
  const feedback = String(req.body?.feedback || "").trim() || null;

  if (!actorId) return unauthorized(res);
  if (!assignmentId || !assigneeUserId) {
    return res.status(400).json({
      success: false,
      message: "Vui lòng chọn cán bộ/nhân viên nhận phân công.",
    });
  }

  let transaction;
  try {
    const db = await getDB();
    transaction = new sql.Transaction(db);
    await transaction.begin();

    const currentRes = await new sql.Request(transaction)
      .input("assignmentId", sql.BigInt, assignmentId)
      .input("actorId", sql.BigInt, actorId).query(`
        SELECT a.Id, a.DocumentId, d.Title, d.Status AS DocumentStatus
        FROM dbo.DocumentAssignments a
        INNER JOIN dbo.Documents d ON d.Id = a.DocumentId
        WHERE a.Id = @assignmentId AND a.AssignedToUserId = @actorId
      `);

    if (currentRes.recordset.length === 0) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy phân công hợp lệ của bạn.",
      });
    }

    const current = currentRes.recordset[0];

    const targetRes = await new sql.Request(transaction).input(
      "assigneeUserId",
      sql.BigInt,
      assigneeUserId,
    ).query(`
        SELECT Id, FullName, PrimaryUnitId
        FROM dbo.Users
        WHERE Id = @assigneeUserId AND Status = 'ACTIVE'
      `);

    if (targetRes.recordset.length === 0) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: "Người nhận không tồn tại hoặc chưa kích hoạt.",
      });
    }

    const targetUser = targetRes.recordset[0];

    await new sql.Request(transaction)
      .input("documentId", sql.BigInt, current.DocumentId)
      .input("assignedBy", sql.BigInt, actorId)
      .input("assignedToUserId", sql.BigInt, assigneeUserId)
      .input("assignedToUnitId", sql.Int, targetUser.PrimaryUnitId || null)
      .input("assignmentType", sql.VarChar(30), assignmentType)
      .input("dueDate", sql.DateTime2, dueDate ? new Date(dueDate) : null)
      .input("feedback", sql.NVarChar(sql.MAX), feedback).query(`
        INSERT INTO dbo.DocumentAssignments
          (DocumentId, AssignedBy, AssignedToUserId, AssignedToUnitId, AssignmentType, Status, DueDate, Feedback)
        VALUES
          (@documentId, @assignedBy, @assignedToUserId, @assignedToUnitId, @assignmentType, 'PENDING', @dueDate, @feedback)
      `);

    await new sql.Request(transaction).input(
      "assignmentId",
      sql.BigInt,
      assignmentId,
    ).query(`
        UPDATE dbo.DocumentAssignments
        SET Status = CASE WHEN Status = 'PENDING' THEN 'IN_PROGRESS' ELSE Status END
        WHERE Id = @assignmentId
      `);

    await new sql.Request(transaction)
      .input("documentId", sql.BigInt, current.DocumentId)
      .input("actorId", sql.BigInt, actorId)
      .input(
        "oldStatus",
        sql.VarChar(30),
        current.DocumentStatus || "IN_PROGRESS",
      )
      .input(
        "note",
        sql.NVarChar(sql.MAX),
        `Phân công xử lý cho: ${targetUser.FullName}${feedback ? `. Chỉ đạo: ${feedback}` : ""}`,
      ).query(`
        INSERT INTO dbo.DocumentHistory (DocumentId, ActorId, ActionCode, OldStatus, NewStatus, Note)
        VALUES (@documentId, @actorId, 'ASSIGN_HANDLER', @oldStatus, 'IN_PROGRESS', @note)
      `);

    await new sql.Request(transaction)
      .input("recipientUserId", sql.BigInt, assigneeUserId)
      .input("title", sql.NVarChar(255), "Bạn được giao xử lý công văn mới")
      .input(
        "message",
        sql.NVarChar(sql.MAX),
        `Công văn "${current.Title}" đã được phân công cho bạn.`,
      )
      .input("relatedId", sql.BigInt, current.DocumentId).query(`
        INSERT INTO dbo.Notifications (RecipientUserId, Title, Message, EventType, RelatedType, RelatedId, Urgency, IsRead)
        VALUES (@recipientUserId, @title, @message, 'DOCUMENT_ASSIGNED', 'DOCUMENT', @relatedId, 'NORMAL', 0)
      `);

    await transaction.commit();
    return res.status(201).json({
      success: true,
      message: `Đã phân công công văn cho ${targetUser.FullName}.`,
    });
  } catch (error) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch {}
    }
    return serverError(res, error);
  }
});

// ==========================================
// 6. CẬP NHẬT TRẠNG THÁI XỬ LÝ CÔNG VĂN
// PATCH /api/my-assignments/:assignmentId/status
// ==========================================
router.patch("/:assignmentId/status", async (req, res) => {
  const actorId = validId(req.user?.Id);
  const assignmentId = validId(req.params.assignmentId);
  const nextStatus = req.body?.status;
  const feedback = String(req.body?.feedback || "").trim();

  if (!actorId) return unauthorized(res);
  if (!assignmentId || !["IN_PROGRESS", "COMPLETED"].includes(nextStatus)) {
    return res.status(400).json({
      success: false,
      message: "Trạng thái cập nhật không hợp lệ.",
    });
  }

  let transaction;
  try {
    const db = await getDB();
    transaction = new sql.Transaction(db);
    await transaction.begin();

    const checkRes = await new sql.Request(transaction)
      .input("assignmentId", sql.BigInt, assignmentId)
      .input("actorId", sql.BigInt, actorId).query(`
        SELECT Id, DocumentId, Status
        FROM dbo.DocumentAssignments
        WHERE Id = @assignmentId AND AssignedToUserId = @actorId
      `);

    if (checkRes.recordset.length === 0) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy công văn được giao.",
      });
    }

    const item = checkRes.recordset[0];

    await new sql.Request(transaction)
      .input("assignmentId", sql.BigInt, assignmentId)
      .input("status", sql.VarChar(30), nextStatus)
      .input("feedback", sql.NVarChar(sql.MAX), feedback || null).query(`
        UPDATE dbo.DocumentAssignments
        SET
          Status = @status,
          Feedback = COALESCE(@feedback, Feedback),
          CompletedAt = CASE WHEN @status = 'COMPLETED' THEN SYSUTCDATETIME() ELSE CompletedAt END
        WHERE Id = @assignmentId
      `);

    if (nextStatus === "COMPLETED") {
      await new sql.Request(transaction)
        .input("documentId", sql.BigInt, item.DocumentId)
        .input("actorId", sql.BigInt, actorId).query(`
          UPDATE dbo.Documents
          SET Status = 'COMPLETED', UpdatedBy = @actorId, UpdatedAt = SYSUTCDATETIME()
          WHERE Id = @documentId
        `);
    }

    await new sql.Request(transaction)
      .input("documentId", sql.BigInt, item.DocumentId)
      .input("actorId", sql.BigInt, actorId)
      .input("oldStatus", sql.VarChar(30), item.Status)
      .input("newStatus", sql.VarChar(30), nextStatus)
      .input(
        "note",
        sql.NVarChar(sql.MAX),
        `Cập nhật tiến độ xử lý sang ${nextStatus}${feedback ? `: ${feedback}` : ""}`,
      ).query(`
        INSERT INTO dbo.DocumentHistory (DocumentId, ActorId, ActionCode, OldStatus, NewStatus, Note)
        VALUES (@documentId, @actorId, 'UPDATE_ASSIGNMENT_STATUS', @oldStatus, @newStatus, @note)
      `);

    await transaction.commit();
    return res.json({
      success: true,
      message:
        nextStatus === "COMPLETED"
          ? "Đã hoàn thành xử lý công văn."
          : "Đã tiếp nhận xử lý công văn.",
    });
  } catch (error) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch {}
    }
    return serverError(res, error);
  }
});

module.exports = router;
