/*
  Reconcile objects that are missing or were created incompletely by _init.

  This migration intentionally preserves existing ERP tables and rows.
  GoodBranchPrice is defined as an identity key in schema.prisma. The original
  _init migration omitted IDENTITY, so an empty legacy table is rebuilt safely.
*/

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    DECLARE @GoodBranchPriceObjectId INT =
        OBJECT_ID(N'dbo.GoodBranchPrice', N'U');

    IF @GoodBranchPriceObjectId IS NULL
    BEGIN
        CREATE TABLE dbo.GoodBranchPrice (
            RowID BIGINT IDENTITY(1,1) NOT NULL,
            GID INT NULL,
            BID INT NULL,
            SalePrice MONEY NULL,
            ConsumerPrice MONEY NULL,
            BuyPrice MONEY NULL,
            Fdate NVARCHAR(50) NULL,
            Mdate DATETIME2(3) NULL,
            CONSTRAINT PK_GoodBranchPrice
                PRIMARY KEY CLUSTERED (RowID)
        );
    END
    ELSE IF ISNULL(
        COLUMNPROPERTY(
            @GoodBranchPriceObjectId,
            N'RowID',
            N'IsIdentity'
        ), 0
    ) <> 1
    BEGIN
        -- Never rebuild a table containing data.
        IF EXISTS (SELECT 1 FROM dbo.GoodBranchPrice)
            THROW 51001,
                'GoodBranchPrice contains data but RowID is not IDENTITY. Manual reconciliation is required.',
                1;

        -- Refuse to drop the table if anything outside the primary key
        -- depends on its current definition.
        IF EXISTS (
            SELECT 1
            FROM sys.foreign_keys
            WHERE parent_object_id = @GoodBranchPriceObjectId
               OR referenced_object_id = @GoodBranchPriceObjectId
        )
            THROW 51002,
                'GoodBranchPrice has foreign-key dependencies. Manual reconciliation is required.',
                1;

        IF EXISTS (
            SELECT 1
            FROM sys.triggers
            WHERE parent_id = @GoodBranchPriceObjectId
        )
            THROW 51003,
                'GoodBranchPrice has triggers. Manual reconciliation is required.',
                1;

        IF EXISTS (
            SELECT 1
            FROM sys.indexes
            WHERE object_id = @GoodBranchPriceObjectId
              AND index_id > 1
        )
            THROW 51004,
                'GoodBranchPrice has additional indexes. Manual reconciliation is required.',
                1;

        IF EXISTS (
            SELECT 1
            FROM sys.default_constraints
            WHERE parent_object_id = @GoodBranchPriceObjectId
        )
            THROW 51005,
                'GoodBranchPrice has default constraints. Manual reconciliation is required.',
                1;

        IF EXISTS (
            SELECT 1
            FROM sys.check_constraints
            WHERE parent_object_id = @GoodBranchPriceObjectId
        )
            THROW 51006,
                'GoodBranchPrice has check constraints. Manual reconciliation is required.',
                1;

        DROP TABLE dbo.GoodBranchPrice;

        CREATE TABLE dbo.GoodBranchPrice (
            RowID BIGINT IDENTITY(1,1) NOT NULL,
            GID INT NULL,
            BID INT NULL,
            SalePrice MONEY NULL,
            ConsumerPrice MONEY NULL,
            BuyPrice MONEY NULL,
            Fdate NVARCHAR(50) NULL,
            Mdate DATETIME2(3) NULL,
            CONSTRAINT PK_GoodBranchPrice
                PRIMARY KEY CLUSTERED (RowID)
        );
    END;

    IF COL_LENGTH(N'dbo.GoodCategory', N'IconName') IS NULL
    BEGIN
        ALTER TABLE dbo.GoodCategory
        ADD IconName NVARCHAR(50) NULL;
    END;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    THROW;
END CATCH;
