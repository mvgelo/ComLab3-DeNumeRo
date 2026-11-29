import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/staff";
export async function DELETE(request: Request) {
 const auth=await requireAdmin(); if(auth.error) return auth.error;
 const {id,type}=await request.json();
 const column=type==="attendance"?"duration_ms":type==="borrowing"?"borrow_duration_ms":type==="return"?"return_duration_ms":null;
 if(!column||!id) return NextResponse.json({error:"Choose a timing record."},{status:400});
 const {error}=await auth.supabase.rpc("delete_transaction_time",{target:id,transaction_type:type});
 return error?NextResponse.json({error:error.message},{status:400}):NextResponse.json({ok:true});
}

export async function GET(request: Request) {
 const auth=await requireAdmin(); if(auth.error)return auth.error;
 const type=new URL(request.url).searchParams.get("type")||"attendance";
 if(!["attendance","borrowing","return"].includes(type))return NextResponse.json({error:"Choose a transaction type."},{status:400});
 const duration=type==="attendance"?"duration_ms":type==="borrowing"?"borrow_duration_ms":"return_duration_ms", timestamp=type==="attendance"?"scanned_at":type==="borrowing"?"borrowed_at":"returned_at";
 const records=[];
 for(let page=0;;page++){ const {data,error}=await auth.supabase.from(type==="attendance"?"attendance_logs":"borrowing_logs").select("id,measured:"+duration+",recorded:"+timestamp).not(duration,"is",null).order(timestamp,{ascending:false}).order("id").range(page*1000,page*1000+999);if(error)return NextResponse.json({error:error.message},{status:400});records.push(...(data||[]));if(!data||data.length<1000)break;}
 return NextResponse.json({records},{headers:{"Cache-Control":"no-store"}});
}
