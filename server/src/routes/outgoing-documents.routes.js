const express = require("express");
const path = require("node:path");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const crypto = require("node:crypto");
const multer = require("multer");

const { getDB, sql } = require("../config/database");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");

const router = express.Router();
router.use(requireAuth);

const STORAGE_DIR = path.resolve(__dirname, "../../storage/documents");
fs.mkdirSync(STORAGE_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function canViewAllOutgoing(user) {
  const roles = user?.roles || user?.Roles || [];
  return (
    Array.isArray(roles) &&
    roles.some((r) => {
      const code =
        typeof r === "string"
          ? r.toUpperCase()
          : String(r?.RoleCode || r?.Code || r?.code || "").toUpperCase();
      return ["ADMIN", "VAN_THU", "LANH_DAO"].includes(code);
    })
  );
}

// ==========================================
// 1. DỮ LIỆU DANH MỤC CÔNG VĂN ĐI
// GET /api/outgoing-documents/meta
// ==========================================
router.get("/meta", async (req, res) => {
  try {
    const db = await getDB();
    const [typesRes, unitsRes] = await Promise.all([
      db
        .request()
        .query(
          `SELECT Id, Code, Name FROM dbo.DocumentTypes ORDER BY Name ASC`,
        ),
      db
        .request()
        .query(
          `SELECT Id, Code, Name FROM dbo.OrgUnits WHERE IsActive = 1 ORDER BY Name ASC`,
        ),
    ]);

    return res.json({
      success: true,
      documentTypes: typesRes.recordset,
      units: unitsRes.recordset,
    });
  } catch (error) {
    console.error("[Outgoing Meta]", error);
    return res
      .status(500)
      .json({ success: false, message: "Không tải được danh mục." });
  }
});

// ==========================================
// 2. DANH SÁCH CÔNG VĂN ĐI (PHÂN QUYỀN THEO DỮ LIỆU)
// GET /api/outgoing-documents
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
    const seeAll = canViewAllOutgoing(req.user);

    const result = await db
      .request()
      .input("userId", sql.BigInt, userId)
      .input("seeAll", sql.Bit, seeAll ? 1 : 0).query(`
        SELECT
          d.Id,
          d.DocumentNumber,
          d.DocumentSymbol,
          d.Title,
          d.Summary,
          d.DocumentDate,
          d.Urgency,
          d.Status,
          d.CreatedAt,
          dt.Name AS DocumentTypeName,
          ou.Name AS IssuingUnitName,
          u.FullName AS CreatorName,
          (
            SELECT TOP 1 er.RecipientName
            FROM dbo.ExternalRecipients er
            WHERE er.DocumentId = d.Id
            ORDER BY er.Id ASC
          ) AS RecipientName,
          (
            SELECT COUNT(*)
            FROM dbo.DocumentFiles f
            WHERE f.DocumentId = d.Id
          ) AS FileCount
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentTypes dt ON dt.Id = d.DocumentTypeId
        LEFT JOIN dbo.OrgUnits ou ON ou.Id = d.IssuingUnitId
        LEFT JOIN dbo.Users u ON u.Id = d.CreatedBy
        WHERE d.Direction = 'OUTGOING'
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
        ORDER BY COALESCE(d.DocumentDate, CAST(d.CreatedAt AS date)) DESC, d.Id DESC
      `);

    return res.json({
      success: true,
      documents: result.recordset,
    });
  } catch (error) {
    console.error("[Outgoing List]", error);
    return res
      .status(500)
      .json({
        success: false,
        message: "Không thể tải danh sách công văn đi.",
      });
  }
});

// ==========================================
// 3. TẠO CÔNG VĂN ĐI MỚI (ADMIN / VĂN THƯ / LÃNH ĐẠO)
// POST /api/outgoing-documents
// ==========================================
router.post(
  "/",
  requireRole("ADMIN", "VAN_THU", "LANH_DAO"),
  upload.single("file"),
  async (req, res) => {
    const actorId = validId(req.user?.Id);
    if (!actorId) {
      return res
        .status(401)
        .json({ success: false, message: "Phiên đăng nhập không hợp lệ." });
    }

    const title = String(req.body?.title || "").trim();
    const documentSymbol =
      String(req.body?.documentSymbol || "").trim() || null;
    const summary = String(req.body?.summary || "").trim() || null;
    const recipientName = String(req.body?.recipientName || "").trim();
    const recipientEmail =
      String(req.body?.recipientEmail || "").trim() || null;
    const documentTypeId = validId(req.body?.documentTypeId);
    const issuingUnitId = validId(req.body?.issuingUnitId);
    const documentDate = req.body?.documentDate
      ? String(req.body.documentDate).slice(0, 10)
      : null;
    const urgency = ["NORMAL", "URGENT", "VERY_URGENT", "EXPRESS"].includes(
      req.body?.urgency,
    )
      ? req.body.urgency
      : "NORMAL";

    if (!title || !recipientName) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập tiêu đề công văn và nơi nhận.",
      });
    }

    let savedFilePath = null;
    let transaction;

    try {
      const db = await getDB();
      transaction = new sql.Transaction(db);
      await transaction.begin();

      const numRes = await new sql.Request(transaction).query(`
        SELECT ISNULL(MAX(DocumentNumber), 0) + 1 AS NextNumber
        FROM dbo.Documents
        WHERE Direction = 'OUTGOING'
      `);
      const nextNumber = numRes.recordset[0]?.NextNumber || 1;

      const docRes = await new sql.Request(transaction)
        .input("documentTypeId", sql.Int, documentTypeId)
        .input("documentNumber", sql.Int, nextNumber)
        .input(
          "documentSymbol",
          sql.NVarChar(100),
          documentSymbol || `${nextNumber}/CV-QNU`,
        )
        .input("title", sql.NVarChar(500), title)
        .input("summary", sql.NVarChar(sql.MAX), summary)
        .input("issuingUnitId", sql.Int, issuingUnitId)
        .input(
          "documentDate",
          sql.Date,
          documentDate || new Date().toISOString().slice(0, 10),
        )
        .input("urgency", sql.VarChar(30), urgency)
        .input("createdBy", sql.BigInt, actorId).query(`
          INSERT INTO dbo.Documents
            (Direction, DocumentTypeId, DocumentNumber, DocumentSymbol, Title, Summary, IssuingUnitId, DocumentDate, Urgency, Status, CreatedBy, UpdatedBy)
          VALUES
            ('OUTGOING', @documentTypeId, @documentNumber, @documentSymbol, @title, @summary, @issuingUnitId, @documentDate, @urgency, 'ISSUED', @createdBy, @createdBy);
          SELECT CAST(SCOPE_IDENTITY() AS bigint) AS Id;
        `);

      const documentId = docRes.recordset[0]?.Id;

      await new sql.Request(transaction)
        .input("documentId", sql.BigInt, documentId)
        .input("recipientName", sql.NVarChar(255), recipientName)
        .input("recipientEmail", sql.VarChar(255), recipientEmail).query(`
          INSERT INTO dbo.ExternalRecipients (DocumentId, RecipientName, RecipientEmail, DeliveryStatus, DeliveredAt)
          VALUES (@documentId, @recipientName, @recipientEmail, 'SENT', SYSUTCDATETIME())
        `);

      if (req.file) {
        const ext = path.extname(req.file.originalname || "").toLowerCase();
        if (![".pdf", ".doc", ".docx"].includes(ext)) {
          await transaction.rollback();
          return res.status(400).json({
            success: false,
            message: "Chỉ chấp nhận tệp PDF, DOC hoặc DOCX.",
          });
        }

        const storageKey = `${crypto.randomUUID()}${ext}`;
        const sha256 = crypto
          .createHash("sha256")
          .update(req.file.buffer)
          .digest("hex");
        savedFilePath = path.join(STORAGE_DIR, storageKey);
        await fsp.writeFile(savedFilePath, req.file.buffer);

        await new sql.Request(transaction)
          .input("documentId", sql.BigInt, documentId)
          .input("originalName", sql.NVarChar(255), req.file.originalname)
          .input("storageKey", sql.VarChar(255), storageKey)
          .input("mimeType", sql.VarChar(120), req.file.mimetype)
          .input("sizeBytes", sql.BigInt, req.file.size)
          .input("sha256", sql.VarChar(64), sha256)
          .input("uploadedBy", sql.BigInt, actorId).query(`
            INSERT INTO dbo.DocumentFiles
              (DocumentId, VersionNo, FileKind, OriginalName, StorageKey, MimeType, SizeBytes, Sha256, UploadedBy)
            VALUES
              (@documentId, 1, 'MAIN', @originalName, @storageKey, @mimeType, @sizeBytes, @sha256, @uploadedBy)
          `);
      }

      await new sql.Request(transaction)
        .input("documentId", sql.BigInt, documentId)
        .input("actorId", sql.BigInt, actorId)
        .input(
          "note",
          sql.NVarChar(sql.MAX),
          `Phát hành công văn đi gửi tới: ${recipientName}`,
        ).query(`
          INSERT INTO dbo.DocumentHistory (DocumentId, ActorId, ActionCode, OldStatus, NewStatus, Note)
          VALUES (@documentId, @actorId, 'ISSUE_OUTGOING', 'DRAFT', 'ISSUED', @note)
        `);

      await transaction.commit();

      return res.status(201).json({
        success: true,
        message: "Đã phát hành công văn đi thành công.",
        documentId: String(documentId),
      });
    } catch (error) {
      if (transaction) {
        try {
          await transaction.rollback();
        } catch {}
      }
      if (savedFilePath) {
        try {
          await fsp.unlink(savedFilePath);
        } catch {}
      }
      console.error("[Create Outgoing]", error);
      return res
        .status(500)
        .json({ success: false, message: "Không thể tạo công văn đi." });
    }
  },
);

// ==========================================
// 4. CHI TIẾT CÔNG VĂN ĐI
// GET /api/outgoing-documents/:id
// ==========================================
router.get("/:id", async (req, res) => {
  const userId = validId(req.user?.Id);
  const id = validId(req.params.id);

  if (!userId)
    return res
      .status(401)
      .json({ success: false, message: "Phiên đăng nhập không hợp lệ." });
  if (!id)
    return res
      .status(400)
      .json({ success: false, message: "Mã công văn không hợp lệ." });

  try {
    const db = await getDB();
    const seeAll = canViewAllOutgoing(req.user);

    const docRes = await db
      .request()
      .input("id", sql.BigInt, id)
      .input("userId", sql.BigInt, userId)
      .input("seeAll", sql.Bit, seeAll ? 1 : 0).query(`
        SELECT
          d.*,
          dt.Name AS DocumentTypeName,
          ou.Name AS IssuingUnitName,
          u.FullName AS CreatorName
        FROM dbo.Documents d
        LEFT JOIN dbo.DocumentTypes dt ON dt.Id = d.DocumentTypeId
        LEFT JOIN dbo.OrgUnits ou ON ou.Id = d.IssuingUnitId
        LEFT JOIN dbo.Users u ON u.Id = d.CreatedBy
        WHERE d.Id = @id
          AND d.Direction = 'OUTGOING'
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

    if (docRes.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy công văn đi hoặc bạn chưa được cấp quyền xem.",
      });
    }

    const [filesRes, recipientsRes] = await Promise.all([
      db.request().input("id", sql.BigInt, id).query(`
        SELECT Id, DocumentId, OriginalName, MimeType, SizeBytes, UploadedAt
        FROM dbo.DocumentFiles
        WHERE DocumentId = @id
        ORDER BY Id DESC
      `),
      db.request().input("id", sql.BigInt, id).query(`
        SELECT Id, RecipientName, RecipientEmail, DeliveryStatus, DeliveredAt
        FROM dbo.ExternalRecipients
        WHERE DocumentId = @id
      `),
    ]);

    return res.json({
      success: true,
      document: docRes.recordset[0],
      files: filesRes.recordset,
      recipients: recipientsRes.recordset,
    });
  } catch (error) {
    console.error("[Outgoing Detail]", error);
    return res
      .status(500)
      .json({
        success: false,
        message: "Không tải được chi tiết công văn đi.",
      });
  }
});

// ==========================================
// 5. XEM / TẢI FILE CÔNG VĂN ĐI
// GET /api/outgoing-documents/files/:fileId/content
// ==========================================
router.get("/files/:fileId/content", async (req, res) => {
  const userId = validId(req.user?.Id);
  const fileId = validId(req.params.fileId);

  if (!userId)
    return res
      .status(401)
      .json({ success: false, message: "Phiên đăng nhập không hợp lệ." });
  if (!fileId)
    return res
      .status(400)
      .json({ success: false, message: "Mã tệp không hợp lệ." });

  try {
    const db = await getDB();
    const seeAll = canViewAllOutgoing(req.user);

    const result = await db
      .request()
      .input("fileId", sql.BigInt, fileId)
      .input("userId", sql.BigInt, userId)
      .input("seeAll", sql.Bit, seeAll ? 1 : 0).query(`
        SELECT f.Id, f.OriginalName, f.StorageKey, f.MimeType
        FROM dbo.DocumentFiles f
        INNER JOIN dbo.Documents d ON d.Id = f.DocumentId
        WHERE f.Id = @fileId
          AND d.Direction = 'OUTGOING'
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

    if (result.recordset.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy tệp công văn đi hoặc bạn không có quyền xem.",
      });
    }

    const file = result.recordset[0];
    const filePath = path.join(STORAGE_DIR, file.StorageKey);
    const buffer = await fsp.readFile(filePath);

    const isPdf = file.MimeType === "application/pdf";
    const download = req.query.download === "1" || !isPdf;
    res.setHeader("Content-Type", file.MimeType);
    res.setHeader(
      "Content-Disposition",
      `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.OriginalName || "document")}`,
    );
    return res.send(buffer);
  } catch (error) {
    console.error("[Outgoing File]", error);
    return res
      .status(404)
      .json({ success: false, message: "File không tồn tại trên máy chủ." });
  }
});

module.exports = router;
