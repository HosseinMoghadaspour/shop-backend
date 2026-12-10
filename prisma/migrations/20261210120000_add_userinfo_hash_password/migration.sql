SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF COL_LENGTH(N'dbo.UserInfo', N'HashPassword') IS NULL
    BEGIN
        ALTER TABLE [dbo].[UserInfo]
        ADD [HashPassword] NVARCHAR(255) NULL;
    END;
    ELSE IF EXISTS (
        -- Some databases already had a legacy ntext HashPassword column.
        SELECT 1
        FROM sys.columns c
        JOIN sys.types t ON t.user_type_id = c.user_type_id
        WHERE c.object_id = OBJECT_ID(N'dbo.UserInfo')
          AND c.name = N'HashPassword'
          AND (t.name <> N'nvarchar' OR c.max_length <> 510)
    )
    BEGIN
        ALTER TABLE [dbo].[UserInfo]
        ALTER COLUMN [HashPassword] NVARCHAR(255) NULL;
    END;

    -- Preserve any hash written by the interim design before dropping its column.
    -- Dynamic SQL keeps the batch valid when the column is already gone.
    IF COL_LENGTH(N'dbo.UserInfo', N'UserLoginPasswordHash') IS NOT NULL
    BEGIN
        EXEC(N'
            UPDATE [dbo].[UserInfo]
            SET [HashPassword] = COALESCE([HashPassword], [UserLoginPasswordHash])
            WHERE [UserLoginPasswordHash] IS NOT NULL;

            ALTER TABLE [dbo].[UserInfo]
            DROP COLUMN [UserLoginPasswordHash];
        ');
    END;

    -- Some deployments stored the scrypt hash in the legacy password column.
    UPDATE [dbo].[UserInfo]
    SET [HashPassword] = [UserLoginPassword]
    WHERE [HashPassword] IS NULL
      AND [UserLoginPassword] LIKE N'scrypt$%';

    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    THROW;
END CATCH;
