using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Tracker.Positions.Api.Data;
using Tracker.Positions.Api.Models;

namespace Tracker.Positions.Api.Endpoints;

public static class PositionEndpoints
{
    private const int SqlUniqueViolation = 2627;

    public static void MapPositionEndpoints(this WebApplication app)
    {
        app.MapGet("/health", async (PositionsDbContext db) =>
            await db.Database.CanConnectAsync()
                ? Results.Ok(new { status = "Healthy" })
                : Results.Json(new { status = "Unhealthy" }, statusCode: StatusCodes.Status503ServiceUnavailable));

        app.MapPost("/positions", CreatePosition);

        app.MapGet("/positions/{id}", async (string id, PositionsDbContext db) =>
            await db.Positions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id) is { } position
                ? Results.Ok(PositionDto.From(position))
                : Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Not Found",
                    detail: $"Position '{id}' was not found."));
    }

    private static async Task<IResult> CreatePosition(HttpRequest request, PositionsDbContext db)
    {
        if (!request.HasJsonContentType())
            return Results.Problem(statusCode: StatusCodes.Status415UnsupportedMediaType,
                title: "Unsupported Media Type", detail: "Content-Type must be application/json.");

        JsonDocument document;
        try
        {
            document = await JsonDocument.ParseAsync(request.Body);
        }
        catch (JsonException)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["body"] = ["Request body is not valid JSON."]
            });
        }

        using (document)
        {
            var (position, errors) = PositionValidator.Validate(document.RootElement);
            if (position is null)
                return Results.ValidationProblem(errors);

            if (await db.Positions.AnyAsync(p => p.Id == position.Id))
                return Conflict(position.Id);

            if (!await db.Devices.AnyAsync(d => d.DeviceId == position.DeviceId))
                db.Devices.Add(new Device { DeviceId = position.DeviceId });

            db.Positions.Add(position);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: SqlUniqueViolation })
            {
                // Either the position id already exists, or a concurrent request created the same new device.
                db.ChangeTracker.Clear();
                if (await db.Positions.AnyAsync(p => p.Id == position.Id))
                    return Conflict(position.Id);

                db.Positions.Add(position);
                try
                {
                    await db.SaveChangesAsync();
                }
                catch (DbUpdateException retryEx) when (retryEx.InnerException is SqlException { Number: SqlUniqueViolation })
                {
                    return Conflict(position.Id);
                }
            }

            // Return what SQL Server stored (decimal scale and millisecond rounding), not the raw input.
            await db.Entry(position).ReloadAsync();
            return Results.Created($"/positions/{Uri.EscapeDataString(position.Id)}", PositionDto.From(position));
        }
    }

    private static IResult Conflict(string id) =>
        Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Conflict",
            detail: $"A position with id '{id}' already exists.");
}
