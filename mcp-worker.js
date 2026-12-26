const SITE = "https://huskarye-collab.github.io/Mad-Airport-Rules/";
const REPO = "https://raw.githubusercontent.com/huskarye-collab/Mad-Airport-Rules/main/index.html";
const headers = {
  "content-type": "application/json",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, mcp-session-id, mcp-protocol-version, authorization"
};
function json(data, status=200) { return new Response(JSON.stringify(data), {status, headers}); }
function result(id, value) { return {jsonrpc:"2.0", id, result:value}; }
function error(id, code, message) { return {jsonrpc:"2.0", id, error:{code,message}}; }

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (url.pathname === "/" || url.pathname === "/health") {
      return json({name:"Mad Airport Connector",status:"online",mcp:"/mcp",website:SITE});
    }
    if (url.pathname !== "/mcp") return json({error:"Not found"},404);
    if (request.method === "GET") return new Response("Mad Airport Connector MCP endpoint. Send JSON-RPC requests with POST.",{status:200,headers:{...headers,"content-type":"text/plain"}});
    if (request.method !== "POST") return json({error:"Method not allowed"},405);
    let body;
    try { body=await request.json(); } catch { return json(error(null,-32700,"Invalid JSON"),400); }
    if (!body || body.jsonrpc!=="2.0" || typeof body.method!=="string") return json(error(body?.id ?? null,-32600,"Invalid JSON-RPC request"),400);
    if (body.method==="notifications/initialized" || body.method==="notifications/cancelled") return new Response(null,{status:202,headers});
    if (body.method==="initialize") return json(result(body.id,{
      protocolVersion: body.params?.protocolVersion || "2025-03-26",
      capabilities:{tools:{}},
      serverInfo:{name:"Mad Airport Connector",version:"1.0.0"}
    }));
    if (body.method==="ping") return json(result(body.id,{}));
    if (body.method==="tools/list") return json(result(body.id,{tools:[
      {name:"get_mad_airport_info",description:"Get the Mad Airport Rules website URL, public GitHub repository and connector status.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
      {name:"read_mad_airport_homepage",description:"Read the current public Mad Airport Rules homepage text.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
      {name:"search_mad_airport_source",description:"Search the public Mad Airport Rules homepage source for an airline name or phrase.",inputSchema:{type:"object",properties:{query:{type:"string",minLength:1,maxLength:120}},required:["query"],additionalProperties:false}}
    ]}));
    if (body.method==="tools/call") {
      const name=body.params?.name, args=body.params?.arguments || {};
      if (name==="get_mad_airport_info") return json(result(body.id,{content:[{type:"text",text:JSON.stringify({name:"Mad Airport Rules",website:SITE,repository:"https://github.com/huskarye-collab/Mad-Airport-Rules",connector:"Mad Airport Connector",access:"read-only"},null,2)}]}));
      if (name==="read_mad_airport_homepage" || name==="search_mad_airport_source") {
        const response=await fetch(REPO);
        if (!response.ok) return json(result(body.id,{isError:true,content:[{type:"text",text:"Could not read public homepage: HTTP "+response.status}]}));
        const html=await response.text();
        if (name==="read_mad_airport_homepage") {
          const visible=html.replace(/<script[\\s\\S]*?<\\/script>/gi," ").replace(/<style[\\s\\S]*?<\\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/\\s+/g," ").trim();
          return json(result(body.id,{content:[{type:"text",text:visible.slice(0,12000)}]}));
        }
        const query=String(args.query||"").toLowerCase();
        if (!query || query.length>120) return json(error(body.id,-32602,"Provide a search query between 1 and 120 characters"));
        const matches=html.split(/\\r?\\n/).flatMap((line,i)=>line.toLowerCase().includes(query)?["Line "+(i+1)+": "+line.replace(/<[^>]+>/g," ").trim().slice(0,500)]:[]).slice(0,20);
        return json(result(body.id,{content:[{type:"text",text:matches.length?matches.join("\\n"):"No matches found in index.html."}]}));
      }
      return json(error(body.id,-32602,"Unknown tool"));
    }
    return json(error(body.id,-32601,"Method not found"));
  }
};
