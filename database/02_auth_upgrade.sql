
-- =============================================
-- QNU DOCFLOW
-- BUOC 6.1: NANG CAP CO SO DU LIEU TAI KHOAN
-- KHONG XOA 27 BANG CU
-- =============================================

USE QNU_DocFlow_2026;
GO

-- 1. NGUON TAO TAI KHOAN
-- SELF: Nguoi dung tu dang ky
-- ADMIN: Quan tri vien tao
-- IMPORT: Nhap tu danh sach nhan su

IF COL_LENGTH('dbo.Users', 'AccountSource') IS NULL
BEGIN
    ALTER TABLE dbo.Users
    ADD AccountSource VARCHAR(20)
        NOT NULL DEFAULT 'SELF';
END;
GO

-- 2. BAT BUOC DOI MAT KHAU KHI CAN
IF COL_LENGTH('dbo.Users', 'MustChangePassword') IS NULL
BEGIN
    ALTER TABLE dbo.Users
    ADD MustChangePassword BIT
        NOT NULL DEFAULT 0;
END;
GO

-- 3. THOI DIEM DANG NHAP GAN NHAT
IF COL_LENGTH('dbo.Users', 'LastLoginAt') IS NULL
BEGIN
    ALTER TABLE dbo.Users
    ADD LastLoginAt DATETIME2 NULL;
END;
GO

-- 4. NGUOI TAO TAI KHOAN
IF COL_LENGTH('dbo.Users', 'CreatedBy') IS NULL
BEGIN
    ALTER TABLE dbo.Users
    ADD CreatedBy BIGINT NULL;
END;
GO

-- 5. BO SUNG KHOA NGOAI CREATED BY
IF NOT EXISTS (
    SELECT 1
    FROM sys.foreign_keys
    WHERE name = 'FK_Users_CreatedBy'
)
BEGIN
    ALTER TABLE dbo.Users
    ADD CONSTRAINT FK_Users_CreatedBy
    FOREIGN KEY (CreatedBy)
    REFERENCES dbo.Users(Id);
END;
GO

-- 6. MA SINH VIEN / MA CAN BO
IF COL_LENGTH('dbo.Users', 'InstitutionalCode') IS NULL
BEGIN
    ALTER TABLE dbo.Users
    ADD InstitutionalCode NVARCHAR(50) NULL;
END;
GO

-- 7. BANG MA KICH HOAT VA XAC MINH EMAIL
IF OBJECT_ID('dbo.AccountActivationTokens', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.AccountActivationTokens (
        Id BIGINT IDENTITY(1,1) PRIMARY KEY,

        UserId BIGINT NOT NULL,

        TokenHash CHAR(64) NOT NULL,

        Purpose VARCHAR(30) NOT NULL,

        ExpiresAt DATETIME2 NOT NULL,

        UsedAt DATETIME2 NULL,

        CreatedAt DATETIME2 NOT NULL
            DEFAULT SYSUTCDATETIME(),

        CreatedBy BIGINT NULL,

        CONSTRAINT FK_Activation_User
            FOREIGN KEY (UserId)
            REFERENCES dbo.Users(Id),

        CONSTRAINT FK_Activation_CreatedBy
            FOREIGN KEY (CreatedBy)
            REFERENCES dbo.Users(Id),

        CONSTRAINT UQ_Activation_TokenHash
            UNIQUE (TokenHash),

        CONSTRAINT CK_Activation_Purpose
            CHECK (Purpose IN (
                'ACCOUNT_ACTIVATION',
                'VERIFY_SCHOOL_EMAIL',
                'VERIFY_PERSONAL_EMAIL',
                'PASSWORD_RESET'
            ))
    );
END;
GO

-- 8. INDEX PHUC VU TIM TOKEN
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IX_Activation_UserPurpose'
      AND object_id =
          OBJECT_ID('dbo.AccountActivationTokens')
)
BEGIN
    CREATE INDEX IX_Activation_UserPurpose
    ON dbo.AccountActivationTokens
        (UserId, Purpose, ExpiresAt);
END;
GO

-- 9. INDEX TRA CUU MA SINH VIEN / CAN BO
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IX_Users_InstitutionalCode'
      AND object_id = OBJECT_ID('dbo.Users')
)
BEGIN
    CREATE INDEX IX_Users_InstitutionalCode
    ON dbo.Users(InstitutionalCode);
END;
GO

-- =============================================
-- KIEM TRA SAU KHI NANG CAP
-- =============================================

PRINT N'=== KIEM TRA DATABASE ===';

SELECT
    DB_NAME() AS DatabaseName,
    COUNT(*) AS TotalTables
FROM sys.tables
WHERE is_ms_shipped = 0;

PRINT N'=== CAC COT BANG USERS ===';

SELECT
    COLUMN_NAME,
    DATA_TYPE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'Users'
ORDER BY ORDINAL_POSITION;

PRINT N'=== KIEM TRA BANG TOKEN ===';

SELECT
    TABLE_NAME
FROM INFORMATION_SCHEMA.TABLES
WHERE TABLE_NAME = 'AccountActivationTokens';

PRINT N'NANG CAP AUTH DATABASE THANH CONG!';
GO
