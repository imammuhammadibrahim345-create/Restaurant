import "dotenv/config";
import express from "express";
import cors from "cors";
import { createClient } from "@supabase/supabase-js";
import {
  generateRegistrationOptions, verifyRegistrationResponse
} from "@simplewebauthn/server";

const app = express();
app.use(cors({ origin: process.env.RP_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit:"1mb" }));
const supabase = createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY);
const challenges = new Map(); // For production use Redis/database with expiry.
const rpID = process.env.RP_ID || "localhost";
const origin = process.env.RP_ORIGIN || "http://localhost:5173";

async function authUser(req,res,next) {
  const token=(req.headers.authorization||"").replace(/^Bearer /,"");
  if(!token) return res.status(401).json({error:"Sign in required"});
  const {data,error}=await supabase.auth.getUser(token);
  if(error||!data.user) return res.status(401).json({error:"Invalid session"});
  req.user=data.user; next();
}
app.get("/health",(_req,res)=>res.json({ok:true}));
app.post("/api/passkeys/register-options",authUser,async(req,res)=>{
  try {
    const {data:existing}=await supabase.from("passkeys").select("credential_id").eq("user_id",req.user.id);
    const options=await generateRegistrationOptions({
      rpName:"Restaurant",rpID,userID:new TextEncoder().encode(req.user.id),
      userName:req.user.email || req.user.id,
      attestationType:"none",
      excludeCredentials:(existing||[]).map(x=>({id:x.credential_id,transports:["internal"]})),
      authenticatorSelection:{residentKey:"preferred",userVerification:"required"}
    });
    challenges.set(req.user.id,{challenge:options.challenge,createdAt:Date.now()});
    res.json(options);
  } catch(e){res.status(400).json({error:e.message});}
});
app.post("/api/passkeys/register-verify",authUser,async(req,res)=>{
  try {
    const saved=challenges.get(req.user.id);
    if(!saved||Date.now()-saved.createdAt>5*60*1000) return res.status(400).json({error:"Passkey challenge expired. Try again."});
    const verification=await verifyRegistrationResponse({
      response:req.body.response,expectedChallenge:saved.challenge,expectedOrigin:origin,
      expectedRPID:rpID,requireUserVerification:true
    });
    if(!verification.verified||!verification.registrationInfo) return res.status(400).json({error:"Passkey verification failed"});
    const info=verification.registrationInfo;
    const {error}=await supabase.from("passkeys").insert({
      user_id:req.user.id,credential_id:info.credential.id,
      public_key:Buffer.from(info.credential.publicKey).toString("base64"),
      counter:info.credential.counter,transports:info.credential.transports||[]
    });
    if(error) throw error;
    challenges.delete(req.user.id);
    res.json({verified:true});
  } catch(e){res.status(400).json({error:e.message});}
});
app.listen(Number(process.env.PORT||4000),()=>console.log(`Restaurant API running on ${process.env.PORT||4000}`));