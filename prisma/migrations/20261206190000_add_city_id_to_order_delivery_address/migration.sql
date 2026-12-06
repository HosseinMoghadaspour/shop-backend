/*
  Add the city relation expected by Prisma while preserving the legacy
  free-text City column used by the existing ERP schema.
  City_ID is nullable so existing addresses remain valid.
*/

SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.OrderDeliveryAddress', N'City_ID') IS NULL
    BEGIN
        ALTER TABLE dbo.OrderDeliveryAddress
        ADD City_ID BIGINT NULL;
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM sys.foreign_keys
        WHERE name = N'FK_OrderDeliveryAddress_City'
          AND parent_object_id = OBJECT_ID(N'dbo.OrderDeliveryAddress')
    )
    BEGIN
        ALTER TABLE dbo.OrderDeliveryAddress
        ADD CONSTRAINT FK_OrderDeliveryAddress_City
            FOREIGN KEY (City_ID)
            REFERENCES dbo.City (RowID)
            ON DELETE NO ACTION
            ON UPDATE NO ACTION;
    END;

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    THROW;
END CATCH;
