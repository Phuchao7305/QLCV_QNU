const express = require("express");
const { getDB, sql } = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();
router.use(requireAuth);

const ALLOWED_URGENCY = ["NORMAL", "URGENT", "VERY_URGENT", "EXPRESS"];

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function hasAnyRole(user, allowedCodes) {
  const roles = user?.roles || user?.Roles || [];
  return (
    Array.isArray(roles) &&
    roles.some((r) => {
      const code =
        typeof r === "string"
          ? r.toUpperCase()
          : String(r?.RoleCode || r?.Code || r?.code || "").toUpperCase();
      return allowedCodes.includes(code);
    })
  );
}

function canViewAllIncoming(user) {
  return hasAnyRole(user, ["ADMIN", "VAN_THU", "LANH_DAO"]);
}

function validDate(value) {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function optionalText(value, maxLength) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string")
    throw new Error("Thông tin văn bản không hợp lệ.");
  const text = value.trim();
  if (text.length > maxLength)
    throw new Error(`Nội dung vượt quá ${maxLength} ký tự.`);
  return text || null;
}

function respondError(res, error) {
  console.error("Incoming documents:", error.message);
  if (
    error.message?.includes("không hợp lệ") ||
    error.message?.includes("vượt quá")
  ) {
    return res.status(400).json({ success: false, message: error.message });
  }
  return res
    .status(500)
    .json({ success: false, message: "Không thể xử lý công văn đến." });
}

// ==========================================
// 1. DANH MỤC LOẠI VĂN BẢN
// GET /api/incoming-documents/types
// ==========================================
router.get("/types", async (req, res) => {
  try {
    const db = await getDB();
    const result = await db.request().query(`
      SELECT Id, Code, Name
      FROM dbo.DocumentTypes
      ORDER BY Id
    `);

    return res.json({
      success: true,
      documentTypes: result.recordset,
    });
  } catch (error) {
    return respondError(res, error);
  }
});

// ==========================================
// 2. DANH SÁCH CÔNG VĂN ĐẾN (PHÂN QUYỀN THEO DỮ LIỆU)
// GET /api/incoming-documents
// ==========================================
router.get("/", async (req, res) => {
  const userId = validId(req.user?.Id);
  if (!userId) {
    return res
      .status(401)
      .json({ success: false, message: "Phiên đăng nhập không hợp lệ." });
  }

  try {
    const db = await getDB();
    const seeAll = canViewAllIncoming(req.user);
    const keyword =
      typeof req.query.search === "string"
        ? req.query.search.trim().slice(0, 100)
        : "";

    const result = await db
      .request()
      .input("userId", sql.BigInt, userId)
      .input("seeAll", sql.Bit, seeAll ? 1 : 0)
      .input("keyword", sql.NVarChar(100), keyword).query(`
        SELECT TOP (200)
          d.Id,
          d.Direction,
          d.DocumentTypeId,
          dt.Name AS DocumentTypeName,
          d.DocumentNumber,
          d.DocumentSymbol,
          d.Title,
          d.Summary,
          d.SenderName,
          d.DocumentDate,
          d.ReceivedDate,
          d.DueDate,
          d.Urgency,
          d.Classification,
          d.Visibility,
          d.Status,
          d.CreatedBy,
          u.FullName AS CreatedByName,
          d.CreatedAt,
          (
            SELECT COUNT(*)
            FROM dbo.DocumentFiles df
            WHERE df.DocumentId = d.Id
          ) AS FileCount
        FROM dbo.Documents d
        INNER JOIN dbo.DocumentTypes dt ON dt.Id = d.DocumentTypeId
        LEFT JOIN dbo.Users u ON u.Id = d.CreatedBy
        WHERE d.Direction = 'INCOMING'
          AND (
            @seeAll = 1
            OR d.CreatedBy = @userId
            OR EXISTS (
              SELECT 1 FROM dbo.DocumentAssignments a
              WHERE a.DocumentId = d.Id AND a.AssignedToUserId = @userId
            )
            OR EXISTS (
              SELECT 1 FROM dbo.DocumentAudienceUsers dau
              WHERE dau.DocumentId = d.Id AND dau.UserId = @userId
            )
            OR EXISTS (
              SELECT 1
              FROM dbo.DocumentAudienceUnits daunit
              INNER JOIN dbo.Users curU ON curU.Id = @userId
              WHERE daunit.DocumentId = d.Id AND daunit.UnitId = curU.PrimaryUnitId
            )
            OR EXISTS (
              SELECT 1
              FROM dbo.DocumentAudienceRoles dar
              INNER JOIN dbo.UserRoles ur ON ur.RoleId = dar.RoleId
              WHERE dar.DocumentId = d.Id AND ur.UserId = @userId
            )
          )
          AND (
            @keyword = N''
            OR d.Title LIKE N'%' + @keyword + N'%'
            OR d.DocumentSymbol LIKE N'%' + @keyword + N'%'
            OR d.SenderName LIKE N'%' + @keyword + N'%'
            OR d.Summary LIKE N'%' + @keyword + N'%'
          )
        ORDER BY d.CreatedAt DESC, d.Id DESC
      `);

    return res.json({
      success: true,
      count: result.recordset.length,
      documents: result.recordset,
    });
  } catch (error) {
    return respondError(res, error);
  }
});

// ==========================================
// 3. XEM CHI TIẾT CÔNG VĂN ĐẾN (KIỂM TRA QUYỀN XEM)
// GET /api/incoming-documents/:id
// ==========================================
router.get("/:id", async (req, res) => {
  const userId = validId(req.user?.Id);
  const documentId = validId(req.params.id);

  if (!userId) {
    return res
      .status(401)
      .json({ success: false, message: "Phiên đăng nhập không hợp lệ." });
  }
  if (!documentId) {
    return res
      .status(400)
      .json({ success: false, message: "Mã công văn không hợp lệ." });
  }

  try {
    const db = await getDB();
    const seeAll = canViewAllIncoming(req.user);

    const documentResult = await db
      .request()
      .input("documentId", sql.BigInt, documentId)
      .input("userId", sql.BigInt, userId)
      .input("seeAll", sql.Bit, seeAll ? 1 : 0).query(`
        SELECT
          d.*,
          dt.Code AS DocumentTypeCode,
          dt.Name AS DocumentTypeName,
          u.FullName AS CreatedByName
        FROM dbo.Documents d
        INNER JOIN dbo.DocumentTypes dt ON dt.Id = d.DocumentTypeId
        LEFT JOIN dbo.Users u ON u.Id = d.CreatedBy
        WHERE d.Id = @documentId
          AND d.Direction = 'INCOMING'
          AND (
            @seeAll = 1
            OR d.CreatedBy = @userId
            OR EXISTS (
              SELECT 1 FROM dbo.DocumentAssignments a
              WHERE a.DocumentId = d.Id AND a.AssignedToUserId = @userId
            )
            OR EXISTS (
              SELECT 1 FROM dbo.DocumentAudienceUsers dau
              WHERE dau.DocumentId = d.Id AND dau.UserId = @userId
            )
            OR EXISTS (
              SELECT 1
              FROM dbo.DocumentAudienceUnits daunit
              INNER JOIN dbo.Users curU ON curU.Id = @userId
              WHERE daunit.DocumentId = d.Id AND daunit.UnitId = curU.PrimaryUnitId
            )
            OR EXISTS (
              SELECT 1
              FROM dbo.DocumentAudienceRoles dar
              INNER JOIN dbo.UserRoles ur ON ur.RoleId = dar.RoleId
              WHERE dar.DocumentId = d.Id AND ur.UserId = @userId
            )
          )
      `);

    if (documentResult.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message:
          "Không tìm thấy công văn đến hoặc bạn chưa được cấp quyền xem.",
      });
    }

    const filesResult = await db
      .request()
      .input("documentId", sql.BigInt, documentId).query(`
        SELECT
          Id,
          DocumentId,
          VersionNo,
          FileKind,
          OriginalName,
          MimeType,
          SizeBytes,
          UploadedAt
        FROM dbo.DocumentFiles
        WHERE DocumentId = @documentId
        ORDER BY VersionNo DESC, Id DESC
      `);

    return res.json({
      success: true,
      document: documentResult.recordset[0],
      files: filesResult.recordset,
    });
  } catch (error) {
    return respondError(res, error);
  }
});

// ==========================================
// 4. TIẾP NHẬN CÔNG VĂN MỚI (CHỈ ADMIN / VĂN THƯ)
// POST /api/incoming-documents
// ==========================================
router.post("/", requireRole("ADMIN", "VAN_THU"), async (req, res) => {
  try {
    const {
      documentTypeId,
      documentNumber,
      documentSymbol,
      title,
      summary,
      senderName,
      documentDate,
      receivedDate,
      dueDate,
      urgency,
    } = req.body || {};

    const typeId = validId(documentTypeId);
    const createdBy = validId(req.user?.Id);

    if (!createdBy) {
      return res
        .status(401)
        .json({ success: false, message: "Phiên đăng nhập không hợp lệ." });
    }

    const cleanTitle = typeof title === "string" ? title.trim() : "";

    if (!typeId || !cleanTitle || cleanTitle.length > 500) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng chọn loại văn bản và nhập tiêu đề hợp lệ.",
      });
    }

    const cleanNumber =
      documentNumber === "" ||
      documentNumber === undefined ||
      documentNumber === null
        ? null
        : Number(documentNumber);

    if (
      cleanNumber !== null &&
      (!Number.isSafeInteger(cleanNumber) ||
        cleanNumber <= 0 ||
        cleanNumber > 2147483647)
    ) {
      return res.status(400).json({
        success: false,
        message: "Số công văn phải là số nguyên dương.",
      });
    }

    const cleanSymbol = optionalText(documentSymbol, 100);
    const cleanSummary = optionalText(summary, 10000);
    const cleanSender = optionalText(senderName, 250);

    if (
      !validDate(documentDate) ||
      !validDate(receivedDate) ||
      !validDate(dueDate)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Ngày tháng không hợp lệ." });
    }

    const cleanUrgency = urgency || "NORMAL";
    if (!ALLOWED_URGENCY.includes(cleanUrgency)) {
      return res
        .status(400)
        .json({ success: false, message: "Độ khẩn không hợp lệ." });
    }

    const db = await getDB();

    const typeResult = await db.request().input("typeId", sql.Int, typeId)
      .query(`
      SELECT Id FROM dbo.DocumentTypes WHERE Id = @typeId
    `);

    if (typeResult.recordset.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "Loại văn bản không tồn tại." });
    }

    const created = await db
      .request()
      .input("typeId", sql.Int, typeId)
      .input("documentNumber", sql.Int, cleanNumber)
      .input("documentSymbol", sql.NVarChar(100), cleanSymbol)
      .input("title", sql.NVarChar(500), cleanTitle)
      .input("summary", sql.NVarChar(sql.MAX), cleanSummary)
      .input("senderName", sql.NVarChar(250), cleanSender)
      .input("documentDate", sql.Date, documentDate || null)
      .input("receivedDate", sql.Date, receivedDate || null)
      .input("dueDate", sql.Date, dueDate || null)
      .input("urgency", sql.VarChar(20), cleanUrgency)
      .input("createdBy", sql.BigInt, createdBy).query(`
        INSERT INTO dbo.Documents
        (
          Direction,
          DocumentTypeId,
          DocumentNumber,
          DocumentSymbol,
          Title,
          Summary,
          SenderName,
          DocumentDate,
          ReceivedDate,
          DueDate,
          Urgency,
          Classification,
          Visibility,
          Status,
          CreatedBy
        )
        OUTPUT INSERTED.Id
        VALUES
        (
          'INCOMING',
          @typeId,
          @documentNumber,
          @documentSymbol,
          @title,
          @summary,
          @senderName,
          @documentDate,
          @receivedDate,
          @dueDate,
          @urgency,
          'INTERNAL',
          'CUSTOM',
          'REGISTERED',
          @createdBy
        )
      `);

    const documentId = created.recordset[0].Id;

    return res.status(201).json({
      success: true,
      message: "Đã tiếp nhận công văn thành công.",
      documentId: String(documentId),
      status: "REGISTERED",
    });
  } catch (error) {
    return respondError(res, error);
  }
});

module.exports = router;
