import {handleRequest} from "../../../lib/portal-api.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function run(request,{params}){
  try{
    const {action}=await params;
    return await handleRequest(request,action);
  }catch(error){
    console.error("MoveRoute request failed:",error.code||error.name);
    return Response.json({error:"MoveRoute is unavailable. Check the database setup and try again."},
      {status:500,headers:{"Cache-Control":"no-store"}});
  }
}

export {run as GET,run as POST};
