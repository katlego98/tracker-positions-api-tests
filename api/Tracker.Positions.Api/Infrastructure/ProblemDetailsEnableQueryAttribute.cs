using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.OData.Query;

namespace Tracker.Positions.Api.Infrastructure;

// [EnableQuery] that reports invalid OData queries as RFC 7807 problem details
// (consistent with the rest of the API) instead of an ODataError that includes a stack trace.
public class ProblemDetailsEnableQueryAttribute : EnableQueryAttribute
{
    public override void OnActionExecuting(ActionExecutingContext context)
    {
        base.OnActionExecuting(context);
        context.Result = ToProblemDetails(context.Result);
    }

    public override void OnActionExecuted(ActionExecutedContext context)
    {
        base.OnActionExecuted(context);
        context.Result = ToProblemDetails(context.Result);
    }

    // EnableQuery reports validation failures as BadRequestObjectResult(SerializableError).
    private static IActionResult? ToProblemDetails(IActionResult? result)
    {
        if (result is not BadRequestObjectResult { Value: SerializableError error })
            return result;

        var detail = error.TryGetValue("ExceptionMessage", out var exceptionMessage) ? exceptionMessage
            : error.TryGetValue("Message", out var message) ? message
            : "The OData query is not valid.";

        return new ObjectResult(new ProblemDetails
        {
            Status = StatusCodes.Status400BadRequest,
            Title = "Invalid OData query",
            Type = "https://tools.ietf.org/html/rfc9110#section-15.5.1",
            Detail = detail?.ToString()
        })
        { StatusCode = StatusCodes.Status400BadRequest };
    }
}
