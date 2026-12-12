using Microsoft.AspNetCore.OData;
using Microsoft.EntityFrameworkCore;
using Microsoft.OData.ModelBuilder;
using Tracker.Positions.Api.Data;
using Tracker.Positions.Api.Endpoints;
using Tracker.Positions.Api.Infrastructure;
using Tracker.Positions.Api.Controllers;
using Tracker.Positions.Api.Models;

var builder = WebApplication.CreateBuilder(args);

// All configuration comes from environment variables (or any other ASP.NET config source).
var connectionString = builder.Configuration["DB_CONNECTION"]
    ?? throw new InvalidOperationException("DB_CONNECTION is not configured.");

builder.Services.AddDbContext<PositionsDbContext>(options => options.UseSqlServer(connectionString));
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(options =>
    options.SerializerOptions.Converters.Add(new UtcDateTimeOffsetConverter()));

var odataModel = new ODataConventionModelBuilder();
odataModel.EnableLowerCamelCase();
odataModel.EntitySet<PositionDto>("positions").EntityType.Name = "Position";

builder.Services.AddControllers().AddOData(options => options
    .Filter().OrderBy().Count().SetMaxTop(PositionsController.MaxTop)
    .AddRouteComponents(odataModel.GetEdmModel()));

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseMiddleware<ApiKeyMiddleware>();
app.UseMiddleware<QuotedDateFilterRewriter>();

app.MapPositionEndpoints();
app.MapControllers();

app.Run();
