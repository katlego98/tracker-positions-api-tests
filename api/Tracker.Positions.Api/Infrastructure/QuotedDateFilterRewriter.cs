using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.WebUtilities;

namespace Tracker.Positions.Api.Infrastructure;

// Standard OData expects DateTimeOffset literals unquoted (occurredAt ge 2025-01-15T00:00:00Z),
// but the contract also shows quoted values (occurredAt ge '...'). This rewrites quoted values
// that parse as ISO 8601 into unquoted literals so both forms work. Unparseable values are left
// untouched and OData rejects them with 400.
public partial class QuotedDateFilterRewriter(RequestDelegate next)
{
    [GeneratedRegex(@"\boccurredAt\s+(eq|ne|gt|ge|lt|le)\s+'([^']*)'", RegexOptions.IgnoreCase)]
    private static partial Regex QuotedOccurredAt();

    public Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (HttpMethods.IsGet(request.Method) && request.Query.TryGetValue("$filter", out var filter))
        {
            var rewritten = QuotedOccurredAt().Replace(filter.ToString(), m =>
                DateTimeOffset.TryParse(m.Groups[2].Value, CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
                    ? $"occurredAt {m.Groups[1].Value} {m.Groups[2].Value}"
                    : m.Value);

            if (rewritten != filter.ToString())
            {
                var query = QueryHelpers.ParseQuery(request.QueryString.Value);
                query["$filter"] = rewritten;
                request.QueryString = QueryString.Create(query);
            }
        }
        return next(context);
    }
}
