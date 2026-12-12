-- Idempotent schema for the Positions API. Safe to run repeatedly.
IF DB_ID(N'TrackerPositions') IS NULL
    CREATE DATABASE TrackerPositions;
GO
USE TrackerPositions;
GO

IF OBJECT_ID(N'dbo.Devices', N'U') IS NULL
CREATE TABLE dbo.Devices
(
    DeviceId    NVARCHAR(50)   NOT NULL CONSTRAINT PK_Devices PRIMARY KEY,
    Name        NVARCHAR(100)  NULL,
    CreatedAt   DATETIMEOFFSET(3) NOT NULL CONSTRAINT DF_Devices_CreatedAt DEFAULT SYSDATETIMEOFFSET(),
    TestRunId   NVARCHAR(50)   NULL
);
GO

IF OBJECT_ID(N'dbo.Positions', N'U') IS NULL
CREATE TABLE dbo.Positions
(
    Id          NVARCHAR(50)      NOT NULL CONSTRAINT PK_Positions PRIMARY KEY,
    DeviceId    NVARCHAR(50)      NOT NULL CONSTRAINT FK_Positions_Devices REFERENCES dbo.Devices (DeviceId),
    OccurredAt  DATETIMEOFFSET(3) NOT NULL,
    Latitude    DECIMAL(9, 6)     NOT NULL CONSTRAINT CK_Positions_Latitude  CHECK (Latitude  BETWEEN -90  AND 90),
    Longitude   DECIMAL(9, 6)     NOT NULL CONSTRAINT CK_Positions_Longitude CHECK (Longitude BETWEEN -180 AND 180),
    SpeedKph    DECIMAL(6, 2)     NULL     CONSTRAINT CK_Positions_Speed     CHECK (SpeedKph >= 0),
    HeadingDeg  SMALLINT          NULL     CONSTRAINT CK_Positions_Heading   CHECK (HeadingDeg BETWEEN 0 AND 359),
    CreatedAt   DATETIMEOFFSET(3) NOT NULL CONSTRAINT DF_Positions_CreatedAt DEFAULT SYSDATETIMEOFFSET(),
    TestRunId   NVARCHAR(50)      NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Positions_DeviceId_OccurredAt')
    CREATE INDEX IX_Positions_DeviceId_OccurredAt ON dbo.Positions (DeviceId, OccurredAt);
GO
