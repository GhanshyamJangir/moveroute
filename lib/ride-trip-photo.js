export async function rideCaptainPhoto(db,user,rideId){
  if(user?.role!=='customer'||user.status!=='active'||!/^RD-[A-F0-9]{16}$/.test(rideId||'')){
    return new Response(null,{status:404});
  }
  const {rows:[photo]}=await db.query(`SELECT captain.live_photo AS bytes,captain.live_photo_type AS type
    FROM rides r JOIN accounts captain ON captain.id=r.captain_id
    WHERE captain.ride_photo_shared AND r.id=$1 AND r.customer_id=$2 AND r.archived_at IS NULL AND r.status IN ('accepted','arrived','in_progress')`,[rideId,user.id]);
  if(!photo?.bytes||!['image/jpeg','image/png','image/webp'].includes(photo.type))return new Response(null,{status:404});
  return new Response(photo.bytes,{headers:{'Content-Type':photo.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
