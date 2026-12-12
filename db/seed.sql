-- Deterministic seed data used by the OData tests.
-- Expects sqlcmd/runner variable $(TestRunId) to tag rows for cleanup.
-- Runs against the database named in the connection string (no USE).
SET NOCOUNT ON;

INSERT INTO dbo.Devices (DeviceId, Name, TestRunId) VALUES
    (N'D-SEED-ALPHA', N'Seed truck alpha', N'$(TestRunId)'),
    (N'D-SEED-BRAVO', N'Seed truck bravo', N'$(TestRunId)'),
    (N'D-SEED-CHARLIE', N'Seed van charlie', N'$(TestRunId)');

-- ALPHA: 5 positions on 2025-01-15 + 1 on 2025-01-16 (outside the day range)
INSERT INTO dbo.Positions (Id, DeviceId, OccurredAt, Latitude, Longitude, SpeedKph, HeadingDeg, TestRunId) VALUES
    (N'seed-alpha-01', N'D-SEED-ALPHA', '2025-01-15T06:00:00+00:00', -33.924900, 18.424100,  0.00,   0, N'$(TestRunId)'),
    (N'seed-alpha-02', N'D-SEED-ALPHA', '2025-01-15T08:15:00+00:00', -33.930000, 18.430000, 42.50,  45, N'$(TestRunId)'),
    (N'seed-alpha-03', N'D-SEED-ALPHA', '2025-01-15T12:34:56+00:00', -33.940000, 18.440000, 60.50,  90, N'$(TestRunId)'),
    (N'seed-alpha-04', N'D-SEED-ALPHA', '2025-01-15T18:45:00+00:00', -33.950000, 18.450000, 80.00, 180, N'$(TestRunId)'),
    (N'seed-alpha-05', N'D-SEED-ALPHA', '2025-01-15T23:59:59+00:00', -33.960000, 18.460000, 15.25, 270, N'$(TestRunId)'),
    (N'seed-alpha-06', N'D-SEED-ALPHA', '2025-01-16T00:00:00+00:00', -33.970000, 18.470000, 30.00, 359, N'$(TestRunId)');

-- BRAVO: 3 positions on 2025-01-15
INSERT INTO dbo.Positions (Id, DeviceId, OccurredAt, Latitude, Longitude, SpeedKph, HeadingDeg, TestRunId) VALUES
    (N'seed-bravo-01', N'D-SEED-BRAVO', '2025-01-15T09:00:00+00:00', -26.204100, 28.047300, 55.00, 10, N'$(TestRunId)'),
    (N'seed-bravo-02', N'D-SEED-BRAVO', '2025-01-15T10:00:00+00:00', -26.210000, 28.050000, 65.00, 20, N'$(TestRunId)'),
    (N'seed-bravo-03', N'D-SEED-BRAVO', '2025-01-15T11:00:00+00:00', -26.220000, 28.060000, 75.00, 30, N'$(TestRunId)');

-- CHARLIE: 2 positions on 2025-01-14 (outside the day range)
INSERT INTO dbo.Positions (Id, DeviceId, OccurredAt, Latitude, Longitude, SpeedKph, HeadingDeg, TestRunId) VALUES
    (N'seed-charlie-01', N'D-SEED-CHARLIE', '2025-01-14T07:00:00+00:00', -29.858700, 31.021800, 20.00, 100, N'$(TestRunId)'),
    (N'seed-charlie-02', N'D-SEED-CHARLIE', '2025-01-14T19:00:00+00:00', -29.860000, 31.030000, 25.00, 200, N'$(TestRunId)');
GO
