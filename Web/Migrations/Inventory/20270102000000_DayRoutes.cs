using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SiteSyncTracker.Data;
namespace SiteSyncTracker.Web.Migrations.Inventory;
[DbContext(typeof(AppDbContext))]
[Migration("20270102000000_DayRoutes")]
public sealed class DayRoutes : Migration
{
    protected override void Up(MigrationBuilder b)=>b.Sql("CREATE TABLE DayRoutes (Owner TEXT NOT NULL, Day TEXT NOT NULL, Revision INTEGER NOT NULL, Payload TEXT NOT NULL, PRIMARY KEY (Owner, Day))");
    protected override void Down(MigrationBuilder b)=>b.DropTable("DayRoutes");
}
