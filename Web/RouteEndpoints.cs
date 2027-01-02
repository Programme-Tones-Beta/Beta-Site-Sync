using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SiteSyncTracker.Data;
namespace SiteSyncTracker.Web;

public sealed class DayRoute
{
    public required string Owner {get;set;}
    public DateOnly Day {get;set;}
    public int Revision {get;set;}
    public required string Payload {get;set;}
}
public record RoutePoint(string Name, double Lat, double Lon);
public record Schedule(int Revision,RoutePoint? Start,RoutePoint[] Stops);
public static class RouteEndpoints
{
    static bool Valid(RoutePoint? p)=>p is not null && !string.IsNullOrWhiteSpace(p.Name)
        && p.Name.Length<=100 && p.Lat is >=-90 and <=90 && p.Lon is >=-180 and <=180;
    public static void MapDayRoutes(this WebApplication app)
    {
        var api=app.MapGroup("/api/routes").RequireAuthorization();
        api.MapGet("/{day}",async (DateOnly day,ClaimsPrincipal user,AppDbContext db,HttpResponse response)=>{
            response.Headers.CacheControl="private, no-store";
            var owner=user.FindFirstValue(ClaimTypes.NameIdentifier);
            if(owner==null)return Results.Unauthorized();
            var row=await db.Set<DayRoute>().FindAsync(owner,day);
            return Results.Ok(row==null?new Schedule(0,null,[]):JsonSerializer.Deserialize<Schedule>(row.Payload));
        });
        api.MapPut("/{day}",async (DateOnly day,Schedule plan,ClaimsPrincipal user,AppDbContext db)=>{
            var owner=user.FindFirstValue(ClaimTypes.NameIdentifier);
            if(owner==null)return Results.Unauthorized();
            if(!Valid(plan.Start)||plan.Stops is not {Length:>0 and <=100}||plan.Stops.Any(p=>!Valid(p)))return Results.BadRequest();
            var row=await db.Set<DayRoute>().FindAsync(owner,day);
            if(plan.Revision!=(row?.Revision??0))return Results.Conflict();
            if(row==null){
                row=new DayRoute{Owner=owner,Day=day,Payload=""};
                db.Add(row);
            }
            row.Revision++;
            var saved=plan with {Revision=row.Revision};
            row.Payload=JsonSerializer.Serialize(saved);
            try{await db.SaveChangesAsync();}
            catch(DbUpdateException){return Results.Conflict();}
            return Results.Ok(saved);
        });
    }
}
