using System.ComponentModel.DataAnnotations;
using Tracker.Positions.Api.Data;

namespace Tracker.Positions.Api.Models;

// Public contract for a position. Also the OData entity type, so internal
// columns (CreatedAt, TestRunId) can never be filtered on or leaked.
public class PositionDto
{
    [Key]
    public string Id { get; set; } = default!;
    public string DeviceId { get; set; } = default!;
    public DateTimeOffset OccurredAt { get; set; }
    public decimal Latitude { get; set; }
    public decimal Longitude { get; set; }
    public decimal? SpeedKph { get; set; }
    public short? HeadingDeg { get; set; }

    public static PositionDto From(Position p) => new()
    {
        Id = p.Id,
        DeviceId = p.DeviceId,
        OccurredAt = p.OccurredAt,
        Latitude = p.Latitude,
        Longitude = p.Longitude,
        SpeedKph = p.SpeedKph,
        HeadingDeg = p.HeadingDeg
    };
}
