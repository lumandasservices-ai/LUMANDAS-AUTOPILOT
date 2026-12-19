'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { rateLimit } = require('express-rate-limit');
const SCHEMA = '1.1';
const DB = process.env.MUSE_PERFORMANCE_FILE || path.resolve(__dirname, '../../data/muse/performance.json');
const iso = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const validBrand = v => v === 'lumandas' || v === 'lms';
function authenticate(scope) {
  return (req,res,next) => {
    const header = req.get('authorization') || '';
    const supplied = /^Bearer ([^\s]+)$/.exec(header)?.[1];
    const configured = process.env[scope === 'write' ? 'MUSE_WRITE_TOKEN' : 'MUSE_READ_TOKEN'];
    if (!configured || !supplied) return res.status(401).json({error:'Unauthorized'});
    const a = crypto.createHash('sha256').update(supplied).digest();
    const b = crypto.createHash('sha256').update(configured).digest();
    if (!crypto.timingSafeEqual(a,b)) return res.status(401).json({error:'Unauthorized'});
    next();
  };
}
function readDB() {
  try { const v=JSON.parse(fs.readFileSync(DB,'utf8')); return Array.isArray(v.entries)?v:{entries:[]}; }
  catch(e) { if(e.code==='ENOENT') return {entries:[]}; throw e; }
}
function saveDB(db) {
  fs.mkdirSync(path.dirname(DB),{recursive:true,mode:0o700});
  const temp=DB+'.'+process.pid+'.tmp';
  fs.writeFileSync(temp,JSON.stringify(db),{mode:0o600,flag:'wx'});
  fs.renameSync(temp,DB);
}
function validVideo(v,brand,now) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'video must be an object';
  if (typeof v.video_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(v.video_id)) return 'invalid video_id';
  if (!['facebook','instagram','threads','tiktok'].includes(v.platform)) return 'invalid platform';
  if (!iso(v.metrics_at) || !iso(v.published_at)) return 'invalid timestamps';
  if (Date.parse(v.metrics_at)>now+300000 || Date.parse(v.published_at)>now+300000) return 'timestamp more than 5 minutes in future';
  if (Date.parse(v.metrics_at)<Date.parse(v.published_at)-300000) return 'metrics before publication';
  if (brand==='lumandas' && (typeof v.product_id!=='string'||!/^gid:\/\/shopify\/Product\/\d+$/.test(v.product_id))) return 'invalid product_id';
  if (brand==='lms' && (typeof v.campaign_id!=='string'||!v.campaign_id.trim())) return 'invalid campaign_id';
  for (const k of ['views','unique_viewers','likes','comments','shares','saves','link_clicks','profile_visits','new_followers','store_sessions_attributed','orders_attributed','waitlist_clicks','waitlist_signups']) {
    if (v[k]!==undefined && v[k]!==null && (!Number.isSafeInteger(v[k])||v[k]<0)) return 'invalid '+k;
  }
  if (v.revenue_usd_attributed!==undefined && v.revenue_usd_attributed!==null && (!Number.isFinite(v.revenue_usd_attributed)||v.revenue_usd_attributed<0)) return 'invalid revenue_usd_attributed';
  return null;
}
function createMuseRouter(express) {
  const router=express.Router();
  router.use(rateLimit({windowMs:60000,limit:60,standardHeaders:'draft-7',legacyHeaders:false}));
  router.get('/health',authenticate('read'),(req,res)=>res.json({schema_version:SCHEMA,status:'development',last_shopify_verification_at:null}));
  router.get('/products',authenticate('read'),(req,res)=>{
    if (req.query.brand!=='lumandas') return res.status(422).json({errors:[{field:'brand',reason:'must be lumandas'}]});
    if (req.query.since!==undefined && !iso(req.query.since)) return res.status(422).json({errors:[{field:'since',reason:'invalid ISO timestamp'}]});
    if (req.query.cursor!==undefined && typeof req.query.cursor!=='string') return res.status(422).json({errors:[{field:'cursor',reason:'invalid cursor'}]});
    // Fail closed until authoritative supplier approval and full variant cost verification exist.
    res.json({schema_version:SCHEMA,generated_at:new Date().toISOString(),brand:'lumandas',next_cursor:null,products:[],verification_status:'not_configured'});
  });
  router.get('/campaigns',authenticate('read'),(req,res)=>{
    if(req.query.brand!=='lms') return res.status(422).json({errors:[{field:'brand',reason:'must be lms'}]});
    res.json({schema_version:SCHEMA,generated_at:new Date().toISOString(),brand:'lms',campaigns:[]});
  });
  router.post('/performance',authenticate('write'),(req,res)=>{
    const body=req.body, now=Date.now();
    if (!body || !validBrand(body.brand) || body.schema_version!==SCHEMA || !iso(body.reported_at) || !Array.isArray(body.videos) || body.videos.length<1 || body.videos.length>50)
      return res.status(422).json({errors:[{field:'body',reason:'invalid brand, schema_version, reported_at, or videos (1-50)'}]});
    if(Date.parse(body.reported_at)>now+300000) return res.status(422).json({errors:[{field:'reported_at',reason:'more than 5 minutes in future'}]});
    const key=req.get('Idempotency-Key');
    if (!key || key.length>300) return res.status(422).json({errors:[{field:'Idempotency-Key',reason:'required, max 300 characters'}]});
    // One report item per request makes idempotency unambiguous.
    if(body.videos.length!==1) return res.status(422).json({errors:[{field:'videos',reason:'submit one video per idempotency key'}]});
    const v=body.videos[0], reason=validVideo(v,body.brand,now);
    if(reason) return res.status(422).json({accepted:[],rejected:[{video_id:v?.video_id||null,reason}]});
    const expected=body.brand+'-'+v.video_id+'-'+v.platform+'-'+v.metrics_at;
    if(key!==expected) return res.status(422).json({errors:[{field:'Idempotency-Key',reason:'must match brand-video_id-platform-metrics_at'}]});
    const hash=crypto.createHash('sha256').update(JSON.stringify({brand:body.brand,video:v})).digest('hex');
    try {
      const db=readDB(), existing=db.entries.find(e=>e.key===key);
      if(existing) {
        if(existing.hash!==hash) return res.status(409).json({error:'Conflicting idempotency key'});
        return res.json(existing.response);
      }
      const response={accepted:[{video_id:v.video_id,platform:v.platform,metrics_at:v.metrics_at}],rejected:[],received_at:new Date().toISOString()};
      db.entries.push({key,hash,brand:body.brand,video:v,response});
      saveDB(db);
      res.json(response);
    } catch(e) {res.status(503).json({error:'Performance storage unavailable'});}
  });
  router.get('/performance',authenticate('read'),(req,res)=>{
    if(!validBrand(req.query.brand)) return res.status(422).json({errors:[{field:'brand',reason:'invalid brand'}]});
    try {
      const entries=readDB().entries.filter(e=>e.brand===req.query.brand);
      res.json({schema_version:SCHEMA,brand:req.query.brand,reports:entries.slice(-500).map(e=>e.video)});
    } catch(e) {res.status(503).json({error:'Performance storage unavailable'});}
  });
  return router;
}
module.exports={createMuseRouter,validVideo};
