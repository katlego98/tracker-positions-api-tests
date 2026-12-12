using Microsoft.EntityFrameworkCore;

namespace Tracker.Positions.Api.Data;

// Maps onto the tables created by db/schema.sql (database-first; no EF migrations).
public class PositionsDbContext(DbContextOptions<PositionsDbContext> options) : DbContext(options)
{
    public DbSet<Device> Devices => Set<Device>();
    public DbSet<Position> Positions => Set<Position>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Device>(e =>
        {
            e.ToTable("Devices");
            e.HasKey(d => d.DeviceId);
            e.Property(d => d.DeviceId).HasMaxLength(50);
            e.Property(d => d.Name).HasMaxLength(100);
            e.Property(d => d.CreatedAt).HasDefaultValueSql("SYSDATETIMEOFFSET()");
            e.Property(d => d.TestRunId).HasMaxLength(50);
        });

        modelBuilder.Entity<Position>(e =>
        {
            e.ToTable("Positions");
            e.HasKey(p => p.Id);
            e.Property(p => p.Id).HasMaxLength(50);
            e.Property(p => p.DeviceId).HasMaxLength(50);
            e.Property(p => p.Latitude).HasPrecision(9, 6);
            e.Property(p => p.Longitude).HasPrecision(9, 6);
            e.Property(p => p.SpeedKph).HasPrecision(6, 2);
            e.Property(p => p.CreatedAt).HasDefaultValueSql("SYSDATETIMEOFFSET()");
            e.Property(p => p.TestRunId).HasMaxLength(50);
            e.HasOne<Device>().WithMany().HasForeignKey(p => p.DeviceId);
        });
    }
}
