using System.Security.Cryptography;
using System.Text;

namespace Tracker.Positions.Api.Infrastructure;

// Simulated authentication: every request except /health must send X-Api-Key.
public class ApiKeyMiddleware(RequestDelegate next, IConfiguration configuration)
{
    public const string HeaderName = "X-Api-Key";
    private readonly byte[] _expectedKey = Encoding.UTF8.GetBytes(
        configuration["API_KEY"] ?? throw new InvalidOperationException("API_KEY is not configured."));

    public async Task InvokeAsync(HttpContext context)
    {
        if (context.Request.Path.StartsWithSegments("/health"))
        {
            await next(context);
            return;
        }

        var provided = context.Request.Headers[HeaderName].ToString();
        if (string.IsNullOrEmpty(provided) ||
            !CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(provided), _expectedKey))
        {
            await Results.Problem(
                statusCode: StatusCodes.Status401Unauthorized,
                title: "Unauthorized",
                detail: $"A valid {HeaderName} header is required.").ExecuteAsync(context);
            return;
        }

        await next(context);
    }
}
