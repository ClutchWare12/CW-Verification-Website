require("dotenv").config();

const express = require("express");
const crypto = require("crypto");
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  ActionRowBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require("discord.js");

const app = express();
app.set("trust proxy", 1);

const PORT = process.env.PORT || 3000;

const {
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  BOT_TOKEN,
  GUILD_ID,
  VERIFIED_ROLE_ID,
  CW_MEMBER_ROLE_ID,
  BASE_URL,
  SESSION_SECRET
} = process.env;

const required = [
  DISCORD_CLIENT_ID,
  DISCORD_CLIENT_SECRET,
  BOT_TOKEN,
  GUILD_ID,
  VERIFIED_ROLE_ID,
  BASE_URL,
  SESSION_SECRET
];

if (required.some(value => !value)) {
  console.error("Missing required environment variables.");
  process.exit(1);
}

const baseUrl = BASE_URL.replace(/\/$/, "");
const redirectUri = `${baseUrl}/callback`;
const pendingStates = new Map();
const rateBuckets = new Map();

// Basic security headers and short-lived request throttling.
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data: https://raw.githubusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self' https://discord.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://discord.com");
  if (req.path === "/" || req.path === "/auth/discord" || req.path === "/callback") {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("Pragma", "no-cache");
  }
  next();
});

function throttle(limit, windowMs) {
  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || now - bucket.startedAt >= windowMs) {
      bucket = { startedAt: now, count: 0 };
      rateBuckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      res.setHeader("Retry-After", String(Math.ceil((windowMs - (now - bucket.startedAt)) / 1000)));
      return res.status(429).send(page("Slow Down", `<h1>Take a moment</h1><p>Too many attempts. Please wait a little and try again.</p><a class="button" href="/">BACK TO VERIFICATION</a>`));
    }
    next();
  };
}

function signState(state) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(state).digest("hex");
}

function readCookie(req, name) {
  const cookies = (req.headers.cookie || "").split(";");
  const entry = cookies.map(part => part.trim()).find(part => part.startsWith(name + "="));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : "";
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function page(title, content) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | CLUTCHWARE</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
:root{color-scheme:dark;--purple:#b99aff;--violet:#8547f5;--ink:#08060f;--muted:#bcb4cc}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;min-height:100vh;overflow-x:hidden;background:var(--ink);color:#fff;font-family:Inter,Arial,sans-serif}
body:before{content:"";position:fixed;inset:0;z-index:-3;background:linear-gradient(90deg,rgba(5,3,12,.91),rgba(7,4,15,.72) 54%,rgba(5,3,12,.48)),url("https://raw.githubusercontent.com/ClutchWare12/CW-Verification-Website/main/cw-purple-black-anime-wallpaper-image-1-cc5264.jpg") center/cover fixed no-repeat;transform:scale(1.015)}
body:after{content:"";position:fixed;inset:0;z-index:-2;pointer-events:none;background:radial-gradient(ellipse at 75% 45%,#965cff38,transparent 38%),radial-gradient(ellipse at 12% 88%,#4e1ba52b,transparent 35%),linear-gradient(180deg,#08060e1c 45%,#08060ef5)}
a{color:inherit}
.site{position:relative;width:min(1240px,calc(100% - 64px));margin:auto;min-height:100vh;display:flex;flex-direction:column}
.site:before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;opacity:.12;background-image:linear-gradient(#c9b5ff12 1px,transparent 1px),linear-gradient(90deg,#c9b5ff12 1px,transparent 1px);background-size:64px 64px;mask-image:linear-gradient(90deg,transparent,#000 25%,#000 80%,transparent)}
/* CINEMATIC FIRE + EMBER ATMOSPHERE */
.site:after{content:"";position:fixed;z-index:-1;pointer-events:none;left:-12%;right:-12%;bottom:-15vh;height:48vh;background:radial-gradient(ellipse at 12% 100%,#8b5cf638 0%,transparent 46%),radial-gradient(ellipse at 35% 100%,#a855f738 0%,transparent 42%),radial-gradient(ellipse at 73% 100%,#9b42ff30 0%,transparent 45%),radial-gradient(ellipse at 94% 100%,#8b5cf62e 0%,transparent 43%);filter:blur(28px);animation:fireGlow 5.5s ease-in-out infinite alternate}
.embers{position:fixed;inset:0;z-index:0;overflow:hidden;pointer-events:none;contain:strict}
.embers i{position:absolute;bottom:-24px;left:var(--x);width:var(--s);height:var(--s);border-radius:50%;opacity:0;background:radial-gradient(circle,#fff7c2 0%,#c4b5fd 28%,#a855f7 65%,transparent 74%);box-shadow:0 0 12px #8b5cf6,0 0 25px #8b5cf677;animation:emberRise var(--d) linear var(--delay) infinite}
.embers i:nth-child(3n){background:radial-gradient(circle,#f5eaff 0%,#c69aff 34%,#8b5cf6 68%,transparent 75%);box-shadow:0 0 13px #a78bfa,0 0 25px #8b5cf677}
@keyframes emberRise{0%{transform:translate3d(0,0,0) scale(.45) rotate(0deg);opacity:0}10%{opacity:.8}70%{opacity:.55}100%{transform:translate3d(var(--drift),-110vh,0) scale(1.15) rotate(160deg);opacity:0}}
@keyframes fireGlow{from{transform:translateY(3%) scaleX(.96);opacity:.68}to{transform:translateY(-5%) scaleX(1.04);opacity:1}}
.nav,.copy,.panel,.below,.footer{position:relative;z-index:1}
.kicker{border-color:#a855f755;background:linear-gradient(100deg,#381a2abd,#1c1024c9);box-shadow:0 8px 35px #8b5cf61c,inset 0 1px #ffffff12}
.kicker:before{background:#d8b4fe;box-shadow:0 0 15px #a855f7,0 0 28px #7c3aed}
h1 em{background:linear-gradient(100deg,#f5eaff 0%,#d8b4fe 25%,#a78bfa 48%,#c18aff 78%,#e4d5ff 100%);background-clip:text;-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 8px 30px #8b5cf655)}
.copy:after{background:linear-gradient(90deg,#a855f7,#a78bfa,transparent);box-shadow:0 0 20px #8b5cf6}
.panel{border-color:#d59cff55;box-shadow:0 35px 110px #000b,0 0 65px #8b5cf62b,0 0 35px #8b5cf614,inset 0 1px #ffffff1b}
.panel:after{background:linear-gradient(90deg,transparent,#e9d5ff,#c6a0ff,transparent);box-shadow:0 0 22px #c4b5fd}
.button{border-color:#d8b4fe;background:linear-gradient(105deg,#a78bfa 0%,#8b5cf6 34%,#9148ec 74%,#652cc7 100%);box-shadow:0 13px 38px #9b42d65c,0 0 25px #8b5cf62b,inset 0 1px #ffffff9c}
.button:hover{box-shadow:0 20px 48px #9b42d688,0 0 34px #8b5cf655,inset 0 1px #ffffffb0}
.info-icon{border-color:#a855f755;background:linear-gradient(145deg,#8b5cf626,#8b5cf622);color:#e9d5ff}
.secure{border-color:#a855f744;background:linear-gradient(90deg,#10b98113,#8b5cf612)}
@media(prefers-reduced-motion:reduce){.site:after,.embers i{animation:none!important;display:none}}

.nav{height:94px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #ffffff18;position:relative}
.brand{display:flex;align-items:center;gap:14px;font-size:14px;font-weight:900;letter-spacing:3px}
.logo{width:46px;height:46px;display:grid;place-items:center;border-radius:15px;background:linear-gradient(145deg,#d6c5ff 0%,#9865ff 42%,#5520bd 100%);box-shadow:0 8px 35px #8b5cf677,inset 0 1px #ffffffb8;color:#fff;font-size:18px;letter-spacing:-1px;position:relative}
.logo:after{content:"";position:absolute;inset:4px;border:1px solid #ffffff5c;border-radius:11px}
.nav-right{display:flex;align-items:center;gap:18px}
.nav-link{color:#c7bfd5;text-decoration:none;font-size:11px;font-weight:700;letter-spacing:1.2px;transition:color .2s}
.nav-link:hover{color:#fff}
.nav-tag{display:flex;align-items:center;gap:9px;border:1px solid #c4b5fd3b;border-radius:99px;padding:10px 15px;color:#e2d7ff;font-size:9px;font-weight:900;letter-spacing:1.8px;background:#130d20b8;box-shadow:inset 0 1px #ffffff0c}
.nav-tag:before{content:"";width:7px;height:7px;border-radius:50%;background:#6ee7a8;box-shadow:0 0 12px #6ee7a8}
main{flex:1;display:grid;grid-template-columns:1.08fr .92fr;align-items:center;gap:clamp(38px,7vw,100px);padding:84px 0 72px}
.copy{max-width:690px;position:relative}
.kicker{display:inline-flex;align-items:center;gap:10px;padding:10px 15px;border:1px solid #b99cff50;border-radius:99px;background:linear-gradient(100deg,#24143dbd,#130d20b8);color:#e1d3ff;font-size:9px;font-weight:900;letter-spacing:2.3px;box-shadow:0 8px 35px #8b5cf61c,inset 0 1px #ffffff12}
.kicker:before{content:"";width:7px;height:7px;border-radius:50%;background:#c4a6ff;box-shadow:0 0 15px #b69aff}
h1{margin:27px 0 21px;font-size:clamp(52px,7vw,88px);line-height:.91;letter-spacing:-5.8px;font-weight:900;text-wrap:balance}
h1 em{font-style:normal;background:linear-gradient(100deg,#f0eaff 0%,#c5aaff 38%,#8c52f6 80%,#d8c4ff 100%);background-clip:text;-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 8px 28px #8b5cf655)}
.lead{max-width:540px;color:#c9c1d5;font-size:15px;line-height:1.9}
.points{display:flex;flex-wrap:wrap;gap:10px;margin-top:32px}
.points span{display:flex;align-items:center;gap:9px;padding:11px 13px;border:1px solid #ffffff18;border-radius:11px;background:#100c19a8;color:#e2dbea;font-size:10px;font-weight:700;letter-spacing:.2px;backdrop-filter:blur(10px)}
.points b{color:#c4aaff;font-size:15px}
.copy:after{content:"";display:block;width:130px;height:2px;margin-top:38px;background:linear-gradient(90deg,#a78bfa,transparent);box-shadow:0 0 18px #a78bfa}
.panel{position:relative;padding:clamp(26px,3vw,40px);border:1px solid #c4b5fd45;border-radius:27px;background:linear-gradient(145deg,rgba(28,20,44,.94),rgba(10,8,17,.94));box-shadow:0 35px 110px #000b,0 0 85px #8b5cf629,inset 0 1px #ffffff1b;backdrop-filter:blur(24px);overflow:hidden}
.panel:before{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at 100% 0%,#9b6cff20,transparent 44%),linear-gradient(135deg,#ffffff0a,transparent 42%)}
.panel:after{content:"";position:absolute;top:0;left:12%;right:12%;height:1px;background:linear-gradient(90deg,transparent,#e2d4ffb0,transparent);box-shadow:0 0 22px #b99aff}
.panel>*{position:relative}
.panel-top{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:31px}
.panel-label{font-size:9px;font-weight:900;letter-spacing:2.5px;color:#d5c4ff}
.secure{font-size:9px;color:#a9f0c6;border:1px solid #6ee7b740;border-radius:99px;padding:8px 11px;background:#10b98113;letter-spacing:.8px;font-weight:800}
.panel h2{margin:0 0 11px;font-size:clamp(25px,3vw,31px);letter-spacing:-1.3px}
.panel p{margin:0;color:#bdb4cb;font-size:12px;line-height:1.9}
.button{width:100%;display:flex;align-items:center;justify-content:center;gap:13px;margin-top:27px;padding:19px 20px;border:1px solid #e0d3ff82;border-radius:13px;background:linear-gradient(105deg,#a779ff 0%,#8548ed 52%,#652cc7 100%);color:#fff;text-decoration:none;font-size:10px;font-weight:900;letter-spacing:1.35px;box-shadow:0 13px 38px #7c3aed63,inset 0 1px #ffffff80;transition:transform .22s,filter .22s,box-shadow .22s}
.button:hover{transform:translateY(-3px);filter:brightness(1.13);box-shadow:0 20px 48px #7c3aed88,inset 0 1px #ffffffa6}
.button span:last-child{font-size:17px;line-height:10px}
.steps{display:grid;gap:0;margin-top:29px}
.step{display:flex;align-items:center;gap:14px;padding:13px 0;border-bottom:1px solid #ffffff12;color:#d1c9dc;font-size:11px;font-weight:600}
.step:last-child{border-bottom:0}
.step i{width:32px;height:32px;display:grid;place-items:center;border:1px solid #b99aff55;border-radius:10px;background:linear-gradient(145deg,#9b6cff30,#5b21b620);color:#e0d2ff;font-size:10px;font-style:normal;font-weight:900;box-shadow:inset 0 1px #ffffff12}
.divider{height:1px;background:linear-gradient(90deg,transparent,#ffffff20,transparent);margin:22px 0 17px}
.panel-note{text-align:center;font-size:9px!important;color:#938aa2!important}
.below{display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px;padding:0 0 68px}
.info-tile{display:flex;align-items:center;gap:14px;padding:17px 18px;border:1px solid #ffffff17;border-radius:15px;background:linear-gradient(130deg,#171020c9,#0b0912c9);backdrop-filter:blur(14px)}
.info-icon{width:37px;height:37px;flex:0 0 37px;display:grid;place-items:center;border:1px solid #b99aff42;border-radius:11px;background:#8b5cf61c;color:#d9c7ff;font-size:16px}
.info-tile strong{display:block;font-size:10px;letter-spacing:.6px;margin-bottom:4px}
.info-tile small{display:block;color:#a69db3;font-size:9px;line-height:1.5}
.footer{display:flex;justify-content:space-between;gap:15px;padding:22px 0 27px;border-top:1px solid #ffffff19;color:#8e859d;font-size:9px;letter-spacing:1.5px}
.footer strong{color:#c8b5ff}
.status{font-size:58px;filter:drop-shadow(0 0 24px #a78bfa);margin-bottom:15px}
.card{width:min(570px,100%);margin:auto;padding:clamp(30px,5vw,52px);text-align:center;border:1px solid #c4b5fd55;border-radius:27px;background:linear-gradient(145deg,#1c1530f5,#0b0813f5);box-shadow:0 30px 110px #000c,0 0 80px #8b5cf633;backdrop-filter:blur(24px);position:relative;overflow:hidden}
.card:before{content:"";position:absolute;inset:0 15% auto;height:1px;background:linear-gradient(90deg,transparent,#e5d7ff,transparent);box-shadow:0 0 25px #b99aff}
.card>*{position:relative}
.card .logo{margin:0 auto 27px;width:64px;height:64px;font-size:23px}
.card h1{font-size:clamp(34px,6vw,49px);letter-spacing:-2.5px;line-height:1.04;margin:12px 0 17px}
.card p{color:#c0b7cf;line-height:1.85;font-size:13px}
@media(max-width:900px){main{grid-template-columns:1fr;gap:40px;padding:66px 0 55px}.copy{max-width:760px}h1{font-size:clamp(55px,10vw,82px)}.panel{max-width:620px;width:100%}.below{padding-bottom:50px}}
@media(max-width:600px){.site{width:calc(100% - 34px)}.nav{height:76px}.nav-right{gap:0}.nav-link{display:none}.nav-tag{font-size:8px;letter-spacing:1px;padding:9px 11px}.brand{font-size:11px;letter-spacing:2px;gap:10px}.logo{width:39px;height:39px;border-radius:13px}main{padding:49px 0 43px;gap:34px}h1{font-size:clamp(48px,13vw,68px);letter-spacing:-3.7px}.lead{font-size:13px}.points{gap:8px;margin-top:24px}.points span{font-size:9px;padding:9px 10px}.panel{padding:25px 21px;border-radius:21px}.panel-top{margin-bottom:25px}.below{grid-template-columns:1fr;gap:9px;padding-bottom:38px}.info-tile{padding:13px 15px}.footer{flex-direction:column;text-align:center;line-height:1.8}.card{padding:34px 22px;border-radius:22px}}
@media(prefers-reduced-motion:no-preference){.panel{animation:rise .75s cubic-bezier(.2,.8,.2,1) both}.copy{animation:rise .75s .08s cubic-bezier(.2,.8,.2,1) both}@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}}
</style>
</head>
<body>
<div class="embers" aria-hidden="true">
  <i style="--x:7%;--s:3px;--d:9s;--delay:-0s;--drift:18px"></i>
  <i style="--x:44%;--s:5px;--d:11s;--delay:-3s;--drift:-31px"></i>
  <i style="--x:81%;--s:7px;--d:13s;--delay:-6s;--drift:44px"></i>
  <i style="--x:18%;--s:9px;--d:15s;--delay:-9s;--drift:-57px"></i>
  <i style="--x:55%;--s:3px;--d:17s;--delay:-12s;--drift:70px"></i>
  <i style="--x:92%;--s:5px;--d:19s;--delay:-15s;--drift:-18px"></i>
  <i style="--x:29%;--s:7px;--d:9s;--delay:-1s;--drift:31px"></i>
  <i style="--x:66%;--s:9px;--d:11s;--delay:-4s;--drift:-44px"></i>
  <i style="--x:3%;--s:3px;--d:13s;--delay:-7s;--drift:57px"></i>
  <i style="--x:40%;--s:5px;--d:15s;--delay:-10s;--drift:-70px"></i>
  <i style="--x:77%;--s:7px;--d:17s;--delay:-13s;--drift:18px"></i>
  <i style="--x:14%;--s:9px;--d:19s;--delay:-16s;--drift:-31px"></i>
  <i style="--x:51%;--s:3px;--d:9s;--delay:-2s;--drift:44px"></i>
  <i style="--x:88%;--s:5px;--d:11s;--delay:-5s;--drift:-57px"></i>
  <i style="--x:25%;--s:7px;--d:13s;--delay:-8s;--drift:70px"></i>
  <i style="--x:62%;--s:9px;--d:15s;--delay:-11s;--drift:-18px"></i>
  <i style="--x:99%;--s:3px;--d:17s;--delay:-14s;--drift:31px"></i>
  <i style="--x:36%;--s:5px;--d:19s;--delay:-0s;--drift:-44px"></i>
</div>
<div class="site">
  <header class="nav">
    <div class="brand"><div class="logo">CW</div><span>CLUTCHWARE</span></div>
    <div class="nav-tag">OFFICIAL COMMUNITY</div>
  </header>
  ${content}
  <footer class="footer"><span>© CLUTCHWARE COMMUNITY</span><span><strong>SECURE</strong> DISCORD VERIFICATION</span></footer>
</div>
</body>
</html>`;
}

function homePage() {
  return page("Verify", `
    <main>
      <section class="copy">
        <div class="kicker">THE OFFICIAL CLUTCHWARE EXPERIENCE</div>
        <h1>ENTER THE<br>CLUTCHWARE<br><em>UNIVERSE.</em></h1>
        <p class="lead">This is your gateway into ClutchWare. Connect your Discord account, confirm your place in the community, and unlock your member access in just a few clicks.</p>
        <div class="points">
          <span><b>✦</b> Instant verification flow</span>
          <span><b>✦</b> Automatic role access</span>
          <span><b>✦</b> Discord-secured login</span>
        </div>
      </section>
      <section class="panel">
        <div class="panel-top"><span class="panel-label">CLUTCHWARE / MEMBER GATE</span><span class="secure">● SYSTEM SECURE</span></div>
        <h2>Your access starts here.</h2>
        <p>Link your Discord account to confirm you're already part of our server. Once confirmed, your CW-verified and CW Member roles are assigned automatically.</p>
        <a class="button" href="/auth/discord"><span>✦</span> VERIFY WITH DISCORD <span>→</span></a>
        <div class="steps">
          <div class="step"><i>01</i><span>Connect your Discord account</span></div>
          <div class="step"><i>02</i><span>Confirm your server membership</span></div>
          <div class="step"><i>03</i><span>Unlock your ClutchWare roles</span></div>
        </div>
        <div class="divider"></div>
        <p class="panel-note">Your Discord login is used only to confirm your account and server membership.</p>
      </section>
    </main>
    <section class="below">
      <div class="info-tile"><div class="info-icon">◈</div><div><strong>SECURE CONNECTION</strong><small>Sign in directly through Discord's authorisation.</small></div></div>
      <div class="info-tile"><div class="info-icon">✦</div><div><strong>AUTOMATIC ACCESS</strong><small>Your member roles are added after verification.</small></div></div>
      <div class="info-tile"><div class="info-icon">⌁</div><div><strong>BUILT FOR CW</strong><small>A dedicated gateway to the ClutchWare community.</small></div></div>
    </section>
  `);
}

app.get("/health", (_req, res) => res.status(200).json({ ok: true, service: "cw-verification", bot: bot.isReady() }));

app.get("/", (req, res) => res.send(homePage()));

app.get("/auth/discord", throttle(10, 10 * 60 * 1000), (req, res) => {
  const state = crypto.randomBytes(32).toString("hex");
  pendingStates.set(state, Date.now());
  const signedState = encodeURIComponent(`${state}.${signState(state)}`);
  res.setHeader("Set-Cookie", `cw_oauth_state=${signedState}; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Lax`);

  const cleanup = setTimeout(() => pendingStates.delete(state), 10 * 60 * 1000);
  if (cleanup.unref) cleanup.unref();

  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identify",
    state
  });

  res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
});

app.get("/callback", throttle(20, 10 * 60 * 1000), async (req, res) => {
  const { code, state } = req.query;
  const stateCookie = readCookie(req, "cw_oauth_state");
  res.setHeader("Set-Cookie", "cw_oauth_state=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Lax");

  if (!code || typeof code !== "string" || !state || typeof state !== "string" || state.length > 256) {
    return res.status(400).send(page("Error", "<h1>Verification failed</h1><p>Invalid verification request. Please try again.</p>"));
  }

  const [cookieState, cookieSignature] = stateCookie.split(".");
  if (!cookieState || !cookieSignature || !safeEqual(cookieState, state) || !safeEqual(cookieSignature, signState(state))) {
    return res.status(400).send(page("Invalid Session", `<h1>Verification session expired</h1><p>Please return to the verification page and start again.</p><a class="button" href="/">TRY AGAIN</a>`));
  }

  const created = pendingStates.get(state);
  if (!created || Date.now() - created > 10 * 60 * 1000) {
    return res.status(400).send(page("Expired", "<h1>Link expired</h1><p>Please return to the verification page and try again.</p>"));
  }
  pendingStates.delete(state);

  try {
    const tokenResponse = await fetch("https://discord.com/api/v10/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: DISCORD_CLIENT_ID,
        client_secret: DISCORD_CLIENT_SECRET,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri
      })
    });

    const tokenData = await tokenResponse.json();
    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("Discord OAuth token exchange failed:", tokenResponse.status, tokenData);
      throw new Error("Discord login could not be completed.");
    }

    const userResponse = await fetch("https://discord.com/api/v10/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const user = await userResponse.json();

    if (!userResponse.ok || !user.id) {
      console.error("Discord user lookup failed:", userResponse.status, user);
      throw new Error("Could not retrieve your Discord account.");
    }

    const memberResponse = await fetch(
      `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${user.id}`,
      { headers: { Authorization: `Bot ${BOT_TOKEN}` } }
    );

    if (memberResponse.status === 404) {
      return res.status(403).send(page("Join Server", `
        <div class="status">🔒</div>
        <h1>Join ClutchWare First</h1>
        <p>You must join our Discord server before you can verify.</p>
        <a class="button" href="https://discord.com/channels/${GUILD_ID}">OPEN DISCORD</a>
      `));
    }

    if (!memberResponse.ok) {
      const error = await memberResponse.text();
      console.error("Server membership check failed:", memberResponse.status, error);
      throw new Error("The bot could not check your server membership.");
    }

    // Give both roles only after Discord has confirmed this member is in the server.
    const roleIds = [VERIFIED_ROLE_ID, CW_MEMBER_ROLE_ID || "1578183915817009236"];
    for (const roleId of [...new Set(roleIds)]) {
      const roleResponse = await fetch(
        `https://discord.com/api/v10/guilds/${GUILD_ID}/members/${user.id}/roles/${roleId}`,
        {
          method: "PUT",
          headers: { Authorization: `Bot ${BOT_TOKEN}` }
        }
      );

      if (!roleResponse.ok) {
        const error = await roleResponse.text();
        console.error(`Role assignment failed for ${roleId}:`, roleResponse.status, error);
        throw new Error("A verification role could not be assigned. Please contact server support.");
      }
    }

    return res.send(page("Verified", `
      <div class="status">💜</div>
      <h1>Successfully Verified!</h1>
      <p>Welcome to ClutchWare, ${escapeHtml(user.global_name || user.username)}.</p>
      <p>Your CW-verified and CW Member roles have been assigned. You're all set — head back to Discord!</p>
      <a class="button" href="https://discord.com/channels/${GUILD_ID}">RETURN TO DISCORD</a>
    `));
  } catch (error) {
    console.error("Verification error:", error);
    return res.status(500).send(page("Error", `
      <h1>Something Went Wrong</h1>
      <p>${escapeHtml(error.message)}</p>
      <a class="button" href="/">TRY AGAIN</a>
    `));
  }
});

// Discord bot: admins can run /post-verify in the #verify channel.
const bot = new Client({ intents: [GatewayIntentBits.Guilds] });

const verifyCommand = new SlashCommandBuilder()
  .setName("post-verify")
  .setDescription("Post the ClutchWare verification embed in this channel.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

const verificationStatusCommand = new SlashCommandBuilder()
  .setName("verification-status")
  .setDescription("Check verification website and role configuration.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

const verificationCheckCommand = new SlashCommandBuilder()
  .setName("verification-check")
  .setDescription("Check whether a member has both CW verification roles.")
  .addUserOption(option => option.setName("user").setDescription("Member to inspect").setRequired(true))
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild);

const verificationPermissionsCommand = new SlashCommandBuilder()
  .setName("verification-permissions")
  .setDescription("Check whether the bot can assign both verification roles.")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

async function startBot() {
  const rest = new REST({ version: "10" }).setToken(BOT_TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(DISCORD_CLIENT_ID, GUILD_ID),
    { body: [verifyCommand.toJSON(), verificationStatusCommand.toJSON(), verificationCheckCommand.toJSON(), verificationPermissionsCommand.toJSON()] }
  );

  await bot.login(BOT_TOKEN);
}

bot.once("ready", () => {
  console.log(`💜 CLUTCHWARE VERIFICATION BOT ONLINE: ${bot.user.tag}`);
});

bot.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "verification-check") {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) return interaction.reply({content:"Manage Server permission is required.",flags:MessageFlags.Ephemeral});
    const user=interaction.options.getUser("user",true);
    const guild=await bot.guilds.fetch(GUILD_ID).catch(()=>null);
    if (!guild || interaction.guildId!==GUILD_ID) return interaction.reply({content:"This command must be used in the configured ClutchWare server.",flags:MessageFlags.Ephemeral});
    const member=await guild.members.fetch(user.id).catch(()=>null);
    if (!member) return interaction.reply({content:"That user is not a member of the configured server.",flags:MessageFlags.Ephemeral});
    const verified=member.roles.cache.has(VERIFIED_ROLE_ID);
    const cwMember=member.roles.cache.has(CW_MEMBER_ROLE_ID || "1578183915817009236");
    const embed=new EmbedBuilder().setColor(verified&&cwMember?0x22C55E:0x8B5CF6).setTitle("💜 MEMBER VERIFICATION CHECK")
      .addFields({name:"Member",value:user.tag,inline:true},{name:"CW Verified",value:verified?"Assigned":"Missing",inline:true},{name:"CW Member",value:cwMember?"Assigned":"Missing",inline:true})
      .setFooter({text:"ClutchWare verification role audit"}).setTimestamp();
    return interaction.reply({embeds:[embed],flags:MessageFlags.Ephemeral});
  }
  if (interaction.commandName === "verification-permissions") {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) return interaction.reply({content:"Administrator permission is required.",flags:MessageFlags.Ephemeral});
    const guild=await bot.guilds.fetch(GUILD_ID).catch(()=>null);
    const botMember=guild?await guild.members.fetchMe().catch(()=>null):null;
    const roles=guild?await guild.roles.fetch().catch(()=>null):null;
    const verifiedRole=roles?.get(VERIFIED_ROLE_ID);
    const memberRole=roles?.get(CW_MEMBER_ROLE_ID || "1578183915817009236");
    const canManage=Boolean(botMember?.permissions.has(PermissionFlagsBits.ManageRoles));
    const above=(role)=>Boolean(botMember?.roles.highest && role && botMember.roles.highest.position>role.position);
    const rows=[
      {name:"Manage Roles permission",value:canManage?"Available":"Missing",inline:true},
      {name:"CW Verified role",value:verifiedRole?(above(verifiedRole)?"Bot role is above it":"Move bot role above it"):"Role not found",inline:true},
      {name:"CW Member role",value:memberRole?(above(memberRole)?"Bot role is above it":"Move bot role above it"):"Role not found",inline:true}
    ];
    return interaction.reply({embeds:[new EmbedBuilder().setColor(0x8B5CF6).setTitle("🔐 VERIFICATION PERMISSIONS AUDIT").addFields(rows).setTimestamp(),],flags:MessageFlags.Ephemeral});
  }

  if (interaction.commandName === "verification-status") {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: "Administrator permission required.", flags: MessageFlags.Ephemeral });
    }
    const guild = await bot.guilds.fetch(GUILD_ID).catch(() => null);
    const roles = guild ? await guild.roles.fetch().catch(() => null) : null;
    const verifiedRole = roles?.get(VERIFIED_ROLE_ID);
    const memberRole = roles?.get(CW_MEMBER_ROLE_ID || "1578183915817009236");
    const embed = new EmbedBuilder().setColor(0x8B5CF6).setTitle("💜 CLUTCHWARE VERIFICATION STATUS")
      .addFields(
        { name: "Discord bot", value: bot.isReady() ? "Online" : "Connecting", inline: true },
        { name: "Website", value: baseUrl, inline: true },
        { name: "Guild", value: guild ? "Connected" : "Unavailable", inline: true },
        { name: "CW Verified role", value: verifiedRole ? verifiedRole.name : "Configured role not found", inline: true },
        { name: "CW Member role", value: memberRole ? memberRole.name : "Configured role not found", inline: true },
        { name: "OAuth configuration", value: DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET && SESSION_SECRET ? "Environment values present" : "Missing values", inline: true }
      ).setTimestamp();
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (interaction.commandName !== "post-verify") return;

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({
      content: "Only server administrators can post the verification panel.",
      flags: MessageFlags.Ephemeral
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0x8B5CF6)
    .setTitle("🔒 CLUTCHWARE VERIFICATION")
    .setDescription(
      "Welcome to **ClutchWare**!\n\n" +
      "To unlock the server, verify your Discord account using the secure website below. " +
      "Once completed, your **CW-verified** and **CW Member** roles will be added automatically."
    )
    .addFields({
      name: "How to verify",
      value: "1. Click **Verify Now** below.\n2. Log in with Discord.\n3. Receive your **CW-verified** and **CW Member** roles."
    })
    .setFooter({ text: "CLUTCHWARE • OFFICIAL VERIFICATION" });

  const button = new ButtonBuilder()
    .setLabel("Verify Now")
    .setStyle(ButtonStyle.Link)
    .setURL(baseUrl);

  const row = new ActionRowBuilder().addComponents(button);

  try {
    await interaction.channel.send({ embeds: [embed], components: [row] });
    await interaction.reply({
      content: "💜 ClutchWare verification panel posted successfully!",
      flags: MessageFlags.Ephemeral
    });
  } catch (error) {
    console.error("Could not post verification panel:", error);
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({
        content: "I couldn't post the panel. Check that the bot has View Channel, Send Messages and Embed Links permissions here.",
        flags: MessageFlags.Ephemeral
      });
    } else {
      await interaction.reply({
        content: "I couldn't post the panel. Check that the bot has View Channel, Send Messages and Embed Links permissions here.",
        flags: MessageFlags.Ephemeral
      });
    }
  }
});

app.listen(PORT, () => {
  console.log("💜 CLUTCHWARE VERIFICATION WEBSITE ONLINE!");
  console.log(`Listening on port ${PORT}`);
});

startBot().catch(error => {
  console.error("Verification bot failed to start:", error);
  process.exit(1);
});
