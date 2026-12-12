using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Tracker.Positions.Api.Data;

namespace Tracker.Positions.Api.Models;

// Validates the raw JSON body field by field so every problem is reported with
// a precise message (instead of a generic deserialization failure).
public static partial class PositionValidator
{
    private const int MaxIdLength = 50;

    [GeneratedRegex("^[A-Za-z0-9._:-]+$")]
    private static partial Regex IdPattern();

    // ISO 8601 date-time with a mandatory offset (Z or +hh:mm).
    [GeneratedRegex(@"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,7})?(Z|[+-]\d{2}:\d{2})$")]
    private static partial Regex Iso8601Pattern();

    public static (Position? Position, Dictionary<string, string[]> Errors) Validate(JsonElement body)
    {
        var errors = new Dictionary<string, string[]>();
        if (body.ValueKind != JsonValueKind.Object)
        {
            errors["body"] = ["Request body must be a JSON object."];
            return (null, errors);
        }

        var id = ReadIdentifier(body, "id", errors);
        var deviceId = ReadIdentifier(body, "deviceId", errors);
        var occurredAt = ReadTimestamp(body, "occurredAt", errors);
        var latitude = ReadNumber(body, "latitude", -90m, 90m, required: true, errors);
        var longitude = ReadNumber(body, "longitude", -180m, 180m, required: true, errors);
        var speedKph = ReadNumber(body, "speedKph", 0m, 9999.99m, required: false, errors);
        var heading = ReadNumber(body, "headingDeg", 0m, 359m, required: false, errors);
        if (heading is { } h && h != decimal.Truncate(h))
            errors["headingDeg"] = ["headingDeg must be a whole number of degrees."];

        if (errors.Count > 0)
            return (null, errors);

        return (new Position
        {
            Id = id!,
            DeviceId = deviceId!,
            OccurredAt = occurredAt!.Value,
            Latitude = latitude!.Value,
            Longitude = longitude!.Value,
            SpeedKph = speedKph,
            HeadingDeg = heading is null ? null : (short)heading.Value
        }, errors);
    }

    private static string? ReadIdentifier(JsonElement body, string name, Dictionary<string, string[]> errors)
    {
        if (!body.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
        {
            errors[name] = [$"{name} is required."];
            return null;
        }
        if (value.ValueKind != JsonValueKind.String)
        {
            errors[name] = [$"{name} must be a string."];
            return null;
        }
        var text = value.GetString()!;
        if (text.Length is 0 or > MaxIdLength || !IdPattern().IsMatch(text))
        {
            errors[name] = [$"{name} must be 1-{MaxIdLength} characters of letters, digits, '.', '_', ':' or '-'."];
            return null;
        }
        return text;
    }

    private static DateTimeOffset? ReadTimestamp(JsonElement body, string name, Dictionary<string, string[]> errors)
    {
        if (!body.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
        {
            errors[name] = [$"{name} is required."];
            return null;
        }
        var text = value.ValueKind == JsonValueKind.String ? value.GetString()! : string.Empty;
        if (!Iso8601Pattern().IsMatch(text) ||
            !DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
        {
            errors[name] = [$"{name} must be an ISO 8601 date-time with an offset, e.g. 2025-01-15T12:34:56Z."];
            return null;
        }
        return parsed.ToUniversalTime();
    }

    private static decimal? ReadNumber(JsonElement body, string name, decimal min, decimal max, bool required,
        Dictionary<string, string[]> errors)
    {
        if (!body.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
        {
            if (required) errors[name] = [$"{name} is required."];
            return null;
        }
        if (value.ValueKind != JsonValueKind.Number || !value.TryGetDecimal(out var number))
        {
            errors[name] = [$"{name} must be a number."];
            return null;
        }
        if (number < min || number > max)
        {
            errors[name] = [$"{name} must be between {min.ToString(CultureInfo.InvariantCulture)} and {max.ToString(CultureInfo.InvariantCulture)}."];
            return null;
        }
        return number;
    }
}
