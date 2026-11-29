
USE master;
GO

IF DB_ID(N'QNU_DocFlow_2026') IS NULL
    EXEC(N'CREATE DATABASE [QNU_DocFlow_2026]');
GO

USE QNU_DocFlow_2026;
GO

-- 1. ĐƠN VỊ TỔ CHỨC
IF OBJECT_ID('dbo.OrgUnits', 'U') IS NULL
CREATE TABLE dbo.OrgUnits (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    ParentId INT NULL REFERENCES dbo.OrgUnits(Id),
    Code VARCHAR(40) NOT NULL UNIQUE,
    Name NVARCHAR(200) NOT NULL,
    UnitType VARCHAR(30) NOT NULL,
    IsActive BIT NOT NULL DEFAULT 1,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 2. VAI TRÒ
IF OBJECT_ID('dbo.Roles', 'U') IS NULL
CREATE TABLE dbo.Roles (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    Code VARCHAR(40) NOT NULL UNIQUE,
    Name NVARCHAR(150) NOT NULL,
    Description NVARCHAR(500) NULL
);
GO

-- 3. QUYỀN HẠN
IF OBJECT_ID('dbo.Permissions', 'U') IS NULL
CREATE TABLE dbo.Permissions (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    Code VARCHAR(100) NOT NULL UNIQUE,
    Description NVARCHAR(250) NOT NULL
);
GO

-- 4. PHÂN QUYỀN CHO VAI TRÒ
IF OBJECT_ID('dbo.RolePermissions', 'U') IS NULL
CREATE TABLE dbo.RolePermissions (
    RoleId INT NOT NULL REFERENCES dbo.Roles(Id),
    PermissionId INT NOT NULL REFERENCES dbo.Permissions(Id),
    PRIMARY KEY (RoleId, PermissionId)
);
GO

-- 5. TÀI KHOẢN
IF OBJECT_ID('dbo.Users', 'U') IS NULL
CREATE TABLE dbo.Users (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    FullName NVARCHAR(150) NOT NULL,
    InstitutionalEmail VARCHAR(254) NOT NULL UNIQUE,
    PersonalEmail VARCHAR(254) NOT NULL,
    Phone VARCHAR(20) NOT NULL,
    PasswordHash VARCHAR(255) NOT NULL,
    PrimaryUnitId INT NULL REFERENCES dbo.OrgUnits(Id),
    RequestedRoleCode VARCHAR(40) NULL,
    Status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (Status IN (
            'PENDING','ACTIVE','REJECTED','SUSPENDED'
        )),
    InstitutionalEmailVerified BIT NOT NULL DEFAULT 0,
    PersonalEmailVerified BIT NOT NULL DEFAULT 0,
    ApprovedBy BIGINT NULL REFERENCES dbo.Users(Id),
    ApprovedAt DATETIME2 NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2 NULL
);
GO

-- 6. THÀNH VIÊN ĐƠN VỊ
IF OBJECT_ID('dbo.UserUnits', 'U') IS NULL
CREATE TABLE dbo.UserUnits (
    UserId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    UnitId INT NOT NULL REFERENCES dbo.OrgUnits(Id),
    PRIMARY KEY (UserId, UnitId)
);
GO

-- 7. VAI TRÒ CỦA NGƯỜI DÙNG
IF OBJECT_ID('dbo.UserRoles', 'U') IS NULL
CREATE TABLE dbo.UserRoles (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    RoleId INT NOT NULL REFERENCES dbo.Roles(Id),
    UnitId INT NULL REFERENCES dbo.OrgUnits(Id),
    AssignedBy BIGINT NULL REFERENCES dbo.Users(Id),
    AssignedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 8. GIẤY TỜ XÁC MINH NỘI BỘ
IF OBJECT_ID('dbo.VerificationFiles', 'U') IS NULL
CREATE TABLE dbo.VerificationFiles (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    ProofType VARCHAR(40) NOT NULL,
    OriginalName NVARCHAR(255) NOT NULL,
    StorageKey VARCHAR(450) NOT NULL,
    MimeType VARCHAR(120) NOT NULL,
    SizeBytes BIGINT NOT NULL CHECK (SizeBytes > 0),
    ReviewStatus VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (ReviewStatus IN ('PENDING','APPROVED','REJECTED')),
    ReviewedBy BIGINT NULL REFERENCES dbo.Users(Id),
    ReviewedAt DATETIME2 NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 9. LOẠI VĂN BẢN
IF OBJECT_ID('dbo.DocumentTypes', 'U') IS NULL
CREATE TABLE dbo.DocumentTypes (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    Code VARCHAR(40) NOT NULL UNIQUE,
    Name NVARCHAR(150) NOT NULL
);
GO

-- 10. SỔ ĐÁNH SỐ VĂN BẢN
IF OBJECT_ID('dbo.NumberBooks', 'U') IS NULL
CREATE TABLE dbo.NumberBooks (
    Id INT IDENTITY(1,1) PRIMARY KEY,
    Code VARCHAR(40) NOT NULL,
    Direction VARCHAR(20) NOT NULL,
    BookYear INT NOT NULL,
    CurrentNumber INT NOT NULL DEFAULT 0,
    CONSTRAINT UQ_NumberBooks UNIQUE (Code, BookYear)
);
GO

-- 11. VĂN BẢN / CÔNG VĂN
IF OBJECT_ID('dbo.Documents', 'U') IS NULL
CREATE TABLE dbo.Documents (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    Direction VARCHAR(20) NOT NULL
        CHECK (Direction IN ('INCOMING','OUTGOING','INTERNAL')),
    DocumentTypeId INT NOT NULL REFERENCES dbo.DocumentTypes(Id),
    BookId INT NULL REFERENCES dbo.NumberBooks(Id),
    DocumentNumber INT NULL,
    DocumentSymbol NVARCHAR(100) NULL,
    Title NVARCHAR(500) NOT NULL,
    Summary NVARCHAR(MAX) NULL,
    SenderName NVARCHAR(250) NULL,
    IssuingUnitId INT NULL REFERENCES dbo.OrgUnits(Id),
    ReceivingUnitId INT NULL REFERENCES dbo.OrgUnits(Id),
    DocumentDate DATE NULL,
    ReceivedDate DATE NULL,
    DueDate DATE NULL,
    Urgency VARCHAR(20) NOT NULL DEFAULT 'NORMAL'
        CHECK (Urgency IN (
            'NORMAL','URGENT','VERY_URGENT','EXPRESS'
        )),
    Classification VARCHAR(20) NOT NULL DEFAULT 'INTERNAL'
        CHECK (Classification IN ('INTERNAL','RESTRICTED')),
    Visibility VARCHAR(20) NOT NULL DEFAULT 'CUSTOM'
        CHECK (Visibility IN ('ALL','CUSTOM')),
    Status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
        CHECK (Status IN (
            'DRAFT','REGISTERED','PENDING_APPROVAL',
            'APPROVED','PUBLISHED','IN_PROGRESS',
            'COMPLETED','REJECTED','ARCHIVED'
        )),
    CreatedBy BIGINT NOT NULL REFERENCES dbo.Users(Id),
    UpdatedBy BIGINT NULL REFERENCES dbo.Users(Id),
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2 NULL
);
GO

-- 12. FILE ĐÍNH KÈM CÔNG VĂN
IF OBJECT_ID('dbo.DocumentFiles', 'U') IS NULL
CREATE TABLE dbo.DocumentFiles (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    VersionNo INT NOT NULL DEFAULT 1 CHECK (VersionNo > 0),
    FileKind VARCHAR(30) NOT NULL DEFAULT 'ATTACHMENT',
    OriginalName NVARCHAR(255) NOT NULL,
    StorageKey VARCHAR(450) NOT NULL,
    MimeType VARCHAR(120) NOT NULL,
    SizeBytes BIGINT NOT NULL CHECK (SizeBytes > 0),
    Sha256 VARCHAR(64) NULL,
    UploadedBy BIGINT NOT NULL REFERENCES dbo.Users(Id),
    UploadedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 13. NGƯỜI DÙNG ĐƯỢC XEM CÔNG VĂN
IF OBJECT_ID('dbo.DocumentAudienceUsers', 'U') IS NULL
CREATE TABLE dbo.DocumentAudienceUsers (
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    UserId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    PRIMARY KEY (DocumentId, UserId)
);
GO

-- 14. ĐƠN VỊ ĐƯỢC XEM CÔNG VĂN
IF OBJECT_ID('dbo.DocumentAudienceUnits', 'U') IS NULL
CREATE TABLE dbo.DocumentAudienceUnits (
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    UnitId INT NOT NULL REFERENCES dbo.OrgUnits(Id),
    PRIMARY KEY (DocumentId, UnitId)
);
GO

-- 15. VAI TRÒ ĐƯỢC XEM CÔNG VĂN
IF OBJECT_ID('dbo.DocumentAudienceRoles', 'U') IS NULL
CREATE TABLE dbo.DocumentAudienceRoles (
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    RoleId INT NOT NULL REFERENCES dbo.Roles(Id),
    PRIMARY KEY (DocumentId, RoleId)
);
GO

-- 16. PHÂN CÔNG XỬ LÝ
IF OBJECT_ID('dbo.DocumentAssignments', 'U') IS NULL
CREATE TABLE dbo.DocumentAssignments (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    AssignedBy BIGINT NOT NULL REFERENCES dbo.Users(Id),
    AssignedToUserId BIGINT NULL REFERENCES dbo.Users(Id),
    AssignedToUnitId INT NULL REFERENCES dbo.OrgUnits(Id),
    AssignmentType VARCHAR(20) NOT NULL DEFAULT 'PRIMARY'
        CHECK (AssignmentType IN ('PRIMARY','COORDINATE','VIEW')),
    Status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (Status IN (
            'PENDING','IN_PROGRESS','COMPLETED','RETURNED'
        )),
    DueDate DATETIME2 NULL,
    Feedback NVARCHAR(MAX) NULL,
    AssignedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    CompletedAt DATETIME2 NULL,
    CONSTRAINT CK_Assignment_Target CHECK (
        (AssignedToUserId IS NOT NULL AND AssignedToUnitId IS NULL)
        OR
        (AssignedToUserId IS NULL AND AssignedToUnitId IS NOT NULL)
    )
);
GO

-- 17. LỊCH SỬ XỬ LÝ CÔNG VĂN
IF OBJECT_ID('dbo.DocumentHistory', 'U') IS NULL
CREATE TABLE dbo.DocumentHistory (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    ActorId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    ActionCode VARCHAR(60) NOT NULL,
    OldStatus VARCHAR(30) NULL,
    NewStatus VARCHAR(30) NULL,
    Note NVARCHAR(MAX) NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 18. NƠI NHẬN NGOÀI TRƯỜNG
IF OBJECT_ID('dbo.ExternalRecipients', 'U') IS NULL
CREATE TABLE dbo.ExternalRecipients (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    RecipientName NVARCHAR(250) NOT NULL,
    RecipientEmail VARCHAR(254) NULL,
    DeliveryStatus VARCHAR(30) NOT NULL DEFAULT 'NOT_SENT',
    DeliveredAt DATETIME2 NULL
);
GO

-- 19. THÔNG BÁO
IF OBJECT_ID('dbo.Announcements', 'U') IS NULL
CREATE TABLE dbo.Announcements (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    Title NVARCHAR(300) NOT NULL,
    Content NVARCHAR(MAX) NOT NULL,
    Urgency VARCHAR(20) NOT NULL DEFAULT 'NORMAL'
        CHECK (Urgency IN (
            'NORMAL','URGENT','VERY_URGENT','EXPRESS'
        )),
    Visibility VARCHAR(20) NOT NULL DEFAULT 'CUSTOM'
        CHECK (Visibility IN ('ALL','CUSTOM')),
    Status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
        CHECK (Status IN ('DRAFT','PUBLISHED','ARCHIVED')),
    CreatedBy BIGINT NOT NULL REFERENCES dbo.Users(Id),
    PublishedAt DATETIME2 NULL,
    ExpiresAt DATETIME2 NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 20. FILE CỦA THÔNG BÁO
IF OBJECT_ID('dbo.AnnouncementFiles', 'U') IS NULL
CREATE TABLE dbo.AnnouncementFiles (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    AnnouncementId BIGINT NOT NULL REFERENCES dbo.Announcements(Id),
    OriginalName NVARCHAR(255) NOT NULL,
    StorageKey VARCHAR(450) NOT NULL,
    MimeType VARCHAR(120) NOT NULL,
    SizeBytes BIGINT NOT NULL,
    UploadedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 21. CÁ NHÂN ĐƯỢC NHẬN THÔNG BÁO
IF OBJECT_ID('dbo.AnnouncementAudienceUsers', 'U') IS NULL
CREATE TABLE dbo.AnnouncementAudienceUsers (
    AnnouncementId BIGINT NOT NULL REFERENCES dbo.Announcements(Id),
    UserId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    PRIMARY KEY (AnnouncementId, UserId)
);
GO

-- 22. ĐƠN VỊ ĐƯỢC NHẬN THÔNG BÁO
IF OBJECT_ID('dbo.AnnouncementAudienceUnits', 'U') IS NULL
CREATE TABLE dbo.AnnouncementAudienceUnits (
    AnnouncementId BIGINT NOT NULL REFERENCES dbo.Announcements(Id),
    UnitId INT NOT NULL REFERENCES dbo.OrgUnits(Id),
    PRIMARY KEY (AnnouncementId, UnitId)
);
GO

-- 23. VAI TRÒ ĐƯỢC NHẬN THÔNG BÁO
IF OBJECT_ID('dbo.AnnouncementAudienceRoles', 'U') IS NULL
CREATE TABLE dbo.AnnouncementAudienceRoles (
    AnnouncementId BIGINT NOT NULL REFERENCES dbo.Announcements(Id),
    RoleId INT NOT NULL REFERENCES dbo.Roles(Id),
    PRIMARY KEY (AnnouncementId, RoleId)
);
GO

-- 24. THÔNG BÁO CHUÔNG
IF OBJECT_ID('dbo.Notifications', 'U') IS NULL
CREATE TABLE dbo.Notifications (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    RecipientUserId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    Title NVARCHAR(250) NOT NULL,
    Message NVARCHAR(MAX) NULL,
    EventType VARCHAR(60) NOT NULL,
    RelatedType VARCHAR(40) NULL,
    RelatedId BIGINT NULL,
    Urgency VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
    IsRead BIT NOT NULL DEFAULT 0,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    ReadAt DATETIME2 NULL
);
GO

-- 25. NHẬT KÝ HỆ THỐNG
IF OBJECT_ID('dbo.AuditLogs', 'U') IS NULL
CREATE TABLE dbo.AuditLogs (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    ActorId BIGINT NULL REFERENCES dbo.Users(Id),
    ActionCode VARCHAR(100) NOT NULL,
    EntityType VARCHAR(60) NULL,
    EntityId BIGINT NULL,
    IpAddress VARCHAR(64) NULL,
    Details NVARCHAR(MAX) NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 26. YÊU CẦU KÝ SỐ
IF OBJECT_ID('dbo.SigningRequests', 'U') IS NULL
CREATE TABLE dbo.SigningRequests (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    DocumentId BIGINT NOT NULL REFERENCES dbo.Documents(Id),
    RequestedBy BIGINT NOT NULL REFERENCES dbo.Users(Id),
    SignerId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    Status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (Status IN (
            'PENDING','SIGNED','REJECTED','CANCELLED'
        )),
    ProviderName NVARCHAR(150) NULL,
    CertificateSerial VARCHAR(250) NULL,
    SignedFileId BIGINT NULL REFERENCES dbo.DocumentFiles(Id),
    RequestedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
    SignedAt DATETIME2 NULL
);
GO

-- 27. PHIÊN ĐĂNG NHẬP
IF OBJECT_ID('dbo.UserSessions', 'U') IS NULL
CREATE TABLE dbo.UserSessions (
    Id BIGINT IDENTITY(1,1) PRIMARY KEY,
    UserId BIGINT NOT NULL REFERENCES dbo.Users(Id),
    RefreshTokenHash VARCHAR(255) NOT NULL,
    ExpiresAt DATETIME2 NOT NULL,
    RevokedAt DATETIME2 NULL,
    CreatedAt DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);
GO

-- 28. DỮ LIỆU VAI TRÒ MẶC ĐỊNH
INSERT INTO dbo.Roles (Code, Name)
SELECT x.Code, x.Name
FROM (VALUES
    ('ADMIN', N'Quản trị hệ thống'),
    ('VAN_THU', N'Cán bộ văn thư'),
    ('LANH_DAO', N'Lãnh đạo trường'),
    ('TRUONG_DON_VI', N'Trưởng đơn vị'),
    ('GIANG_VIEN', N'Giảng viên'),
    ('NHAN_VIEN', N'Nhân viên'),
    ('SINH_VIEN', N'Sinh viên')
) AS x(Code, Name)
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.Roles r WHERE r.Code = x.Code
);
GO

-- 29. LOẠI VĂN BẢN MẶC ĐỊNH
INSERT INTO dbo.DocumentTypes (Code, Name)
SELECT x.Code, x.Name
FROM (VALUES
    ('CONG_VAN', N'Công văn'),
    ('THONG_BAO', N'Thông báo'),
    ('QUYET_DINH', N'Quyết định'),
    ('KE_HOACH', N'Kế hoạch'),
    ('BAO_CAO', N'Báo cáo'),
    ('TO_TRINH', N'Tờ trình'),
    ('GIAY_MOI', N'Giấy mời')
) AS x(Code, Name)
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.DocumentTypes t WHERE t.Code = x.Code
);
GO

-- 30. ĐƠN VỊ MẪU, CÓ THỂ CẤU HÌNH SAU
IF NOT EXISTS (SELECT 1 FROM dbo.OrgUnits WHERE Code = 'QNU')
INSERT INTO dbo.OrgUnits (Code, Name, UnitType)
VALUES ('QNU', N'Trường Đại học Quy Nhơn', 'UNIVERSITY');
GO

DECLARE @QnuId INT;
SELECT @QnuId = Id FROM dbo.OrgUnits WHERE Code = 'QNU';

INSERT INTO dbo.OrgUnits (ParentId, Code, Name, UnitType)
SELECT @QnuId, x.Code, x.Name, x.UnitType
FROM (VALUES
    ('P_HCTH', N'Phòng Hành chính - Tổng hợp', 'DEPARTMENT'),
    ('P_DAOTAO', N'Phòng Đào tạo', 'DEPARTMENT'),
    ('K_CNTT', N'Khoa Công nghệ thông tin', 'FACULTY'),
    ('P_CTSV', N'Đơn vị công tác sinh viên', 'DEPARTMENT')
) AS x(Code, Name, UnitType)
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.OrgUnits u WHERE u.Code = x.Code
);
GO

-- 31. INDEX PHỤC VỤ TÌM KIẾM
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Documents_Status'
      AND object_id = OBJECT_ID('dbo.Documents')
)
CREATE INDEX IX_Documents_Status
ON dbo.Documents(Status, CreatedAt DESC);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Documents_Urgency'
      AND object_id = OBJECT_ID('dbo.Documents')
)
CREATE INDEX IX_Documents_Urgency
ON dbo.Documents(Urgency, DueDate);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'IX_Notifications_Recipient'
      AND object_id = OBJECT_ID('dbo.Notifications')
)
CREATE INDEX IX_Notifications_Recipient
ON dbo.Notifications(RecipientUserId, IsRead, CreatedAt DESC);
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'UX_Documents_BookNumber'
      AND object_id = OBJECT_ID('dbo.Documents')
)
CREATE UNIQUE INDEX UX_Documents_BookNumber
ON dbo.Documents(BookId, DocumentNumber)
WHERE BookId IS NOT NULL AND DocumentNumber IS NOT NULL;
GO

-- 32. KIỂM TRA KẾT QUẢ
SELECT
    DB_NAME() AS DatabaseName,
    COUNT(*) AS TotalTables
FROM sys.tables
WHERE is_ms_shipped = 0;

SELECT Code, Name FROM dbo.Roles ORDER BY Id;
SELECT Code, Name FROM dbo.DocumentTypes ORDER BY Id;

PRINT N'QNU DocFlow: Hoàn thành tạo cơ sở dữ liệu.';
GO
