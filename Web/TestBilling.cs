using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
namespace SiteSyncTracker.Web;

public interface ICloudAccess { bool Ready {get;} Task<bool> Allowed(HttpContext ctx); }

public sealed class TestBilling(HttpClient http, IConfiguration config, UserManager<IdentityUser> users) : ICloudAccess
{
    const string Provider="TrackerStripeTest";
    const string Base="https://api.stripe.com/v1/";
    string Key=>config["Stripe:TestKey"]??"";
    string ReturnUrl=>config["Stripe:ReturnUrl"]??"";
    public bool Ready=>Key.StartsWith("sk_test_",StringComparison.Ordinal)
        && Uri.TryCreate(ReturnUrl,UriKind.Absolute,out var u) && u.Scheme=="https"
        && config.GetValue<bool>("Stripe:EnableSandbox");
    async Task<JsonElement> Send(string path,Dictionary<string,string>? fields=null,string? id=null)
    {
        if(!Ready)throw new InvalidOperationException("Stripe sandbox unavailable.");
        using var request=new HttpRequestMessage(fields==null?HttpMethod.Get:HttpMethod.Post,Base+path);
        request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",Key);
        if(id!=null)request.Headers.Add("Idempotency-Key",id);
        if(fields!=null)request.Content=new FormUrlEncodedContent(fields);
        using var result=await http.SendAsync(request);
        result.EnsureSuccessStatusCode();
        return await result.Content.ReadFromJsonAsync<JsonElement>();
    }
    public async Task<string?> Customer(IdentityUser user,bool create=false)
    {
        var id=await users.GetAuthenticationTokenAsync(user,Provider,"customer");
        if(id!=null||!create)return id;
        var data=await Send("customers",new(){["metadata[account]"]=user.Id},"tracker-customer-"+user.Id);
        id=data.GetProperty("id").GetString()!;
        if(!(await users.SetAuthenticationTokenAsync(user,Provider,"customer",id)).Succeeded)
            throw new InvalidOperationException("Customer link failed.");
        return id;
    }
    public async Task<bool> Active(string? customer)
    {
        if(customer==null||!Ready)return false;
        var data=await Send("subscriptions?status=active&limit=100&customer="+Uri.EscapeDataString(customer));
        foreach(var sub in data.GetProperty("data").EnumerateArray()){
            if(sub.GetProperty("livemode").GetBoolean()||sub.GetProperty("status").GetString()!="active"
                ||sub.GetProperty("customer").GetString()!=customer
                ||!sub.GetProperty("metadata").TryGetProperty("tracker_plan",out var marker))continue;
            var plan=marker.GetString();
            if(plan is not ("month" or "year"))continue;
            foreach(var line in sub.GetProperty("items").GetProperty("data").EnumerateArray()){
                var price=line.GetProperty("price");
                if(price.GetProperty("currency").GetString()=="usd"
                    && price.GetProperty("unit_amount").GetInt32()==(plan=="month"?999:9999)
                    && price.GetProperty("recurring").GetProperty("interval").GetString()==plan
                    && price.GetProperty("recurring").GetProperty("interval_count").GetInt32()==1)return true;
            }
        }
        return false;
    }
    public async Task<IResult> Checkout(HttpContext context,string plan)
    {
        if(!Ready)return Results.StatusCode(503);
        if(plan is not ("month" or "year" or "manage"))return Results.BadRequest();
        var user=await users.GetUserAsync(context.User);
        if(user==null)return Results.Unauthorized();
        var customer=await Customer(user,plan!="manage");
        if(customer==null)return Results.BadRequest();
        JsonElement session;
        if(plan=="manage"){
            session=await Send("billing_portal/sessions",new(){["customer"]=customer,["return_url"]=ReturnUrl});
        }else{
            if(await Active(customer))return Results.Conflict();
            var pending=await Send("checkout/sessions?status=open&limit=100&customer="+Uri.EscapeDataString(customer));
            foreach(var existing in pending.GetProperty("data").EnumerateArray()){
                if(existing.GetProperty("mode").GetString()!="subscription")continue;
                if(existing.GetProperty("metadata").TryGetProperty("tracker_plan",out var m)&&m.GetString()==plan)
                    return Results.Ok(new {url=existing.GetProperty("url").GetString()});
                return Results.Conflict();
            }
            session=await Send("checkout/sessions",new(){
                ["mode"]="subscription",["customer"]=customer,["success_url"]=ReturnUrl,["cancel_url"]=ReturnUrl,
                ["metadata[tracker_plan]"]=plan,["subscription_data[metadata][tracker_plan]"]=plan,
                ["line_items[0][quantity]"]="1",["line_items[0][price_data][currency]"]="usd",
                ["line_items[0][price_data][unit_amount]"]=plan=="month"?"999":"9999",
                ["line_items[0][price_data][recurring][interval]"]=plan,
                ["line_items[0][price_data][product_data][name]"]="SiteSync Tracker Cloud"
            },"tracker-session-"+user.Id+"-"+DateTimeOffset.UtcNow.ToUnixTimeSeconds()/60);
        }
        return Results.Ok(new {url=session.GetProperty("url").GetString()});
    }
    public async Task<bool> Allowed(HttpContext ctx)
    {
        var user=await users.GetUserAsync(ctx.User);
        return user!=null && await Active(await Customer(user));
    }
}
