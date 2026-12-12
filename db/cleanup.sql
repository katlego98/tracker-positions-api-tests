-- Removes all data created by seed scripts and by test requests.
-- Seed rows are tagged with TestRunId; rows created through the API by tests
-- use the id/deviceId prefixes 'seed-', 'D-SEED-', 'T-' and 'D-T-'.
-- Running this when nothing exists is a no-op, so tests can be re-run safely.
-- Runs against the database named in the connection string (no USE), so it also works for deployed catalogs.
SET NOCOUNT ON;

DELETE FROM dbo.Positions
WHERE TestRunId IS NOT NULL
   OR Id LIKE N'seed-%' OR Id LIKE N'T-%'
   OR DeviceId LIKE N'D-SEED-%' OR DeviceId LIKE N'D-T-%';

DELETE FROM dbo.Devices
WHERE TestRunId IS NOT NULL
   OR DeviceId LIKE N'D-SEED-%' OR DeviceId LIKE N'D-T-%';

SELECT
    (SELECT COUNT(*) FROM dbo.Positions WHERE Id LIKE N'seed-%' OR Id LIKE N'T-%') AS RemainingTestPositions,
    (SELECT COUNT(*) FROM dbo.Devices   WHERE DeviceId LIKE N'D-SEED-%' OR DeviceId LIKE N'D-T-%') AS RemainingTestDevices;
GO
