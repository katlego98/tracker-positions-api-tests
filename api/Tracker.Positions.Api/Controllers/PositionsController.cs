using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.OData.Query;
using Microsoft.AspNetCore.OData.Routing.Controllers;
using Tracker.Positions.Api.Data;
using Tracker.Positions.Api.Infrastructure;
using Tracker.Positions.Api.Models;

namespace Tracker.Positions.Api.Controllers;

// GET /positions with OData query options. The query is composed as an IQueryable
// so $filter/$orderby/$top/$count are translated to SQL by EF Core.
public class PositionsController(PositionsDbContext db) : ODataController
{
    public const int MaxTop = 1000;

    [ProblemDetailsEnableQuery(
        AllowedQueryOptions = AllowedQueryOptions.Filter | AllowedQueryOptions.OrderBy |
                              AllowedQueryOptions.Top | AllowedQueryOptions.Count,
        AllowedFunctions = AllowedFunctions.StartsWith | AllowedFunctions.Contains,
        AllowedArithmeticOperators = AllowedArithmeticOperators.None,
        AllowedLogicalOperators = AllowedLogicalOperators.Equal | AllowedLogicalOperators.NotEqual |
                                  AllowedLogicalOperators.GreaterThan | AllowedLogicalOperators.GreaterThanOrEqual |
                                  AllowedLogicalOperators.LessThan | AllowedLogicalOperators.LessThanOrEqual |
                                  AllowedLogicalOperators.And | AllowedLogicalOperators.Or,
        AllowedOrderByProperties = "occurredAt",
        MaxTop = MaxTop)]
    [HttpGet("positions")]
    public IQueryable<PositionDto> Get() =>
        db.Positions.Select(p => new PositionDto
        {
            Id = p.Id,
            DeviceId = p.DeviceId,
            OccurredAt = p.OccurredAt,
            Latitude = p.Latitude,
            Longitude = p.Longitude,
            SpeedKph = p.SpeedKph,
            HeadingDeg = p.HeadingDeg
        });
}
