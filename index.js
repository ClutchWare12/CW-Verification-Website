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
      return res.status(429).send(page("Slow Down", "<h1>Take a moment</h1><p>Too many attempts. Please wait a little and try again.</p><a class=\\"button\\" href=\\"/\\">BACK TO VERIFICATION</a>"));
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
:root{color-scheme:dark;--purple:#a78bfa;--violet:#7c3aed;--muted:#b9b2ca}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;min-height:100vh;overflow-x:hidden;background:#08060e;color:#fff;font-family:Inter,Arial,sans-serif}
body:before{content:"";position:fixed;inset:0;z-index:-2;background:linear-gradient(90deg,rgba(5,3,12,.92) 0%,rgba(7,4,15,.78) 48%,rgba(5,3,12,.56) 100%),url("https://raw.githubusercontent.com/ClutchWare12/CW-Verification-Website/main/cw-purple-black-anime-wallpaper-image-1-cc5264.jpg") center/cover fixed no-repeat}
body:after{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(ellipse at 72% 45%,#8b5cf626,transparent 42%),linear-gradient(180deg,transparent 65%,#08060ef2)}
a{color:inherit}
.site{width:min(1160px,calc(100% - 48px));margin:auto;min-height:100vh;display:flex;flex-direction:column}
.nav{height:88px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #ffffff16}
.brand{display:flex;align-items:center;gap:13px;font-size:14px;font-weight:900;letter-spacing:2.5px}
.logo{width:43px;height:43px;display:grid;place-items:center;border-radius:14px;background:linear-gradient(145deg,#b69aff,#6d28d9);box-shadow:0 7px 28px #8b5cf655,inset 0 1px #ffffff80;font-size:17px;letter-spacing:-1px}
.nav-tag{border:1px solid #c4b5fd38;border-radius:99px;padding:9px 14px;color:#d8cbff;font-size:10px;font-weight:800;letter-spacing:1.7px;background:#120d20a8}
main{flex:1;display:grid;grid-template-columns:1.12fr .88fr;align-items:center;gap:70px;padding:74px 0 82px}
.copy{max-width:650px}
.kicker{display:inline-flex;align-items:center;gap:9px;padding:9px 13px;border:1px solid #b99cff44;border-radius:99px;background:#180f2b99;color:#d8c8ff;font-size:10px;font-weight:800;letter-spacing:2.2px}
.kicker:before{content:"";width:7px;height:7px;border-radius:50%;background:#b69aff;box-shadow:0 0 13px #b69aff}
h1{margin:25px 0 18px;font-size:clamp(46px,6.2vw,76px);line-height:.99;letter-spacing:-4px;font-weight:900}
h1 em{font-style:normal;color:#b69aff;text-shadow:0 0 35px #8b5cf655}
.lead{max-width:530px;color:#c0b9cc;font-size:16px;line-height:1.85}
.points{display:flex;flex-wrap:wrap;gap:18px;margin-top:30px;color:#d9d2e5;font-size:12px;font-weight:600}
.points span{display:flex;align-items:center;gap:8px}
.points b{color:#c4aaff;font-size:15px}
.panel{position:relative;padding:36px;border:1px solid #c4b5fd38;border-radius:25px;background:linear-gradient(145deg,rgba(25,19,39,.91),rgba(10,8,17,.92));box-shadow:0 30px 100px #0009,0 0 70px #8b5cf622,inset 0 1px #ffffff16;backdrop-filter:blur(22px)}
.panel:before{content:"";position:absolute;inset:-1px;border-radius:25px;padding:1px;background:linear-gradient(135deg,#c4b5fd66,transparent 40%,#8b5cf633);-webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);-webkit-mask-composite:xor;mask-composite:exclude;pointer-events:none}
.panel-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:28px}
.panel-label{font-size:10px;font-weight:900;letter-spacing:2.3px;color:#cbbaff}
.secure{font-size:10px;color:#a8e6c2;border:1px solid #6ee7b733;border-radius:99px;padding:7px 10px;background:#10b98112}
.panel h2{margin:0 0 10px;font-size:27px;letter-spacing:-1px}
.panel p{margin:0;color:#aaa2b9;font-size:13px;line-height:1.8}
.button{width:100%;display:flex;align-items:center;justify-content:center;gap:12px;margin-top:27px;padding:18px 20px;border:1px solid #d4c5ff66;border-radius:13px;background:linear-gradient(105deg,#9b6cff,#6d35d4);color:white;text-decoration:none;font-size:12px;font-weight:900;letter-spacing:1.2px;box-shadow:0 12px 34px #7c3aed55,inset 0 1px #ffffff55;transition:transform .2s,filter .2s,box-shadow .2s}
.button:hover{transform:translateY(-3px);filter:brightness(1.12);box-shadow:0 18px 42px #7c3aed77}
.steps{display:grid;gap:14px;margin-top:27px}
.step{display:flex;align-items:center;gap:13px;color:#c9c2d3;font-size:12px}
.step i{width:29px;height:29px;display:grid;place-items:center;border:1px solid #a78bfa44;border-radius:9px;background:#8b5cf61c;color:#d7c8ff;font-size:12px;font-style:normal;font-weight:800}
.divider{height:1px;background:#ffffff13;margin:25px 0 17px}
.panel-note{text-align:center;font-size:10px!important;color:#827a91!important}
.footer{display:flex;justify-content:space-between;gap:15px;padding:22px 0 28px;border-top:1px solid #ffffff17;color:#81798d;font-size:10px;letter-spacing:1.3px}
.footer strong{color:#b9a5ff}
.status{font-size:56px;filter:drop-shadow(0 0 20px #a78bfa99);margin-bottom:15px}
.card{width:min(560px,100%);margin:auto;padding:45px;text-align:center;border:1px solid #c4b5fd44;border-radius:25px;background:linear-gradient(145deg,#191326f2,#0c0914f2);box-shadow:0 28px 100px #000b,0 0 65px #8b5cf622;backdrop-filter:blur(20px)}
.card .logo{margin:0 auto 25px;width:62px;height:62px;font-size:23px}
.card h1{font-size:clamp(32px,6vw,46px);letter-spacing:-2px;line-height:1.08;margin:12px 0}
.card p{color:#b9b2c6;line-height:1.8;font-size:14px}
@media(max-width:850px){main{grid-template-columns:1fr;gap:42px;padding:58px 0}.copy{max-width:700px}h1{font-size:clamp(48px,10vw,70px)}.panel{max-width:560px;width:100%}}
@media(max-width:520px){.site{width:min(100% - 32px,1160px)}.nav{height:72px}.nav-tag{font-size:8px;letter-spacing:1px}.brand{font-size:12px}main{padding:48px 0}.lead{font-size:14px}h1{letter-spacing:-2.5px}.panel{padding:25px 21px;border-radius:20px}.footer{flex-direction:column;text-align:center}.card{padding:34px 23px}}
</style>
</head>
<body>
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
        <h1>YOUR NEXT<br>LEVEL STARTS<br><em>HERE.</em></h1>
        <p class="lead">Welcome to ClutchWare. Get verified in seconds, unlock your place in the community, and get straight into everything the server has to offer.</p>
        <div class="points">
          <span><b>✦</b> Built for the community</span>
          <span><b>✦</b> Fast role activation</span>
          <span><b>✦</b> Discord-secured login</span>
        </div>
      </section>
      <section class="panel">
        <div class="panel-top"><span class="panel-label">MEMBER ACCESS</span><span class="secure">● SECURE SYSTEM</span></div>
        <h2>Ready to get in?</h2>
        <p>Connect your Discord account to confirm you're a member of our server. Once verified, your member roles are added automatically.</p>
        <a class="button" href="/auth/discord"><span>✦</span> CONTINUE WITH DISCORD <span>→</span></a>
        <div class="steps">
          <div class="step"><i>01</i><span>Click continue with Discord</span></div>
          <div class="step"><i>02</i><span>Authorise your Discord account</span></div>
          <div class="step"><i>03</i><span>Receive your CW member roles</span></div>
        </div>
        <div class="divider"></div>
        <p class="panel-note">We only use Discord to confirm your account and server membership.</p>
      </section>
    </main>
  `);
}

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
    return res.status(400).send(page("Invalid Session", "<h1>Verification session expired</h1><p>Please return to the verification page and start again.</p><a class=\\"button\\" href=\\"/\\">TRY AGAIN</a>"));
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
    const roleIds = [VERIFIED_ROLE_ID, "1578183915817009236"];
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

async function startBot() {
  const rest = new REST({ version: "10" }).setToken(BOT_TOKEN);

  await rest.put(
    Routes.applicationGuildCommands(DISCORD_CLIENT_ID, GUILD_ID),
    { body: [verifyCommand.toJSON()] }
  );

  await bot.login(BOT_TOKEN);
}

bot.once("ready", () => {
  console.log(`💜 CLUTCHWARE VERIFICATION BOT ONLINE: ${bot.user.tag}`);
});

bot.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "post-verify") return;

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
