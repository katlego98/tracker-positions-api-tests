namespace Tracker.Positions.Api.Data;

public class Device
{
    public string DeviceId { get; set; } = default!;
    public string? Name { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string? TestRunId { get; set; }
}

public class Position
{
    public string Id { get; set; } = default!;
    public string DeviceId { get; set; } = default!;
    public DateTimeOffset OccurredAt { get; set; }
    public decimal Latitude { get; set; }
    public decimal Longitude { get; set; }
    public decimal? SpeedKph { get; set; }
    public short? HeadingDeg { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public string? TestRunId { get; set; }
}
