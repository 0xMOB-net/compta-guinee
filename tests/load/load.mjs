import EmbeddedPostgres from "embedded-postgres";
import pg from "pg";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { randomBytes } from "node:crypto";
const root=new URL("../../",import.meta.url);
const dir=await mkdtemp(join(tmpdir(),"madina-load-"));
const port=55432;
const password=randomBytes(24).toString("hex");
const server=new EmbeddedPostgres({databaseDir:join(dir,"db"),user:"postgres",password,port,persistent:false,autoRehydrateSymlinks:true,postgresFlags:["-h","127.0.0.1","-c","shared_buffers=64MB","-c","max_connections=60","-c","unix_socket_directories="],onLog:msg=>{if(process.env.QA_DEBUG)console.log(msg)},onError:console.error});
const cfg={host:"127.0.0.1",port,user:"postgres",password,database:"postgres"};
let started=false,admin,pool;
const COUNT=100000;
const files=["schema.sql","hardening-v4.1.sql","chat-v7.sql","migration_v9.sql","v15-production-performance.sql","migration_v16_gallery.sql","migration_v16_delivery.sql","migration_v17_delivery_integrity.sql"];
const q=async(sql,params)=>admin.query(sql,params);
const percent=(v,p)=>v[Math.min(v.length-1,Math.floor(v.length*p))];
async function stage(label,clients,rounds,queries){
 const values=[],errors=[];const began=performance.now();
 await Promise.all(Array.from({length:clients},async(_,worker)=>{
  const c=await pool.connect();try{
   await c.query("SET ROLE anon");await c.query("SET statement_timeout='5s'");
   for(let i=0;i<rounds;i++){
    const [sql,args]=queries[(i+worker)%queries.length];const t=performance.now();
    try{const res=await c.query(sql,args);if(res.rows.length>25)throw Error("Pagination dépassée");values.push(performance.now()-t)}catch(e){errors.push(e.message)}
   }
  }finally{await c.query("RESET ROLE");c.release()}
 }));
 values.sort((a,b)=>a-b);const elapsed=(performance.now()-began)/1000;
 const result={label,clients,queries:values.length,errors:errors.length,p50_ms:+percent(values,.50).toFixed(2),p95_ms:+percent(values,.95).toFixed(2),p99_ms:+percent(values,.99).toFixed(2),qps:+(values.length/elapsed).toFixed(1),seconds:+elapsed.toFixed(2)};
 console.log(JSON.stringify(result));if(errors.length)throw Error(errors[0]);
 return result;
}
try{
 await server.initialise();await server.start();started=true;
 admin=new pg.Client(cfg);await admin.connect();
 await q(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
 CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions;
 CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.sub',true),''),NULLIF(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid$$;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT COALESCE(NULLIF(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
 CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit int,allowed_mime_types text[]);
 CREATE TABLE storage.objects(id uuid,bucket_id text,name text);
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$SELECT string_to_array($1,'/')$$;`);
 for(const f of files){await q(await readFile(new URL("backend/"+f,root),"utf8"));console.log("MIGRATION OK",f)}
 const deliveryTest=(await readFile(new URL("tests/qa-db-delivery.sql",root),"utf8")).split("\n").filter(x=>!x.startsWith("\\")).join("\n");
 const result=await q(deliveryTest);console.log("DELIVERY REGRESSION OK",result.at(-1)?.rows);
 // All fixture rows are generated in this isolated cluster. No production URLs, data or credentials.
 await q("INSERT INTO auth.users(id,email) SELECT md5('owner-'||n)::uuid,'qa'||n||'@invalid.test' FROM generate_series(1,5000) n");
 await q("INSERT INTO public.cg_shops(id,owner_id,name,category,city,public_phone) SELECT md5('shop-'||n)::uuid,md5('owner-'||n)::uuid,'Boutique fictive '||n,'Alimentation',(ARRAY['Conakry','Kindia','Labé','Kankan','Dubréka'])[1+n%5],'224000000000' FROM generate_series(1,1000) n");
 // Fixtures have valid constraints; triggers are disabled ONLY in the local synthetic cluster for bulk setup.
 await q("SET session_replication_role=replica");
 await q(`INSERT INTO public.cg_listings(id,owner_id,shop_id,title,description,category,kind,condition,price,city,district,seller_name,public_phone,status,hidden,created_at,delivery_option)
 SELECT md5('listing-'||n)::uuid,md5('owner-'||(1+n%5000))::uuid,
 CASE WHEN n%5000<1000 THEN md5('shop-'||(1+n%5000))::uuid ELSE NULL END,
 CASE WHEN n%50=0 THEN 'Cacao produit '||n WHEN n%20=0 THEN 'Livreur fictif '||n ELSE 'Article fictif '||n END,
 CASE WHEN n%73=0 THEN 'Cacao en gros' ELSE 'Description synthétique pour test de charge' END,
 CASE WHEN n%20=0 THEN 'Services' ELSE (ARRAY['Alimentation','Mode','Électronique','Maison','Agriculture'])[1+n%5] END,
 CASE WHEN n%20=0 THEN 'service' ELSE 'vente' END,'neuf',10000+n%1000000,
 (ARRAY['Conakry','Kindia','Labé','Kankan','Dubréka'])[1+n%5], 'Centre', 'Vendeur fictif', '224000000000',
 CASE WHEN n%10=9 THEN 'archived' ELSE 'published' END, n%31=0,now()-n*interval '1 second',
 CASE WHEN n%20=0 THEN 'courier_service' ELSE 'delivery' END
 FROM generate_series(1,${COUNT}) n`);
 await q("SET session_replication_role=origin; ANALYZE public.cg_listings; ANALYZE public.cg_shops");
 console.log("DATASET",JSON.stringify((await q("SELECT count(*)::int AS listings,count(*) FILTER(WHERE status='published' AND NOT hidden)::int AS public FROM public.cg_listings")).rows[0]));
 pool=new pg.Pool({...cfg,max:30});
 const select="SELECT id,title,price,city,category,image_path,image_paths,delivery_option,created_at FROM public.cg_listings WHERE status='published' AND NOT hidden";
 const queries=[
  [select+" ORDER BY created_at DESC,id DESC LIMIT 25",[]],
  [select+" AND city=$1 AND category=$2 ORDER BY created_at DESC,id DESC LIMIT 25",["Kindia","Mode"]],
  [select+" AND (title ILIKE $1 OR description ILIKE $1 OR city ILIKE $1 OR district ILIKE $1 OR category ILIKE $1 OR seller_name ILIKE $1) ORDER BY created_at DESC,id DESC LIMIT 25",["%cacao%"]],
  [select+" AND delivery_option='courier_service' AND city=$1 ORDER BY created_at DESC,id DESC LIMIT 25",["Conakry"]],
  [select+" AND shop_id=md5('shop-2')::uuid ORDER BY created_at DESC,id DESC LIMIT 25",[]],
  [select+" ORDER BY price ASC,created_at DESC,id DESC LIMIT 25",[]],
  ["SELECT id,name,city FROM public.cg_shops WHERE visible AND city=$1 ORDER BY created_at DESC,id DESC LIMIT 25",["Conakry"]],
  [select+" ORDER BY created_at DESC,id DESC LIMIT 25 OFFSET 10000",[]]
 ];
 for (const [label,con,r] of [["warmup",4,10],["charge 10",10,40],["charge 20",20,50],["charge 30",30,50]])await stage(label,con,r,queries);
 console.log("PASS : PostgreSQL 17 local, RLS anonyme réelle, lectures concurrentes, aucune requête réseau vers Supabase.");
}finally{
 if(pool)await pool.end();if(admin)await admin.end();
 if(started)await server.stop();await rm(dir,{recursive:true,force:true});
}
